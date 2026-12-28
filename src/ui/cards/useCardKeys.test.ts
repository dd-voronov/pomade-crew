import { describe, expect, it } from "vitest";

import { keyOf, numberPressed } from "./useCardKeys";

const press = (code: string, more: object = {}) => numberPressed({ code, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, ...more });

describe("the keys of a card's buttons", () => {
  it("count from the last button, which is the main one", () => {
    expect([0, 1, 2].map((at) => keyOf(at, 3))).toEqual([3, 2, 1]);
    expect(keyOf(0, 1)).toBe(1);
    expect([0, 1].map((at) => keyOf(at, 10))).toEqual([undefined, 9]);
  });

  it("are a number with Cmd and nothing else", () => {
    expect(press("Digit1")).toBe(1);
    expect(press("Numpad3")).toBe(3);
    expect(press("Digit1", { metaKey: false })).toBeUndefined();
    for (const more of ["ctrlKey", "altKey", "shiftKey"]) expect(press("Digit1", { [more]: true })).toBeUndefined();
    for (const code of ["Digit0", "KeyF", "Enter"]) expect(press(code)).toBeUndefined();
  });
});
