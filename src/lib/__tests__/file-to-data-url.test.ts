import { describe, expect, test } from "vitest";
import { fitWithin } from "../file-to-data-url";

describe("fitWithin", () => {
  test("leaves small images alone", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  test("scales the longest side down and keeps the ratio", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3000, 6000)).toEqual({ width: 1000, height: 2000 });
  });

  test("never returns a zero-sized side", () => {
    expect(fitWithin(10000, 1, 100)).toEqual({ width: 100, height: 1 });
  });
});
