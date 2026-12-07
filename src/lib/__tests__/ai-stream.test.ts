import { APICallError } from "ai";
import { describe, expect, test, vi } from "vitest";
import { aiStream, collectObject, collectText } from "../ai-stream.server";
import { partialCount, partialString, readAiStream } from "../ai-stream";

async function* items<T>(...values: T[]) {
  for (const v of values) yield v;
}

describe("aiStream + readAiStream", () => {
  test("delivers partials, then the final value", async () => {
    const seen: string[] = [];
    const result = aiStream<{ text: string }, { answer: string }>(async (emit) => {
      emit({ text: "Hel" });
      await new Promise((r) => setTimeout(r, 100));
      emit({ text: "Hello" });
      return { answer: "Hello!" };
    });
    const final = await readAiStream(result, (p) => seen.push(p.text));
    expect(final).toEqual({ answer: "Hello!" });
    expect(seen).toEqual(["Hel", "Hello"]);
  });

  test("throttles partials that come faster than the browser needs", async () => {
    const seen: number[] = [];
    const result = aiStream<number, string>(async (emit) => {
      for (let i = 0; i < 50; i++) emit(i);
      return "done";
    });
    await readAiStream(result, (p) => seen.push(p));
    expect(seen).toEqual([0]);
  });

  test("passes our own error messages through", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = aiStream(async () => {
      throw new Error("Upload at least one file.");
    });
    await expect(readAiStream(result)).rejects.toThrow("Upload at least one file.");
  });

  test("turns provider failures into one calm message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = aiStream(async () => {
      throw new APICallError({
        message: "Incorrect API key provided: sk-…",
        url: "https://api.example.com",
        requestBodyValues: {},
        statusCode: 401,
      });
    });
    const error = await readAiStream(result).catch((e: Error) => e);
    expect(String(error)).toContain("couldn't reach the AI service");
    expect(String(error)).not.toContain("sk-");
  });
});

describe("collectObject / collectText", () => {
  test("collectObject reports each partial object and returns the final one", async () => {
    const partials: unknown[] = [];
    const final = await collectObject(
      {
        partialObjectStream: items({ a: 1 }, null, { a: 1, b: 2 }),
        object: Promise.resolve({ a: 1, b: 2 }),
      },
      (p) => partials.push(p),
    );
    expect(final).toEqual({ a: 1, b: 2 });
    expect(partials).toEqual([{ a: 1 }, { a: 1, b: 2 }]);
  });

  test("collectText reports the text so far", async () => {
    const seen: string[] = [];
    const text = await collectText(
      { textStream: items("Ice ", "floats"), text: Promise.resolve("Ice floats") },
      (t) => seen.push(t),
    );
    expect(text).toBe("Ice floats");
    expect(seen).toEqual(["Ice ", "Ice floats"]);
  });
});

describe("partial helpers", () => {
  test("partialString and partialCount tolerate half-written values", () => {
    expect(partialString(undefined)).toBe("");
    expect(partialString("abc")).toBe("abc");
    expect(partialCount([{ a: 1 }, undefined, { b: 2 }])).toBe(2);
    expect(partialCount("not an array")).toBe(0);
  });
});
