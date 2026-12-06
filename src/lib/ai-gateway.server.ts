import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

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

function resolveBackend(): Backend | null {
  const modelOverride = env("AI_MODEL");

  const lovable = env("LOVABLE_API_KEY");
  if (lovable) {
    return {
      name: "lovable-ai-gateway",
      baseURL: LOVABLE_BASE_URL,
      apiKey: lovable,
      model: modelOverride ?? "google/gemini-3-flash-preview",
      headers: { "Lovable-API-Key": lovable },
      speech: {
        url: `${LOVABLE_BASE_URL}/audio/speech`,
        model: "openai/gpt-4o-mini-tts",
        headers: { Authorization: `Bearer ${lovable}` },
      },
    };
  }

  const gemini = env("GEMINI_API_KEY") ?? env("GOOGLE_GENERATIVE_AI_API_KEY");
  if (gemini) {
    return {
      name: "gemini",
      baseURL: GEMINI_BASE_URL,
      apiKey: gemini,
      // gemini-2.5-flash is closed to new API keys; Google points to 3.5-flash-lite instead.
      model: modelOverride ?? "gemini-3.5-flash-lite",
      headers: { Authorization: `Bearer ${gemini}` },
      speech: null,
    };
  }

  const openai = env("OPENAI_API_KEY");
  if (openai) {
    return {
      name: "openai",
      baseURL: env("OPENAI_BASE_URL") ?? OPENAI_BASE_URL,
      apiKey: openai,
      model: modelOverride ?? "gpt-4o-mini",
      headers: { Authorization: `Bearer ${openai}` },
      speech: {
        url: `${env("OPENAI_BASE_URL") ?? OPENAI_BASE_URL}/audio/speech`,
        model: "gpt-4o-mini-tts",
        headers: { Authorization: `Bearer ${openai}` },
      },
    };
  }

  const generic = env("AI_API_KEY");
  const genericUrl = env("AI_BASE_URL");
  if (generic && genericUrl) {
    const baseURL = genericUrl.replace(/\/+$/, "");
    return {
      name: "openai-compatible",
      baseURL,
      apiKey: generic,
      model: modelOverride ?? "gpt-4o-mini",
      headers: { Authorization: `Bearer ${generic}` },
      speech: null,
    };
  }

  return null;
}

/** True when some AI backend is configured. */
export function isAiConfigured(): boolean {
  return resolveBackend() !== null;
}

/** The chat model every AI feature uses. Throws a friendly error when nothing is configured. */
export function getAiModel() {
  const backend = resolveBackend();
  if (!backend) throw new AiNotConfiguredError();
  const provider = createOpenAICompatible({
    name: backend.name,
    baseURL: backend.baseURL,
    headers: backend.headers,
    supportsStructuredOutputs: env("AI_STRUCTURED_OUTPUTS") !== "false",
  });
  return provider(backend.model);
}

/** Speech endpoint for the "Listen" feature, or null when the backend can't speak. */
export function getSpeechBackend(): Backend["speech"] {
  const backend = resolveBackend();
  if (!backend) throw new AiNotConfiguredError();
  return backend.speech;
}
