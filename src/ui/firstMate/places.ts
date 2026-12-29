// The places of the cards around the First Mate: a ring where there is room for one, else two columns beside it, else rows
// above and below. What has no room is left to the caller, which tries again with fewer.

const GAP = 12;
/** Under the First Mate, for "+N more". */
const MORE_HIGH = 38;

/** `x` and `y` are its middle. */
export type Box = { x: number; y: number; w: number; h: number };
/** `ring`: the line they stand on. `beside`: "+N more" stands at the First Mate's right, not under it. */
export type Laid = { boxes: Box[]; ring?: { rx: number; ry: number }; beside?: true };

/** `heights`: of the cards, each `width` wide; `mate`: the First Mate's size, in the middle of the room; `more`: "+N more" is there too. Undefined when they don't fit. */
export function placesAround(heights: readonly number[], width: number, room: { w: number; h: number }, mate: number, more: boolean): Laid | undefined {
  const count = heights.length;
  const highest = Math.max(...heights);
  const [cx, cy] = [room.w / 2, room.h / 2];
  const below = more ? MORE_HIGH : 0;
  const fits = (boxes: readonly Box[], under = below): boolean =>
    boxes.every((a, at) => {
      if (a.x - a.w / 2 < 0 || a.x + a.w / 2 > room.w || a.y - a.h / 2 < 0 || a.y + a.h / 2 > room.h) return false;
      if (Math.abs(a.x - cx) < (a.w + mate) / 2 + GAP - 0.5 && Math.abs(a.y - (cy + under / 2)) < (a.h + mate + under) / 2 + GAP - 0.5) return false;
      return boxes.slice(at + 1).every((b) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 + GAP - 0.5 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 + GAP - 0.5);
    });

  // A ring, as small as it can be.
  const start = -Math.PI / 2 + (count % 2 === 0 ? Math.PI / count : 0);
  for (let size = 0.5; size <= 1.001; size += 0.05) {
    const [rx, ry] = [Math.min((room.w - width) / 2, 430) * size, Math.min((room.h - highest) / 2, 300) * size];
    const boxes = heights.map((h, at): Box => {
      const angle = start + (at * 2 * Math.PI) / count;
      return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle), w: width, h };
    });
    if (fits(boxes)) return count > 2 ? { boxes, ring: { rx, ry } } : { boxes };
  }

  // Two columns beside it, bent a little towards the middle at their ends.
  const column = (all: readonly number[], xOf: (row: number, rows: number) => number): Box[] => {
    let y = cy - (all.reduce((sum, h) => sum + h, 0) + GAP * (all.length - 1)) / 2;
    return all.map((h, row) => {
      const box = { x: xOf(row, all.length), y: y + h / 2, w: width, h };
      y += h + GAP;
      return box;
    });
  };
  const right = Math.ceil(count / 2);
  const reach = Math.min((room.w - width) / 2, (width + mate) / 2 + 70);
  for (const bend of [46, 24, 0]) {
    const inwards = (row: number, rows: number): number => (rows < 3 ? 0 : bend * ((2 * row) / (rows - 1) - 1) ** 2);
    const boxes = [
      ...column(heights.slice(0, right), (row, rows) => cx + reach - inwards(row, rows)),
      ...column(heights.slice(right).reverse(), (row, rows) => cx - reach + inwards(row, rows)).reverse(),
    ];
    if (fits(boxes)) return { boxes };
  }

  // Rows of two above and below it.
  const above = count <= 2 ? 1 : 2 * Math.ceil(count / 4);
  const boxes: Box[] = heights.map((h) => ({ x: cx, y: cy, w: width, h }));
  const lay = (places: readonly Box[], from: number, up: boolean): void => {
    const rows = Array.from({ length: Math.ceil(places.length / 2) }, (_, row) => places.slice(row * 2, row * 2 + 2));
    let edge = from;
    for (const row of up ? rows.reverse() : rows) {
      const tall = Math.max(...row.map(({ h }) => h));
      row.forEach((box, side) => {
        if (row.length > 1) box.x = cx + (side === 0 ? -1 : 1) * ((width + GAP) / 2);
        box.y = up ? edge - tall + box.h / 2 : edge + box.h / 2;
      });
      edge += (up ? -1 : 1) * (tall + GAP);
    }
  };
  lay(boxes.slice(0, above), cy - mate / 2 - GAP, true);
  lay(boxes.slice(above), cy + mate / 2 + GAP, false);
  return fits(boxes, 0) ? { boxes, beside: true } : undefined;
}
