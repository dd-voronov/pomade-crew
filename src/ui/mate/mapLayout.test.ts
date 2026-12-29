import { describe, expect, it } from "vitest";

import { type Box, type MapUnit, type Placed, placeAll, type Size } from "./mapLayout";
import { type Shown, shownAt, stepSize } from "./useMapView";

/** A letter is as wide as an average one of the interface's font at 12 px. */
const measure = (text: string): number => text.length * 6.3;
const title = (id: string, words = 5): string => `${id} ${"title ".repeat(words - 1).trim()}`;
const single = (id: string, words?: number): MapUnit => ({ id, title: title(id, words), extra: 0, lead: false, open: false, crew: [] });
const lead = (id: string, crew: number, open: boolean, words?: number): MapUnit => ({ id, title: title(id, words), extra: 0, lead: true, open, crew: Array.from({ length: crew }, (_, at) => ({ id: `${id}-${at}`, title: title(`${id}-${at}`, words), extra: 0 })) });
const WIDE = { width: 980, height: 640 };
const NARROW = { width: 424, height: 640 };
const place = (units: MapUnit[], room = WIDE, size: Size = "full"): Placed => placeAll(units, room, room.width + 300, size, measure);

function expectClear({ boxes, height }: Placed, width: number): void {
  const all = [...boxes.entries()];
  for (const [at, [id, one]] of all.entries()) {
    expect([id, one.x >= 0 && one.x + one.w <= width, one.y >= 0 && one.y + one.h <= height]).toEqual([id, true, true]);
    for (const [other, two] of all.slice(at + 1)) expect([id, other, one.x < two.x + two.w && two.x < one.x + one.w && one.y < two.y + two.h && two.y < one.y + one.h]).toEqual([id, other, false]);
  }
}
const boxOf = ({ boxes }: Placed, id: string): Box => {
  const box = boxes.get(id);
  if (!box) throw new Error(`no box of ${id}`);
  return box;
};

describe("where a crew with team leads stands", () => {
  it("is an ellipse with the Group Leader in its middle while all are folded", () => {
    const placed = place([lead("A", 3, false), single("b"), lead("C", 2, false), single("d")]);
    expect(placed).toMatchObject({ ellipse: true, fits: true, lines: [], mate: { x: 490, y: 320, as: "middle" } });
    expect([...placed.boxes.keys()]).toEqual(["A", "b", "C", "d"]);
    expectClear(placed, WIDE.width);
  });

  it("is on lines once one is unfolded: its crew beside it, further out, and the Group Leader moves aside", () => {
    const placed = place([lead("A", 3, true), single("b"), lead("C", 2, true), single("d")]);
    expect(placed).toMatchObject({ ellipse: false, fits: true });
    expect(placed.boxes.size).toBe(9);
    expectClear(placed, WIDE.width);
    expect(placed.mate.x).not.toBe(490);
    for (const id of ["A", "C"]) {
      const own = boxOf(placed, id);
      const side = Math.sign(own.x - placed.mate.x);
      for (const each of [`${id}-0`, `${id}-1`]) expect(Math.sign(boxOf(placed, each).x - own.x)).toBe(side);
    }
    expect(placed.lines.filter(({ from, lead: of }) => from === "lead" && of === "A").map(({ id }) => id)).toEqual(["A-0", "A-1", "A-2"]);
    expect(placed.lines.filter(({ from }) => from === "mate").map(({ id }) => id).sort()).toEqual(["A", "C", "b", "d"]);
  });

  it("stands a lead upright where that cuts fewer titles", () => {
    const crew = lead("A", 3, true, 9);
    expect(boxOf(place([crew], { width: 1200, height: 640 }), "A").upright).toBeFalsy();
    expect(boxOf(place([crew], { width: 600, height: 640 }), "A").upright).toBe(true);
  });

  it("puts the Group Leader in a row over its crew in a narrow tab, and a crew still beside its lead", () => {
    const placed = place([lead("A", 3, true), single("b"), lead("C", 2, true)], NARROW);
    expect(placed.mate.as).toBe("row");
    expectClear(placed, NARROW.width);
    expect(boxOf(placed, "A-0").x).toBeGreaterThan(boxOf(placed, "A").x + boxOf(placed, "A").w);
    expect(boxOf(placed, "b").y).toBeGreaterThan(boxOf(placed, "A-2").y);
  });

  it("fits 14 with three open leads in a window of 1280", () => {
    const crowd = [lead("A", 5, true, 5), lead("B", 4, true, 6), lead("C", 2, true, 5)];
    const placed = place(crowd, { width: 980, height: 626 });
    expect(placed.fits).toBe(true);
    expectClear(placed, 980);
  });

  it("scrolls what fits in no way, with nobody over another, in every size", () => {
    const crowd = Array.from({ length: 20 }, (_, at) => lead(`L${at}`, 12, true, 12));
    for (const size of ["full", "small", "icons"] as const)
      for (const room of [WIDE, NARROW]) {
        const placed = place(crowd, room, size);
        expect(placed.fits).toBe(false);
        expect(placed.height).toBeGreaterThan(room.height);
        expectClear(placed, room.width);
      }
  });

  it("gives a title of one long word the lines it takes", () => {
    const path = { ...lead("A", 1, true), title: "src/".repeat(20) };
    expect(boxOf(place([path]), "A").lines).toBe(2);
  });

  it("holds a lead that works alone, and nobody else", () => {
    expect(place([lead("A", 0, true)])).toMatchObject({ ellipse: true, fits: true });
  });
});

describe("the size", () => {
  const at = (chosen: Size | undefined, fitting: readonly Size[]): Shown => shownAt(chosen, (size) => ({ height: 1, boxes: new Map(), lines: [], mate: { x: 0, y: 0, as: "middle" }, ellipse: false, fits: fitting.includes(size) }));

  it("is full with room for all, small by itself without, and never the icons", () => {
    expect(at(undefined, ["full", "small"])).toMatchObject({ size: "full", bare: true });
    expect(at(undefined, ["small", "icons"])).toMatchObject({ size: "small", bare: false });
    expect(at(undefined, ["icons"])).toMatchObject({ size: "small", bare: false });
  });

  it("stays what the Owner chose, and shows its control for as long as that is no default", () => {
    expect(at("icons", ["full"])).toMatchObject({ size: "icons", bare: false });
    expect(at("full", [])).toMatchObject({ size: "full", bare: false });
    expect(at("full", ["full"])).toMatchObject({ size: "full", bare: true });
  });

  it("follows the room again when a step ends at the size the room gives", () => {
    expect(stepSize(at(undefined, ["full"]), -1)).toEqual({ choose: "small" });
    expect(stepSize(at("small", ["full"]), 1)).toEqual({ choose: undefined });
    expect(stepSize(at(undefined, []), 1)).toEqual({ choose: "full" });
    expect(stepSize(at(undefined, ["full"]), 1)).toBeUndefined();
    expect(stepSize(at("icons", ["full"]), -1)).toBeUndefined();
  });
});
