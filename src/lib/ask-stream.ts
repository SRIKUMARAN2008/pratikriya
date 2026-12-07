/**
 * Wire format of POST /api/ask: one JSON object per line. Pure helpers shared by
 * the server endpoint and the browser, kept free of server-only imports.
 */
import { normalizeAnswer } from "./answer-normalize";
import type { DoubtAnswer } from "./ask-prompt";

export type AskStreamEvent =
  | { type: "partial"; answer: DoubtAnswer }
  | { type: "done"; answer: DoubtAnswer }
  | { type: "error"; message: string };

const encoder = new TextEncoder();

export function encodeAskEvent(event: AskStreamEvent): Uint8Array {
  return encoder.encode(`${JSON.stringify(event)}\n`);
}

/**
 * The part of a half-written answer that is safe to show: text fields only. The
 * diagram and links wait for the final answer, since a half-written mermaid
 * diagram or URL would render broken. Null until the summary has started.
 */
export function toPreviewAnswer(partial: unknown): DoubtAnswer | null {
  const answer = normalizeAnswer(partial);
  if (!answer.summary && !answer.explanation) return null;
  return { ...answer, diagram: null, relatedResources: null };
}

/** Splits a growing NDJSON buffer into complete events plus the unfinished tail. */
export function parseAskEvents(buffer: string): { events: AskStreamEvent[]; rest: string } {
  const lines = buffer.split("\n");
  const rest = lines.pop() ?? "";
  const events: AskStreamEvent[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as AskStreamEvent;
      if (event && typeof event === "object" && "type" in event) events.push(event);
    } catch {
      // A malformed line is skipped; the final "done" event still carries the full answer.
    }
  }
  return { events, rest };
}
