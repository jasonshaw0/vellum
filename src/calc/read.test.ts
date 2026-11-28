import { describe, expect, it } from "vitest";
import { parseReply, readError } from "./read";

describe("reading the model's reply", () => {
  it("takes one line per row, cleaning what it doesn't trust", () => {
    const text = '```json\n{"lines":[{"kind":"define","latex":"a=2","expr":"2","name":"a"},{"kind":"evaluate","latex":"a+1=","expr":"a+1"},{"kind":"weird","expr":"x"},{"kind":"function","name":"f(x)","params":["x","1bad"],"expr":"x**2"}]}\n```';
    const lines = parseReply(text, 5);
    expect(lines).toHaveLength(5);
    expect(lines[0]).toEqual({ kind: "define", latex: "a=2", expr: "2", name: "a" });
    expect(lines[1]!.kind).toBe("evaluate");
    expect(lines[2]!.kind).toBe("text");
    expect(lines[3]!.name).toBeUndefined();
    expect(lines[3]!.params).toEqual(["x"]);
    expect(lines[4]).toEqual({ kind: "text", latex: "", expr: "" });
  });

  it("refuses replies that aren't JSON", () => {
    expect(() => parseReply("sorry", 1)).toThrow(/unreadable/);
  });

  it("explains failures plainly", () => {
    expect(readError(new Error("no-key"))).toMatch(/Settings › Calculator/);
    expect(readError(new Error("403: API key not valid"))).toMatch(/refused the API key/);
  });
});
