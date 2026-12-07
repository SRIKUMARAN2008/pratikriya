/**
 * Streaming AI results from server functions to the browser. The server sends
 * newline-delimited JSON events through a RawStream: partial results while the
 * model writes, then the final result (or an error message). Pure helpers,
 * shared by both sides and free of server-only imports.
 */

export type StreamEvent<P, R> =
  { type: "partial"; value: P } | { type: "done"; value: R } | { type: "error"; message: string };

/**
 * What a streaming server function returns. `stream` is a RawStream on the
 * server and arrives in the browser as a ReadableStream. The two type-only
 * fields carry the partial and final result types to `readAiStream`.
 */
export type AiStream<P, R> = {
  stream: ReadableStream<Uint8Array> | { readonly stream: ReadableStream<Uint8Array> };
  readonly __partial?: P;
  readonly __result?: R;
};

const encoder = new TextEncoder();

export function encodeStreamEvent(event: unknown): Uint8Array {
  return encoder.encode(`${JSON.stringify(event)}\n`);
}

/** Splits a growing NDJSON buffer into complete objects plus the unfinished tail. */
export function parseNdjson<T extends { type: string }>(
  buffer: string,
): { events: T[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: T[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as T;
      if (event && typeof event === "object" && "type" in event) events.push(event);
    } catch {
      // A malformed line is skipped; the final "done" event still carries the full result.
    }
  }
  return { events, rest };
}

function toReadable(stream: AiStream<unknown, unknown>["stream"]): ReadableStream<Uint8Array> {
  return stream instanceof ReadableStream ? stream : stream.stream;
}

/**
 * Reads a streaming server function's result in the browser: calls `onPartial`
 * as partial results arrive and resolves with the final one. Throws the
 * server's message when the AI work failed.
 */
export async function readAiStream<P, R>(
  result: AiStream<P, R>,
  onPartial?: (partial: P) => void,
): Promise<R> {
  const reader = toReadable(result.stream).getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += value ? decoder.decode(value, { stream: true }) : decoder.decode();
      const { events, rest } = parseNdjson<StreamEvent<P, R>>(done ? `${buffer}\n` : buffer);
      buffer = rest;
      for (const event of events) {
        if (event.type === "partial") onPartial?.(event.value);
        else if (event.type === "done") return event.value;
        else throw new Error(event.message);
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  throw new Error("The response was cut off. Please try again.");
}

/** Text fields of a half-written object, for showing while the model writes. */
export function partialString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Count of the finished items in a half-written array (the last one may still be in progress). */
export function partialCount(value: unknown): number {
  return Array.isArray(value) ? value.filter((v) => v != null).length : 0;
}

/**
 * Live progress of a structured result (an exam paper, a notes pack, a verdict):
 * a headline, the text being written now, and counts of what is finished.
 */
export type ProgressPreview = {
  headline: string;
  text: string;
  counts: { label: string; done: number; target?: number }[];
};
