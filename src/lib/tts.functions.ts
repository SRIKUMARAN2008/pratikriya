import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSpeechBackend } from "./ai-gateway.server";
import { enforceAiQuota } from "./rate-limit.server";
import { speechText } from "./speech-text";

const Input = z.object({
  text: z.string().min(1).max(4000),
});

/** Thrown message the client recognises to fall back to the browser's own voice. */
export const TTS_UNAVAILABLE = "TTS_UNAVAILABLE";

export const speakSummary = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => Input.parse(data))
  .handler(async ({ data }) => {
    const speech = getSpeechBackend();
    if (!speech) throw new Error(TTS_UNAVAILABLE);
    const input = speechText(data.text);
    if (!input) throw new Error(TTS_UNAVAILABLE);
    await enforceAiQuota("tts");

    const res = await fetch(speech.url, {
      method: "POST",
      headers: { ...speech.headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: speech.model,
        input,
        voice: "shimmer",
        response_format: "mp3",
        instructions:
          "Speak in a warm, friendly, encouraging female voice at a natural pace, like a kind tutor.",
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => "");
      console.error(`[tts] speech request failed: ${res.status} ${err.slice(0, 300)}`);
      throw new Error(TTS_UNAVAILABLE);
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    return { audio: toBase64(buf), mime: "audio/mpeg" as const };
  });

// Works on Node and on Workers runtimes without relying on Buffer.
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
