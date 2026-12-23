// How the buttons of a card's foot stand when one line has no room for all of them.

/** Between two buttons, in pixels. */
export const FOOT_GAP = 8;
/** The widths are fractions of a pixel, and their sum is not exact. */
const ROUNDING = 0.05;

/**
 * Parts buttons of these widths into lines of `room`: as few lines as there can be, of those the parting with the fewest
 * buttons alone in a line, and of those the one that breaks before button number `group`. It answers how many buttons each
 * line has. A button wider than the room has a line of its own.
 */
export function footLines(widths: readonly number[], group: number, room: number): number[] {
  type Parting = { lines: number[]; cost: readonly [number, number, number] };
  const isLess = (a: Parting["cost"], b: Parting["cost"]): boolean => {
    const at = a.findIndex((part, index) => part !== b[index]);
    return at >= 0 && (a[at] ?? 0) < (b[at] ?? 0);
  };
  const partingFrom = (from: number): Parting => {
    if (from >= widths.length) return { lines: [], cost: [0, 0, 0] };
    let best: Parting | undefined;
    let taken = -FOOT_GAP;
    for (let to = from + 1; to <= widths.length; to += 1) {
      taken += FOOT_GAP + (widths[to - 1] ?? 0);
      if (to > from + 1 && taken > room + ROUNDING) break;
      const rest = partingFrom(to);
      const [lines, alone, offGroup] = rest.cost;
      const each: Parting = { lines: [to - from, ...rest.lines], cost: [lines + 1, alone + (to - from === 1 ? 1 : 0), offGroup + (from < group && to > group ? 1 : 0)] };
      if (!best || isLess(each.cost, best.cost)) best = each;
    }
    return best ?? { lines: [], cost: [0, 0, 0] };
  };
  return partingFrom(0).lines;
}
