import { RawStream } from "@tanstack/react-start";
import { APICallError, NoObjectGeneratedError } from "ai";
import { AiNotConfiguredError } from "./ai-gateway.server";
import { encodeStreamEvent, type AiStream, type StreamEvent } from "./ai-stream";

/** Minimum gap between two partial results sent to the browser. */
const PARTIAL_INTERVAL_MS = 80;

const UNREACHABLE =
  "Pratikriya couldn't reach the AI service just now. Please try again in a moment.";

/** The message the student sees: our own errors as written, provider failures as one calm line. */
function messageFor(error: unknown): string {
  if (error instanceof AiNotConfiguredError) return error.message;
  if (
    APICallError.isInstance(error) ||
    NoObjectGeneratedError.isInstance(error) ||
    error instanceof TypeError
  ) {
    return UNREACHABLE;
  }
  return error instanceof Error && error.message ? error.message : UNREACHABLE;
}

/**
 * Runs `work` after the response has started and streams its progress: every
 * `emit(partial)` reaches the browser (at most every 80 ms), then the value
 * `work` returns, or its error message. Do the checks that should fail the
 * request outright (sign-in, quota, missing input) before calling this.
 */
export function aiStream<P, R>(work: (emit: (partial: P) => void) => Promise<R>): AiStream<P, R> {
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: StreamEvent<P, R>) => {
        if (!open) return;
        try {
          controller.enqueue(encodeStreamEvent(event));
        } catch {
          open = false; // The browser went away.
        }
      };
      let lastSent = 0;
      const emit = (partial: P) => {
        const now = Date.now();
        if (now - lastSent < PARTIAL_INTERVAL_MS) return;
        lastSent = now;
        send({ type: "partial", value: partial });
      };
      try {
        send({ type: "done", value: await work(emit) });
      } catch (error) {
        console.error("[ai-stream] failed", error);
        send({ type: "error", message: messageFor(error) });
      } finally {
        open = false;
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });
  return { stream: new RawStream(body, { hint: "text" }) } as unknown as AiStream<P, R>;
}

/**
 * Feeds each partial object of a `streamObject` call to `onPartial`, then
 * resolves with the finished, schema-checked object.
 */
export async function collectObject<
  S extends { partialObjectStream: AsyncIterable<unknown>; object: PromiseLike<unknown> },
>(result: S, onPartial: (partial: Record<string, unknown>) => void): Promise<Awaited<S["object"]>> {
  for await (const partial of result.partialObjectStream) {
    if (partial && typeof partial === "object") onPartial(partial as Record<string, unknown>);
  }
  return (await result.object) as Awaited<S["object"]>;
}

/** Same for `streamText`: calls `onText` with the text so far, resolves with all of it. */
export async function collectText(
  result: { textStream: AsyncIterable<string>; text: PromiseLike<string> },
  onText: (textSoFar: string) => void,
): Promise<string> {
  let soFar = "";
  for await (const delta of result.textStream) {
    soFar += delta;
    onText(soFar);
  }
  return await result.text;
}
