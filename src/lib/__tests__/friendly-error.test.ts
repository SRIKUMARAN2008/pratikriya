import { describe, expect, it } from "vitest";
import { friendlyError } from "../friendly-error";

describe("friendlyError", () => {
  it("rewrites the exact provider error a student saw", () => {
    expect(
      friendlyError(
        new Error("Failed after 3 attempts. Last error: AI_APICallError: Service Unavailable"),
      ),
    ).toBe("The AI tutor is busy right now. Please try again in a minute.");
  });

  it("explains provider rate limits", () => {
    expect(friendlyError(new Error("429 Too Many Requests"))).toMatch(/lot of requests/);
    expect(friendlyError(new Error("RESOURCE_EXHAUSTED: quota exceeded"))).toMatch(
      /lot of requests/,
    );
  });

  it("keeps the app's own messages", () => {
    const own =
      "You've reached the guest limit of 10 requests an hour. Sign in to keep going, or try again later.";
    expect(friendlyError(new Error(own))).toBe(own);
    expect(friendlyError(new Error("Please choose an image file."))).toBe(
      "Please choose an image file.",
    );
  });

  it("handles network failures and timeouts", () => {
    expect(friendlyError(new TypeError("Failed to fetch"))).toMatch(/internet connection/);
    expect(friendlyError(new Error("The operation was aborted due to timeout"))).toMatch(
      /too long/,
    );
  });

  it("handles malformed model output", () => {
    expect(friendlyError(new Error("AI_NoObjectGeneratedError: No object generated"))).toMatch(
      /incomplete/,
    );
  });

  it("falls back for empty, non-Error or unreadable errors", () => {
    expect(friendlyError(undefined, "Grading failed.")).toBe("Grading failed.");
    expect(friendlyError(new Error(""), "Oops")).toBe("Oops");
    expect(friendlyError(new Error('{"error":{"code":1}}'), "Oops")).toBe("Oops");
  });
});
