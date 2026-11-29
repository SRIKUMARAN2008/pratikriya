import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  request: null as Request | null,
  rpc: vi.fn(),
  getClaims: vi.fn(),
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => mocks.request,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: mocks.rpc,
    auth: { getClaims: mocks.getClaims },
  },
}));

import { AI_LIMITS, enforceAiQuota } from "../rate-limit.server";

function makeRequest(headers: Record<string, string> = {}) {
  return new Request("https://example.test/_serverFn/x", { method: "POST", headers });
}

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.getClaims.mockReset();
  mocks.request = makeRequest({ "cf-connecting-ip": "203.0.113.7" });
});

describe("enforceAiQuota", () => {
  test("allows a guest under the limit and keys by hashed IP", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    await expect(enforceAiQuota("ask")).resolves.toBeUndefined();

    const [fn, args] = mocks.rpc.mock.calls[0];
    expect(fn).toBe("consume_ai_quota");
    expect(args.p_limit).toBe(AI_LIMITS.ask.guest);
    expect(args.p_key).toMatch(/^ask:ip:[0-9a-f]{64}$/);
    expect(args.p_key).not.toContain("203.0.113.7");
  });

  test("blocks a guest over the limit with a sign-in hint", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    await expect(enforceAiQuota("tts")).rejects.toThrow(/guest limit.*Sign in/);
  });

  test("uses the account and the higher limit for signed-in users", async () => {
    mocks.request = makeRequest({ authorization: "Bearer a.b.c" });
    mocks.getClaims.mockResolvedValue({ data: { claims: { sub: "user-123" } }, error: null });
    mocks.rpc.mockResolvedValue({ data: true, error: null });

    await enforceAiQuota("deepen");
    const [, args] = mocks.rpc.mock.calls[0];
    expect(args.p_key).toBe("deepen:user:user-123");
    expect(args.p_limit).toBe(AI_LIMITS.deepen.user);
  });

  test("treats an invalid token as a guest", async () => {
    mocks.request = makeRequest({ authorization: "Bearer a.b.c" });
    mocks.getClaims.mockResolvedValue({ data: null, error: new Error("bad jwt") });
    mocks.rpc.mockResolvedValue({ data: true, error: null });

    await enforceAiQuota("ask");
    expect(mocks.rpc.mock.calls[0][1].p_key).toMatch(/^ask:ip:/);
  });

  test("fails open when the quota store errors", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rpc.mockResolvedValue({ data: null, error: new Error("function does not exist") });
    await expect(enforceAiQuota("ask")).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
