import { describe, expect, it } from "vitest";
import { sanitizeMermaid } from "../mermaid-sanitize";

describe("sanitizeMermaid", () => {
  it("quotes labels that contain parentheses (the real failure seen in production)", () => {
    const input = [
      "graph TD",
      "    C --> D[Group: 2x(x+3) - 1(x+3)]",
      "    D --> E[(2x-1)(x+3) = 0]",
      "    E --> F[x = 1/2 or x = -3]",
    ].join("\n");
    const out = sanitizeMermaid(input);
    expect(out).toContain('D["Group: 2x(x+3) - 1(x+3)"]');
    expect(out).toContain('E["(2x-1)(x+3) = 0"]');
    // Labels without special characters stay as they were.
    expect(out).toContain("F[x = 1/2 or x = -3]");
  });

  it("quotes decision and round labels", () => {
    const out = sanitizeMermaid("flowchart LR\n  A{Is x > 0?} --> B(f(x) grows)");
    expect(out).toContain('A{"Is x > 0?"}');
    expect(out).toContain('B("f(x) grows")');
  });

  it("escapes double quotes inside labels", () => {
    const out = sanitizeMermaid('graph TD\n  A[say "hi" (twice)] --> B');
    expect(out).toContain('A["say #quot;hi#quot; (twice)"]');
  });

  it("leaves already-quoted labels alone", () => {
    const input = 'graph TD\n  A["f(x)"] --> B';
    expect(sanitizeMermaid(input)).toBe(input);
  });

  it("strips a markdown fence", () => {
    expect(sanitizeMermaid("```mermaid\ngraph TD\n  A --> B\n```")).toBe("graph TD\n  A --> B");
  });

  it("does not touch non-flowchart diagrams", () => {
    const pie = 'pie title Pets\n  "Dogs (big)" : 386';
    expect(sanitizeMermaid(pie)).toBe(pie);
  });
});
