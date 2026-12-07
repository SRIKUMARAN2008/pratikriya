import { NoObjectGeneratedError, streamObject } from "ai";
import { AiNotConfiguredError, getAiModel, isAiConfigured } from "./ai-gateway.server";
import { enforceAiQuota } from "./rate-limit.server";
import { normalizeAnswer, tryParseFallback } from "./answer-normalize";
import { AskInput, AskResponseSchema, buildAskPrompt, unstructuredAnswer } from "./ask-prompt";
import { encodeAskEvent, toPreviewAnswer, type AskStreamEvent } from "./ask-stream";

/** Minimum gap between two partial answers sent to the browser. */
const PARTIAL_INTERVAL_MS = 60;

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/**
 * POST /api/ask — the Ask tutor, streamed. The body is newline-delimited JSON
 * (see AskStreamEvent): partial answers while the model writes, then one final
 * "done" event with the checked answer, so the student starts reading within a
 * second or two instead of waiting for the whole answer.
 */
export async function handleAskStream(request: Request): Promise<Response> {
  let data;
  try {
    data = AskInput.parse(await request.json());
  } catch {
    return jsonError(400, "That question couldn't be read. Please try again.");
  }
  if (!isAiConfigured()) return jsonError(503, new AiNotConfiguredError().message);
  try {
    await enforceAiQuota("ask");
  } catch (error) {
    return jsonError(429, error instanceof Error ? error.message : "Too many requests.");
  }

  const { system, input } = buildAskPrompt(data);
  const result = streamObject({
    model: getAiModel(),
    system,
    ...input,
    schema: AskResponseSchema,
    temperature: 0.3,
    abortSignal: request.signal,
    // Errors are reported through `result.object` below; don't log them twice.
    onError: () => {},
  });

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AskStreamEvent) => controller.enqueue(encodeAskEvent(event));
      let lastSent = 0;
      try {
        for await (const partial of result.partialObjectStream) {
          const now = Date.now();
          if (now - lastSent < PARTIAL_INTERVAL_MS) continue;
          const preview = toPreviewAnswer(partial);
          if (!preview) continue;
          lastSent = now;
          send({ type: "partial", answer: preview });
        }
        send({ type: "done", answer: normalizeAnswer(await result.object) });
      } catch (error) {
        if (NoObjectGeneratedError.isInstance(error)) {
          const fallback = tryParseFallback(error.text);
          send({
            type: "done",
            answer: fallback ? normalizeAnswer(fallback) : unstructuredAnswer(error.text),
          });
        } else if (!request.signal.aborted) {
          console.error("[ask-stream] failed", error);
          send({
            type: "error",
            message:
              error instanceof AiNotConfiguredError
                ? error.message
                : "Pratikriya couldn't reach the AI service just now. Please try again in a moment.",
          });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed because the browser went away.
        }
      }
    },
  });

  return new Response(body, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      // Stop proxies (nginx, some CDNs) from buffering the stream.
      "x-accel-buffering": "no",
    },
  });
}
