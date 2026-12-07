import { describe, expect, test } from "vitest";
import { encodeAskEvent, parseAskEvents, toPreviewAnswer } from "../ask-stream";
import { buildAskPrompt, unstructuredAnswer } from "../ask-prompt";

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("ask stream wire format", () => {
  test("events survive an encode/parse round trip", () => {
    const answer = unstructuredAnswer("Hello");
    const text =
      decode(encodeAskEvent({ type: "partial", answer })) +
      decode(encodeAskEvent({ type: "done", answer }));
    const { events, rest } = parseAskEvents(text);
    expect(rest).toBe("");
    expect(events.map((e) => e.type)).toEqual(["partial", "done"]);
  });

  test("keeps an unfinished line for the next chunk", () => {
    const line = decode(encodeAskEvent({ type: "error", message: "boom" }));
    const first = parseAskEvents(line.slice(0, 10));
    expect(first.events).toEqual([]);
    const second = parseAskEvents(first.rest + line.slice(10));
    expect(second.events).toEqual([{ type: "error", message: "boom" }]);
  });

  test("skips malformed lines instead of failing", () => {
    const { events } = parseAskEvents('not json\n{"type":"error","message":"x"}\n');
    expect(events).toEqual([{ type: "error", message: "x" }]);
  });
});

describe("toPreviewAnswer", () => {
  test("is null until the answer has text", () => {
    expect(toPreviewAnswer({ workingNotes: "solving…" })).toBeNull();
    expect(toPreviewAnswer(undefined)).toBeNull();
  });

  test("shows text but holds back diagram and links", () => {
    const preview = toPreviewAnswer({
      workingNotes: "secret",
      summary: "x = 2",
      explanation: "Step 1",
      diagram: { mermaid: "flowchart TD\n A-->", caption: "half" },
      relatedResources: [{ title: "W", url: "https://en.wikipedia.org/wiki/X", type: "reference" }],
    });
    expect(preview).toMatchObject({ summary: "x = 2", explanation: "Step 1" });
    expect(preview?.diagram).toBeNull();
    expect(preview?.relatedResources).toBeNull();
    expect(preview).not.toHaveProperty("workingNotes");
  });
});

describe("buildAskPrompt", () => {
  test("text questions use a plain prompt with the subject", () => {
    const { system, input } = buildAskPrompt({
      question: "Why is the sky blue?",
      subject: "Physics",
    });
    expect(system).toContain("Pratikriya");
    expect(input).toEqual({
      prompt: "Subject: Physics\n\nStudent's question:\nWhy is the sky blue?",
    });
  });

  test("image questions send the image as a message part", () => {
    const image = "data:image/png;base64,AAAA";
    const { input } = buildAskPrompt({ question: "Solve this", imageDataUrl: image });
    const parts = "messages" in input ? (input.messages?.[0]?.content ?? []) : [];
    expect(parts[0]).toMatchObject({ type: "text" });
    expect(parts[1]).toEqual({ type: "image", image });
  });
});
