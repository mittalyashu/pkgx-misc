import { describe, expect, test } from "bun:test";
import { multiSelect } from "../src/lib/select.ts";

describe("multiSelect", () => {
  test("returns an empty selection without touching the terminal when there are no options", async () => {
    expect(await multiSelect([])).toEqual([]);
  });
});
