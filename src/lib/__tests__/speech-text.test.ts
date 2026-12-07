import { describe, expect, it } from "vitest";
import { speechText } from "../speech-text";

describe("speechText", () => {
  it("drops markdown symbols", () => {
    expect(speechText("**Great** job!\n\n- first\n- second\n# Title")).toBe(
      "Great job! first second Title",
    );
  });

  it("keeps link text and drops code blocks", () => {
    expect(speechText("See [Khan](https://k.org)\n```js\nx()\n```\nend")).toBe("See Khan end");
  });

  it("reads simple inline maths in words", () => {
    expect(speechText("So $x^2 + \\frac{1}{2}$ works")).toBe("So x squared + 1 over 2 works");
    expect(speechText("$\\sqrt{49} = 7$")).toBe("square root of 49 = 7");
  });

  it("skips display maths", () => {
    expect(speechText("Use this:\n$$x = \\frac{-b}{2a}$$\nDone.")).toBe("Use this: Done.");
  });

  it("leaves plain text alone", () => {
    expect(speechText("Plants make food from sunlight.")).toBe("Plants make food from sunlight.");
  });
});
