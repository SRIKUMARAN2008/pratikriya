import { beforeEach, describe, expect, test, vi } from "vitest";
import { parseAskEvents, type AskStreamEvent } from "../ask-stream";

const mocks = vi.hoisted(() => ({
  configured: true,
  quotaError: null as Error | null,
  partials: [] as unknown[],
  final: null as unknown,
  finalError: null as unknown,
}));

vi.mock("../ai-gateway.server", () => ({
  AiNotConfiguredError: class extends Error {
    constructor() {
      super("AI isn't configured");
    }
  },
  getAiModel: () => ({}),
  isAiConfigured: () => mocks.configured,
}));

vi.mock("../rate-limit.server", () => ({
  enforceAiQuota: async () => {
    if (mocks.quotaError) throw mocks.quotaError;
  },
}));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    streamObject: () => ({
      partialObjectStream: (async function* () {
        for (const p of mocks.partials) yield p;
      })(),
      object: mocks.finalError ? Promise.reject(mocks.finalError) : Promise.resolve(mocks.final),
    }),
  };
});

import { handleAskStream } from "../ask-stream.server";

function post(body: unknown) {
  return new Request("http://localhost/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function readEvents(res: Response): Promise<AskStreamEvent[]> {
  return parseAskEvents(`${await res.text()}\n`).events;
}

beforeEach(() => {
  mocks.configured = true;
  mocks.quotaError = null;
  mocks.partials = [];
  mocks.final = null;
  mocks.finalError = null;
});

describe("POST /api/ask", () => {
  test("rejects a bad body with 400", async () => {
    const res = await handleAskStream(post({ question: "" }));
    expect(res.status).toBe(400);
  });

  test("returns 503 when no AI backend is configured", async () => {
    mocks.configured = false;
    const res = await handleAskStream(post({ question: "Hi" }));
    expect(res.status).toBe(503);
  });

  test("returns the quota message with 429", async () => {
    mocks.quotaError = new Error("You've reached the guest limit");
    const res = await handleAskStream(post({ question: "Hi" }));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "You've reached the guest limit" });
  });

  test("streams partial answers then the final one", async () => {
    mocks.partials = [{ workingNotes: "…" }, { summary: "Because of Rayleigh scattering" }];
    mocks.final = {
      workingNotes: "hidden",
      summary: "Because of Rayleigh scattering",
      explanation: "Blue light scatters more.",
      diagram: null,
      keyTakeaways: ["Shorter wavelengths scatter more"],
      reflection: "Why are sunsets red?",
      relatedResources: null,
    };
    const res = await handleAskStream(post({ question: "Why is the sky blue?" }));
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const events = await readEvents(res);
    expect(events[0]).toMatchObject({
      type: "partial",
      answer: { summary: "Because of Rayleigh scattering" },
    });
    const done = events.at(-1);
    expect(done?.type).toBe("done");
    if (done?.type !== "done") return;
    expect(done.answer.explanation).toBe("Blue light scatters more.");
    expect(done.answer).not.toHaveProperty("workingNotes");
  });

  test("sends a friendly error event when the AI call fails", async () => {
    mocks.finalError = new Error("socket hang up");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const events = await readEvents(await handleAskStream(post({ question: "Hi" })));
    expect(events.at(-1)).toMatchObject({ type: "error" });
  });
});
