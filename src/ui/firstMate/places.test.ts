import { describe, expect, it } from "vitest";

import { type Laid, placesAround } from "./places";

const MATE = 116;
const overlap = ({ boxes }: Laid): boolean => boxes.some((a, at) => boxes.slice(at + 1).some((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2));
const isInside = ({ boxes }: Laid, w: number, h: number): boolean => boxes.every((box) => box.x - box.w / 2 >= 0 && box.x + box.w / 2 <= w && box.y - box.h / 2 >= 0 && box.y + box.h / 2 <= h);
const heights = (count: number): number[] => Array.from({ length: count }, (_, at) => 64 + (at % 3) * 16);

describe("the cards around the First Mate", () => {
  it("stand on a ring where there is room", () => {
    const laid = placesAround(heights(8), 212, { w: 1200, h: 680 }, MATE, true);
    expect(laid?.ring).toBeDefined();
    expect(laid?.boxes).toHaveLength(8);
  });

  it("never lie over each other, over the First Mate or out of the room, in any room they fit in", () => {
    let laidOut = 0;
    for (const w of [300, 440, 700, 1000, 1400])
      for (const h of [300, 420, 600, 900])
        for (let count = 1; count <= 8; count += 1) {
          const width = Math.max(140, Math.min(212, Math.floor((w - 14) / 2)));
          const laid = placesAround(heights(count), width, { w, h }, 64, false);
          if (!laid) continue;
          laidOut += 1;
          expect([w, h, count, overlap(laid), isInside(laid, w, h)]).toEqual([w, h, count, false, true]);
          expect(laid.boxes.some((box) => Math.abs(box.x - w / 2) < (box.w + 64) / 2 && Math.abs(box.y - h / 2) < (box.h + 64) / 2)).toBe(false);
        }
    expect(laidOut).toBeGreaterThan(80);
  });

  it("stand above and below it in a narrow room, and what has no place is told", () => {
    expect(placesAround(heights(4), 140, { w: 300, h: 420 }, 64, false)?.beside).toBe(true);
    expect(placesAround(heights(8), 140, { w: 300, h: 300 }, 64, false)).toBeUndefined();
  });
});
