import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, wrapLanguageModel, type LanguageModelMiddleware } from "ai";

/**
 * One place that decides which AI backend the app talks to.
 *
 * On Lovable the platform injects LOVABLE_API_KEY and everything goes through the
 * Lovable AI Gateway. Anywhere else (local dev, Docker, another host) any
 * OpenAI-compatible endpoint works, so the app is usable without Lovable:
 *
 *   LOVABLE_API_KEY                     → Lovable AI Gateway (default model: Gemini 3 Flash)
 *   GEMINI_API_KEY                      → Google AI Studio's OpenAI-compatible endpoint
 *   OPENAI_API_KEY                      → OpenAI
 *   AI_API_KEY + AI_BASE_URL            → any other OpenAI-compatible server (OpenRouter, Groq, Ollama…)
 *
 * When several are configured, the first one in that order answers and the others are
 * fallbacks: if it is down, overloaded, rate limited or rejects its key, the next one
 * takes the request, so one provider's outage doesn't take the app down.
 *
 * AI_MODEL overrides the model name of the first (primary) backend.
 * AI_MODEL_SMART (optional) is a stronger model for solving doubts and grading, tried
 * first with a time limit (AI_SMART_TIMEOUT_MS, default 30s) and falling back to the
 * default model.
 */

const LOVABLE_BASE_URL = "https://ai.gateway.lovable.dev/v1";
const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
const OPENAI_BASE_URL = "https://api.openai.com/v1";

type Backend = {
  name: string;
  baseURL: string;
  apiKey: string;
  model: string;
  headers: Record<string, string>;
  /** Where text-to-speech requests go, or null when this backend has no speech API. */
  speech: { url: string; model: string; headers: Record<string, string> } | null;
};

export class AiNotConfiguredError extends Error {
  constructor() {
    super(
      "AI isn't configured on this server. Set LOVABLE_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or AI_API_KEY + AI_BASE_URL in your environment (see .env.example).",
    );
    this.name = "AiNotConfiguredError";
  }
}

function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

/** Every configured backend, primary first. AI_MODEL applies to the primary only. */
function resolveBackends(): Backend[] {
  const modelOverride = env("AI_MODEL");
  const backends: Backend[] = [];
  const model = (fallback: string) => (backends.length === 0 && modelOverride) || fallback;

  const lovable = env("LOVABLE_API_KEY");
  if (lovable) {
    backends.push({
      name: "lovable-ai-gateway",
      baseURL: LOVABLE_BASE_URL,
      apiKey: lovable,
      model: model("google/gemini-3-flash-preview"),
      headers: { "Lovable-API-Key": lovable },
      speech: {
        url: `${LOVABLE_BASE_URL}/audio/speech`,
        model: "openai/gpt-4o-mini-tts",
        headers: { Authorization: `Bearer ${lovable}` },
      },
    });
  }

  const gemini = env("GEMINI_API_KEY") ?? env("GOOGLE_GENERATIVE_AI_API_KEY");
  if (gemini) {
    backends.push({
      name: "gemini",
      baseURL: GEMINI_BASE_URL,
      apiKey: gemini,
      // gemini-2.5-flash is closed to new API keys; Google points to 3.5-flash-lite instead.
      model: model("gemini-3.5-flash-lite"),
      headers: { Authorization: `Bearer ${gemini}` },
      speech: null,
    });
  }

  const openai = env("OPENAI_API_KEY");
  if (openai) {
    backends.push({
      name: "openai",
      baseURL: env("OPENAI_BASE_URL") ?? OPENAI_BASE_URL,
      apiKey: openai,
      model: model("gpt-4o-mini"),
      headers: { Authorization: `Bearer ${openai}` },
      speech: {
        url: `${env("OPENAI_BASE_URL") ?? OPENAI_BASE_URL}/audio/speech`,
        model: "gpt-4o-mini-tts",
        headers: { Authorization: `Bearer ${openai}` },
      },
    });
  }

  const generic = env("AI_API_KEY");
  const genericUrl = env("AI_BASE_URL");
  if (generic && genericUrl) {
    const baseURL = genericUrl.replace(/\/+$/, "");
    backends.push({
      name: "openai-compatible",
      baseURL,
      apiKey: generic,
      model: model("gpt-4o-mini"),
      headers: { Authorization: `Bearer ${generic}` },
      speech: null,
    });
  }

  return backends;
}

function resolveBackend(): Backend | null {
  return resolveBackends()[0] ?? null;
}

/** True when some AI backend is configured. */
export function isAiConfigured(): boolean {
  return resolveBackend() !== null;
}

function providerFor(backend: Backend) {
  return createOpenAICompatible({
    name: backend.name,
    baseURL: backend.baseURL,
    headers: backend.headers,
    supportsStructuredOutputs: env("AI_STRUCTURED_OUTPUTS") !== "false",
  });
}

/**
 * Errors worth retrying on another provider: overloaded or down (5xx), rate limited
 * (429), timed out (408), a key the provider rejects (401/403), an unknown model
 * (404), or a network failure. A 400 means the request itself is wrong, so another
 * provider would not help.
 */
export function isFailoverError(error: unknown): boolean {
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 0;
    return status === 0 || [401, 403, 404, 408, 429].includes(status) || status >= 500;
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") return false;
    return /fetch failed|network|ECONN|ETIMEDOUT|ENOTFOUND|socket hang up/i.test(
      `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}`,
    );
  }
  return false;
}

/** Backends that just failed, skipped for a short while so requests don't wait on them. */
const coolingDown = new Map<string, number>();
const COOL_DOWN_MS = 60 * 1000;
/** Out of credits or a rejected key won't fix itself in a minute. */
const LONG_COOL_DOWN_MS = 10 * 60 * 1000;

function coolDown(name: string, error: unknown) {
  const text = APICallError.isInstance(error)
    ? `${error.statusCode} ${error.responseBody ?? ""}`
    : "";
  const lasting = /insufficient_quota|credit|billing|^40[13]\b/i.test(text);
  coolingDown.set(name, Date.now() + (lasting ? LONG_COOL_DOWN_MS : COOL_DOWN_MS));
}

function modelWithFailover(backends: Backend[]) {
  const ready = backends.filter((b) => (coolingDown.get(b.name) ?? 0) <= Date.now());
  // If every backend is cooling down, try them all anyway rather than fail outright.
  const order = ready.length > 0 ? ready : backends;
  const [first, ...rest] = order;
  const primary = providerFor(first)(first.model);
  if (rest.length === 0) return primary;

  const failover: LanguageModelMiddleware = {
    wrapGenerate: async ({ doGenerate, params }) => {
      try {
        return await doGenerate();
      } catch (error) {
        if (!isFailoverError(error) || params.abortSignal?.aborted) throw error;
        coolDown(first.name, error);
        let lastError = error;
        for (const next of rest) {
          console.warn(`[ai] ${first.name} failed (${describe(lastError)}); trying ${next.name}`);
          try {
            return await providerFor(next)(next.model).doGenerate(params);
          } catch (nextError) {
            lastError = nextError;
            if (!isFailoverError(nextError) || params.abortSignal?.aborted) throw nextError;
            coolDown(next.name, nextError);
          }
        }
        throw lastError;
      }
    },
  };
  return wrapLanguageModel({ model: primary, middleware: failover });
}

function describe(error: unknown): string {
  if (APICallError.isInstance(error)) {
    const body = (error.responseBody ?? "").replace(/\s+/g, " ").slice(0, 160);
    return `HTTP ${error.statusCode ?? "?"}${body ? `: ${body}` : ""}`;
  }
  return error instanceof Error ? error.message.slice(0, 80) : String(error);
}

/**
 * The chat model every AI feature uses, with the other configured backends as
 * fallbacks. Throws a friendly error when nothing is configured.
 */
export function getAiModel() {
  const backends = resolveBackends();
  if (backends.length === 0) throw new AiNotConfiguredError();
  return modelWithFailover(backends);
}

/**
 * The stronger model used where correctness matters most (solving doubts, grading).
 * Opt-in through AI_MODEL_SMART: on free Gemini keys the bigger models are either
 * quota-blocked or take 45s+ per answer, so they are not turned on by default.
 */
function smartModelName(): string | null {
  return env("AI_MODEL_SMART") ?? null;
}

/** How long the smart model gets before the answer falls back to the default model. */
function smartTimeoutMs(): number {
  const n = Number(env("AI_SMART_TIMEOUT_MS"));
  return Number.isFinite(n) && n > 0 ? n : 30_000;
}

/** Smart models the provider rejected (unknown model, no access), skipped for a while. */
const unavailableSmartModels = new Map<string, number>();
const UNAVAILABLE_TTL_MS = 10 * 60 * 1000;

function shouldFallBack(
  error: unknown,
  timedOut: boolean,
): { fallBack: boolean; markUnavailable: boolean } {
  if (timedOut) return { fallBack: true, markUnavailable: false };
  if (!APICallError.isInstance(error)) return { fallBack: false, markUnavailable: false };
  const status = error.statusCode ?? 0;
  // 400/403/404: the model name isn't valid or this key can't use it.
  if (status === 400 || status === 403 || status === 404) {
    return { fallBack: true, markUnavailable: true };
  }
  // Rate limited or overloaded: try the lighter model right away.
  if (status === 429 || status >= 500) return { fallBack: true, markUnavailable: false };
  return { fallBack: false, markUnavailable: false };
}

/**
 * Runs `task` with the best model available for the tier. "smart" tries the stronger
 * model first (when AI_MODEL_SMART is set) and falls back to the default one if the
 * provider rejects it, is rate limited, or takes longer than AI_SMART_TIMEOUT_MS, so a
 * wrong, slow or unavailable smart model never breaks the feature. Pass `abortSignal`
 * on to the AI call so the time limit works.
 */
export async function withAiModel<T>(
  tier: "fast" | "smart",
  task: (model: ReturnType<typeof getAiModel>, abortSignal?: AbortSignal) => Promise<T>,
): Promise<T> {
  const backends = resolveBackends();
  const backend = backends[0];
  if (!backend) throw new AiNotConfiguredError();
  const provider = providerFor(backend);

  const smart = tier === "smart" ? smartModelName() : null;
  const skipUntil = smart ? unavailableSmartModels.get(smart) : undefined;
  if (smart && smart !== backend.model && !(skipUntil && skipUntil > Date.now())) {
    const signal = AbortSignal.timeout(smartTimeoutMs());
    try {
      return await task(provider(smart), signal);
    } catch (error) {
      const { fallBack, markUnavailable } = shouldFallBack(error, signal.aborted);
      if (!fallBack) throw error;
      if (markUnavailable) unavailableSmartModels.set(smart, Date.now() + UNAVAILABLE_TTL_MS);
      console.warn(`[ai] smart model "${smart}" failed, falling back to "${backend.model}"`);
    }
  }
  return task(modelWithFailover(backends));
}

/** Speech endpoint for the "Listen" feature, or null when the backend can't speak. */
export function getSpeechBackend(): Backend["speech"] {
  const backends = resolveBackends();
  if (backends.length === 0) throw new AiNotConfiguredError();
  // The primary chat backend may have no voice (Gemini) while a fallback does (OpenAI).
  return backends.find((b) => b.speech)?.speech ?? null;
}
