import { supabase } from "@/integrations/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase-env";
import type { AskInputData, DoubtAnswer } from "./ask-prompt";
import { parseAskEvents } from "./ask-stream";

/** Thrown when the streaming endpoint isn't there (an older deploy), so the caller can fall back. */
export class AskStreamUnavailableError extends Error {
  constructor() {
    super("Streaming answers are not available on this server.");
    this.name = "AskStreamUnavailableError";
  }
}

async function authHeader(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured) return {};
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/**
 * Asks the tutor through POST /api/ask and calls `onPartial` as the answer is
 * written. Resolves with the final, checked answer.
 */
export async function streamAsk(
  data: AskInputData,
  { onPartial, signal }: { onPartial: (answer: DoubtAnswer) => void; signal?: AbortSignal },
): Promise<DoubtAnswer> {
  let response: Response;
  try {
    response = await fetch("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json", ...(await authHeader()) },
      body: JSON.stringify(data),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new AskStreamUnavailableError();
  }

  const isStream = response.headers.get("content-type")?.includes("application/x-ndjson");
  if (!response.ok || !isStream || !response.body) {
    if (response.status === 404 || response.status === 405 || (response.ok && !isStream)) {
      throw new AskStreamUnavailableError();
    }
    let message = "Something went wrong reaching Pratikriya. Please try again in a moment.";
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the generic message.
    }
    throw new Error(message);
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += value;
    const { events, rest } = parseAskEvents(done ? `${buffer}\n` : buffer);
    buffer = rest;
    for (const event of events) {
      if (event.type === "partial") onPartial(event.answer);
      else if (event.type === "done") return event.answer;
      else throw new Error(event.message);
    }
    if (done) break;
  }
  throw new Error("The answer was cut off. Please try again.");
}
