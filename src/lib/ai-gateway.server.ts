import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, wrapLanguageModel } from "ai";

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
 * AI_MODEL overrides the model name for whichever backend is picked.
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

/** Every configured backend, in priority order. The first one is the main backend. */
function resolveBackends(): Backend[] {
  const backends: Backend[] = [];

  const lovable = env("LOVABLE_API_KEY");
  if (lovable) {
    backends.push({
      name: "lovable-ai-gateway",
      baseURL: LOVABLE_BASE_URL,
      apiKey: lovable,
      model: "google/gemini-3-flash-preview",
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
      model: "gemini-3.5-flash-lite",
      headers: { Authorization: `Bearer ${gemini}` },
      speech: null,
    });
  }

  const openai = env("OPENAI_API_KEY");
  if (openai) {
    const base = env("OPENAI_BASE_URL") ?? OPENAI_BASE_URL;
    backends.push({
      name: "openai",
      baseURL: base,
      apiKey: openai,
      model: "gpt-4o-mini",
      headers: { Authorization: `Bearer ${openai}` },
      speech: {
        url: `${base}/audio/speech`,
        model: "gpt-4o-mini-tts",
        headers: { Authorization: `Bearer ${openai}` },
      },
    });
  }

  const generic = env("AI_API_KEY");
  const genericUrl = env("AI_BASE_URL");
  if (generic && genericUrl) {
    backends.push({
      name: "openai-compatible",
      baseURL: genericUrl.replace(/\/+$/, ""),
      apiKey: generic,
      model: "gpt-4o-mini",
      headers: { Authorization: `Bearer ${generic}` },
      speech: null,
    });
  }

  // AI_MODEL names a model of the main backend only; backups keep their own defaults.
  const modelOverride = env("AI_MODEL");
  if (modelOverride && backends[0]) backends[0] = { ...backends[0], model: modelOverride };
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

/** The provider rejected the key itself: wrong, revoked, or out of credit. */
function isCredentialFailure(error: APICallError): boolean {
  const status = error.statusCode ?? 0;
  if (status === 401 || status === 402 || status === 403) return true;
  // Google answers a bad key with 400 INVALID_ARGUMENT; OpenAI's "no credits" is a 429.
  const body = `${error.responseBody ?? ""} ${error.message}`.toLowerCase();
  return /api[ _-]?key|insufficient_quota|billing/.test(body);
}

/**
 * True for failures another backend could answer: overloaded (503), rate limited
 * (429), other 5xx, timeouts, dropped connections, and a key this backend rejects.
 * A request the model itself refuses (a plain 400) is not retried elsewhere.
 */
function isTransientFailure(error: unknown, abortSignal?: AbortSignal): boolean {
  if (abortSignal?.aborted) return false;
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 0;
    return (
      status === 408 ||
      status === 429 ||
      status >= 500 ||
      (status === 0 && error.isRetryable) ||
      isCredentialFailure(error)
    );
  }
  // fetch() network failures surface as TypeError ("fetch failed").
  return error instanceof TypeError;
}

/**
 * Wraps `model` so that when its provider is overloaded or rate limited, the same
 * request goes to the next configured backend instead of failing. With only one
 * backend configured the model is returned as is.
 */
function withBackupBackends(model: ReturnType<ReturnType<typeof providerFor>>, primary: Backend) {
  const backups = resolveBackends().filter((b) => b.name !== primary.name);
  if (backups.length === 0) return model;
  const backupModels = backups.map((b) => ({ name: b.name, model: providerFor(b)(b.model) }));

  async function run<T>(
    first: () => PromiseLike<T>,
    next: (m: (typeof backupModels)[number]["model"]) => PromiseLike<T>,
    abortSignal?: AbortSignal,
  ): Promise<T> {
    try {
      return await first();
    } catch (error) {
      if (!isTransientFailure(error, abortSignal)) throw error;
      let lastError = error;
      for (const backup of backupModels) {
        console.warn(`[ai] ${primary.name} unavailable, trying ${backup.name}`);
        try {
          return await next(backup.model);
        } catch (backupError) {
          lastError = backupError;
          if (!isTransientFailure(backupError, abortSignal)) break;
        }
      }
      // Report the main backend's error unless a backup failed for its own reason.
      throw lastError === error ? error : lastError;
    }
  }

  return wrapLanguageModel({
    model,
    middleware: {
      wrapGenerate: ({ doGenerate, params }) =>
        run(doGenerate, (m) => m.doGenerate(params), params.abortSignal),
      wrapStream: ({ doStream, params }) =>
        run(doStream, (m) => m.doStream(params), params.abortSignal),
    },
  });
}

/** The chat model every AI feature uses. Throws a friendly error when nothing is configured. */
export function getAiModel() {
  const backend = resolveBackend();
  if (!backend) throw new AiNotConfiguredError();
  return withBackupBackends(providerFor(backend)(backend.model), backend);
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
  const backend = resolveBackend();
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
  return task(withBackupBackends(provider(backend.model), backend));
}

/**
 * The model for a streamed call. For the "smart" tier (when AI_MODEL_SMART is
 * set) the stronger model is tried first; if the provider rejects it, rate
 * limits it or is overloaded before anything streams, the call moves to the
 * default model and its backups. There is no time limit here: a streamed answer
 * shows progress from the first words, so a slower model is not a blank wait.
 */
export function getStreamingModel(tier: "fast" | "smart" = "fast") {
  const fallback = getAiModel();
  const backend = resolveBackend();
  const smart = tier === "smart" ? smartModelName() : null;
  const skipUntil = smart ? unavailableSmartModels.get(smart) : undefined;
  if (!backend || !smart || smart === backend.model || (skipUntil && skipUntil > Date.now())) {
    return fallback;
  }

  async function run<T>(first: () => PromiseLike<T>, next: () => PromiseLike<T>): Promise<T> {
    try {
      return await first();
    } catch (error) {
      const { fallBack, markUnavailable } = shouldFallBack(error, false);
      if (!fallBack) throw error;
      if (markUnavailable && smart) {
        unavailableSmartModels.set(smart, Date.now() + UNAVAILABLE_TTL_MS);
      }
      console.warn(`[ai] smart model "${smart}" failed, falling back to "${backend?.model}"`);
      return next();
    }
  }

  return wrapLanguageModel({
    model: providerFor(backend)(smart),
    middleware: {
      wrapGenerate: ({ doGenerate, params }) => run(doGenerate, () => fallback.doGenerate(params)),
      wrapStream: ({ doStream, params }) => run(doStream, () => fallback.doStream(params)),
    },
  });
}

/** Speech endpoint for the "Listen" feature, or null when the backend can't speak. */
export function getSpeechBackend(): Backend["speech"] {
  const backend = resolveBackend();
  if (!backend) throw new AiNotConfiguredError();
  return backend.speech;
}
