// Where everybody stands on a map with team leads. All folded and with room: on an ellipse around the Group Leader. Else
// on lines: the Group Leader, beside it the leads and the single crewmates, and behind each unfolded lead its crew. Of all
// ways to share the room out (who stands at which side, how wide each column is, whether an unfolded lead stands upright)
// the one that cuts the fewest titles is taken. A crew without a lead stands as `ring.ts` says.

export type Size = "full" | "small" | "icons";
export const SIZES: readonly Size[] = ["icons", "small", "full"];

/** `extra`: what stands before or after the title in the small size, in px. */
export type MapItem = { id: string; title: string; extra: number };
/** `crew`: of a lead, what is open of it. */
export type MapUnit = MapItem & { lead: boolean; open: boolean; crew: readonly MapItem[] };
/** `lines`: of its title. `upright`: the circle and the button stand over the title. */
export type Box = { x: number; y: number; w: number; h: number; lines: number; upright?: boolean };
/** `from`: the Group Leader to a unit of its own, or a lead to one of its crew. */
export type MapLine = { id: string; from: "mate" | "lead"; lead: string; d: string };
export type Placed = {
  height: number;
  boxes: ReadonlyMap<string, Box>;
  lines: readonly MapLine[];
  /** `row`: small, with its name beside it; `x` and `y` are its upper left corner then, else its middle. */
  mate: { x: number; y: number; as: "middle" | "row" };
  ellipse: boolean;
  /** Nothing is to be scrolled. */
  fits: boolean;
};
export type Room = { width: number; height: number };
/** The width of a text of a title in this weight, in px. */
export type Measure = (text: string, weight: number) => number;

/** A narrow screen has narrower units, nearer the Group Leader. */
export const NARROW = 1060;
const REACH = { wide: 0.35, narrow: 0.33 };
const RISE = 0.37;
const EDGE = 12;
/** Half of the room the Group Leader keeps, how far its wheel stands over its middle, the wheel's half with its halo, the room to the next column and where in it the lines turn. */
const MATE = { w: 64, h: 76, up: 25, wheel: 53, gap: 34, rail: 17 };
/** The Group Leader in a row over its crew, in a narrow tab: the row's height, the wheel's middle and its half. */
const ROW = { h: 64, x: 30, wheel: 22, below: 560 };
/** In the icons size, of one line of a crew. */
const PER_ROW = 5;
const ICON = { size: 40, step: 46 };
const TITLE = { crewmate: 500, lead: 600 };
/** A crewmate alone is no wider than this where its column is. */
const ALONE_MOST = 300;

type Range = readonly [min: number, max: number];
const CREW_ICONS = PER_ROW * ICON.step - (ICON.step - ICON.size);
const WIDTHS: Readonly<Record<Size, { lead: Range; upright: number; alone: Range; crew: Range }>> = {
  full: { lead: [214, 290], upright: 140, alone: [186, 300], crew: [190, 320] },
  small: { lead: [184, 290], upright: 136, alone: [150, 300], crew: [160, 340] },
  icons: { lead: [124, 124], upright: 124, alone: [ICON.size, ICON.size], crew: [CREW_ICONS, CREW_ICONS] },
};
/** Between two of a crew, two units, and a lead and its crew. */
const GAPS = { full: { crew: 8, unit: 22, level: 30 }, small: { crew: 6, unit: 18, level: 30 }, icons: { crew: 6, unit: 18, level: 22 } };
/** What a folded lead shows of each card under it. */
const PEEK = { full: 5, small: 4, icons: 4 };
export const cardsUnder = (crew: number): number => Math.min(2, crew);
/** Whether the button with the team's size has an icon: an unfolded lead goes without. */
export const hasTeamIcon = (size: Size, width: number, open: boolean): boolean => size !== "icons" && !open && width >= 224;

const isUnfolded = ({ open, crew }: MapUnit): boolean => open && crew.length > 0;

function linesOf(title: string, weight: number, room: number, measure: Measure): number {
  const space = measure(" ", weight);
  let lines = 1;
  let now = 0;
  for (const word of title.split(" ")) {
    const width = measure(word, weight);
    if (now > 0 && now + space + width > room) {
      lines += 1;
      now = 0;
    }
    now += (now > 0 ? space : 0) + width;
    // A word longer than the line goes on in the next.
    while (now > room && room > 0) {
      lines += 1;
      now -= room;
    }
  }
  return lines;
}

type Sized = Omit<Box, "x" | "y"> & { cut: boolean };

function crewmateBox({ title, extra }: MapItem, size: Size, w: number, most: number, measure: Measure): Sized {
  if (size === "icons") return { w: ICON.size, h: ICON.size, lines: 0, cut: false };
  const need = linesOf(title, TITLE.crewmate, size === "full" ? w - 66 : w - 54 - extra, measure);
  const lines = Math.min(need, most);
  return { w, h: size === "full" ? 35 + 17 * lines : 20 + 12 * lines, lines, cut: need > most };
}

function leadBox({ title, crew, open }: MapUnit, size: Size, w: number, most: number, upright: boolean, measure: Measure): Sized {
  if (size === "icons") return { w, h: 44, lines: 0, cut: false };
  const line = size === "full" ? 17 : 16;
  if (upright) {
    const need = linesOf(title, TITLE.lead, w - 26, measure);
    const lines = Math.min(need, 3);
    return { w, h: (size === "full" ? 80 : 50) + line * lines, lines, cut: need > 3, upright };
  }
  const button = crew.length === 0 ? 10 : (hasTeamIcon(size, w, open) ? 62 : 42) + (size === "full" ? 16 : 10);
  const need = linesOf(title, TITLE.lead, w - (size === "full" ? 60 : 50) - button, measure);
  const lines = Math.min(need, most);
  return { w, h: (size === "full" ? 43 : 24) + line * lines, lines, cut: need > most };
}

/** A line with round corners: along, down or up at `at`, along. */
function rail(x1: number, y1: number, at: number, x2: number, y2: number): string {
  const rise = Math.abs(y2 - y1);
  if (rise < 1) return `M${x1} ${y1}H${x2}`;
  const round = Math.min(8, rise / 2, Math.abs(at - x1), Math.abs(x2 - at));
  const [out, down] = [Math.sign(x2 - x1), Math.sign(y2 - y1)];
  return `M${x1} ${y1}H${at - out * round}Q${at} ${y1} ${at} ${y1 + down * round}V${y2 - down * round}Q${at} ${y2} ${at + out * round} ${y2}H${x2}`;
}

type Draft = { boxes: Map<string, Box>; lines: MapLine[] };
/** At the right of the Group Leader, or its left. */
type Side = 1 | -1;
/** One unit with its crew, as one block. `mid`: where its line from the Group Leader ends. `put`: `x` is its edge nearest the Group Leader. */
type Block = { unit: MapUnit; w: number; h: number; mid: number; cuts: number; put: (x: number, y: number, side: Side, draft: Draft) => void };
/** How a column is shared out. */
type Widths = { lead: number; crew: number; alone: number };
type How = { size: Size; most: number; upright: boolean; measure: Measure };

function boxOf({ cut: _cut, ...box }: Sized, x: number, y: number): Box {
  return { ...box, x, y };
}

function blockOf(unit: MapUnit, widths: Widths, { size, most, upright, measure }: How): Block {
  const unfolded = isUnfolded(unit);
  const own = unit.lead ? leadBox(unit, size, unfolded ? widths.lead : widths.alone, most, unfolded && upright, measure) : crewmateBox(unit, size, widths.alone, most, measure);
  if (!unfolded) {
    const under = unit.lead ? cardsUnder(unit.crew.length) * PEEK[size] : 0;
    return { unit, w: own.w, h: own.h + under, mid: own.h / 2, cuts: Number(own.cut), put: (x, y, side, { boxes }) => void boxes.set(unit.id, boxOf(own, side === 1 ? x : x - own.w, y)) };
  }
  const { crew: gap, level } = GAPS[size];
  const crew = unit.crew.map((each) => ({ id: each.id, box: crewmateBox(each, size, widths.crew, most, measure) }));
  const stack = size === "icons" ? Math.ceil(crew.length / PER_ROW) * ICON.step - (ICON.step - ICON.size) : crew.reduce((sum, { box }) => sum + box.h + gap, -gap);
  const h = Math.max(own.h, stack);
  const mid = size === "icons" ? h / 2 : besideOne(crew.map(({ box }) => box.h), gap, own.h, h, (h - stack) / 2);
  return {
    unit,
    w: own.w + level + widths.crew,
    h,
    mid,
    cuts: [own, ...crew.map(({ box }) => box)].filter(({ cut }) => cut).length,
    put(x, y, side, { boxes, lines }) {
      const middle = y + mid;
      const edge = x + side * own.w;
      const start = edge + side * level;
      const first = y + (h - stack) / 2;
      const join = (id: string, d: string): void => void lines.push({ id, from: "lead", lead: unit.id, d });
      boxes.set(unit.id, boxOf(own, side === 1 ? x : edge, middle - own.h / 2));
      if (size === "icons") {
        crew.forEach(({ id, box }, at) => {
          const [column, row] = [at % PER_ROW, Math.floor(at / PER_ROW)];
          const near = start + side * column * ICON.step;
          const top = first + row * ICON.step;
          const line = top + ICON.size / 2;
          boxes.set(id, boxOf(box, side === 1 ? near : near - ICON.size, top));
          join(id, column === 0 ? rail(edge, middle, edge + (side * level) / 2, near, line) : `M${near - side * (ICON.step - ICON.size)} ${line}H${near}`);
        });
        return;
      }
      let top = first;
      for (const { id, box } of crew) {
        boxes.set(id, boxOf(box, side === 1 ? start : start - box.w, top));
        join(id, rail(edge, middle, edge + side * (level / 2), start, top + box.h / 2));
        top += box.h + gap;
      }
    },
  };
}

/** The height of a lead's middle beside its crew: in line with one of them when that is near, so that no line has a small step. */
function besideOne(heights: readonly number[], gap: number, own: number, all: number, first: number): number {
  let top = first;
  let mid = all / 2;
  for (const h of heights) {
    const one = top + h / 2;
    if (Math.abs(one - all / 2) < 16 && one >= own / 2 && one + own / 2 <= all) mid = one;
    top += h + gap;
  }
  return mid;
}

/** How wide a side may be, and its columns for a share between. */
type Columns = { min: number; max: number; at: (share: number) => Widths & { all: number } };

function columnsOf(units: readonly MapUnit[], size: Size, upright: boolean): Columns {
  const { lead, upright: slim, alone, crew } = WIDTHS[size];
  const { level } = GAPS[size];
  const between = ([min, max]: Range, share: number): number => Math.floor(min + (max - min) * share);
  const at = units.some(isUnfolded)
    ? (share: number) => {
        const own = upright ? slim : between(lead, share);
        const theirs = between(crew, share);
        const all = own + level + theirs;
        return { lead: own, crew: theirs, alone: size === "icons" ? own : Math.min(all, ALONE_MOST), all };
      }
    : (share: number) => {
        const all = between(units.some((unit) => unit.lead) ? lead : alone, share);
        return { lead: all, crew: 0, alone: all, all };
      };
  return { min: at(0).all, max: at(1).all, at };
}
const shareOf = (room: number, { min, max }: { min: number; max: number }): number => (max === min ? 1 : Math.max(0, Math.min(1, (room - min) / (max - min))));

const heightOf = (blocks: readonly Block[], gap: number): number => (blocks.length === 0 ? 0 : blocks.reduce((sum, { h }) => sum + h + gap, -gap));
const cutsOf = (blocks: readonly Block[]): number => blocks.reduce((sum, { cuts }) => sum + cuts, 0);

/** One way to place them all. The least `cost` wins: to scroll is the worst, then each cut title. */
type Way = { cost: number; make: () => Placed };
const costOf = (need: number, height: number, cuts: number): number => (need > height ? 1000 + need - height : 0) + cuts * 6;

/** At both sides of the Group Leader, which moves over when one side needs more: the first `right` stand at its right. */
function besideMate(units: readonly MapUnit[], { width, height }: Room, how: How, right: number): Way | undefined {
  const { size, most, upright } = how;
  const sides = [units.slice(0, right), units.slice(right).reverse()].map((of) => ({ of, columns: of.length > 0 ? columnsOf(of, size, upright) : undefined }));
  const used = sides.flatMap(({ columns }) => columns ?? []);
  const room = width - 2 * EDGE - 2 * MATE.w - used.length * MATE.gap;
  const whole = { min: used.reduce((sum, { min }) => sum + min, 0), max: used.reduce((sum, { max }) => sum + max, 0) };
  if (room < whole.min) return undefined;
  const share = shareOf(room, whole);
  const gap = GAPS[size].unit;
  const made = sides.map(({ of, columns }) => {
    const widths = columns?.at(share);
    const blocks = widths ? of.map((unit) => blockOf(unit, widths, how)) : [];
    return { blocks, tall: heightOf(blocks, gap), wide: widths ? MATE.gap + widths.all : 0 };
  });
  const need = Math.max(...made.map(({ tall }) => tall)) + 2 * EDGE;
  const uneven = Math.abs(right - Math.ceil(units.length / 2));
  return {
    cost: costOf(need, height, made.reduce((sum, { blocks }) => sum + cutsOf(blocks), 0)) + (upright ? 4 : 0) + uneven * 3 + (1 - share) * 4 + most,
    make() {
      const all = Math.max(height, need);
      const keeps = made.map(({ wide }) => EDGE + MATE.w + wide);
      const x = Math.round(Math.min(Math.max(width / 2, keeps[1] ?? 0), width - (keeps[0] ?? 0)));
      // On a map that scrolls the Group Leader is where one sees it at the start.
      const y = Math.round(height / 2);
      const wheel = y - MATE.up;
      const draft: Draft = { boxes: new Map(), lines: [] };
      made.forEach(({ blocks, tall }, at) => {
        const side: Side = at === 0 ? 1 : -1;
        const near = x + side * (MATE.w + MATE.gap);
        const [first] = blocks;
        // One alone stands in line with the wheel.
        let top = Math.round(first && blocks.length === 1 ? Math.max(EDGE, Math.min(wheel - first.mid, all - EDGE - first.h)) : (all - tall) / 2);
        for (const block of blocks) {
          block.put(near, top, side, draft);
          draft.lines.push({ id: block.unit.id, from: "mate", lead: block.unit.id, d: rail(x + side * MATE.wheel, wheel, x + side * (MATE.w + MATE.rail), near, top + block.mid) });
          top += block.h + gap;
        }
      });
      return { height: all, ...draft, mate: { x, y, as: "middle" }, ellipse: false, fits: need <= height };
    },
  };
}

/** In a narrow tab: the Group Leader in a row at the top, all others under it, and a crew still beside its lead. */
function underMate(units: readonly MapUnit[], { width, height }: Room, how: How): Way {
  const { size, most } = how;
  const columns = columnsOf(units, size, true);
  const room = width - 2 * EDGE;
  const widths = columns.at(shareOf(room, columns));
  const gap = GAPS[size].unit;
  const blocks = units.map((unit) => blockOf(unit, { ...widths, alone: size === "icons" ? widths.alone : Math.min(room, 320) }, { ...how, upright: true }));
  const need = EDGE + ROW.h + heightOf(blocks, gap) + EDGE;
  return {
    cost: costOf(need, height, cutsOf(blocks)) + most,
    make() {
      const draft: Draft = { boxes: new Map(), lines: [] };
      const x = Math.round(Math.max(EDGE, (width - Math.max(...blocks.map(({ w }) => w))) / 2));
      const y = Math.round(Math.max(EDGE, (height - need) / 2));
      let top = y + ROW.h;
      let from = y + 2 * ROW.wheel;
      for (const block of blocks) {
        const { unit } = block;
        block.put(x, top, 1, draft);
        const box = draft.boxes.get(unit.id) ?? { y: top, h: block.h };
        draft.lines.push({ id: unit.id, from: "mate", lead: unit.id, d: `M${x + ROW.x} ${from}V${box.y}` });
        // Past the cards under a folded lead.
        from = isUnfolded(unit) ? box.y + box.h : top + block.h;
        top += block.h + gap;
      }
      return { height: Math.max(height, need), ...draft, mate: { x, y, as: "row" }, ellipse: false, fits: need <= height };
    },
  };
}

const meets = (a: Box, b: Box, gap: number): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** All folded, around the Group Leader; undefined where they don't fit. `slim`: narrower units, which may cut no title. */
function onEllipse(units: readonly MapUnit[], { width, height }: Room, screen: number, size: Size, slim: boolean, measure: Measure): Placed | undefined {
  const reach = screen < NARROW ? REACH.narrow : REACH.wide;
  const wide = size === "icons" ? { lead: 124, alone: ICON.size } : slim ? { lead: 224, alone: 178 } : { lead: 288, alone: 236 };
  const blocks = units.map((unit) => blockOf(unit, { lead: wide.lead, crew: 0, alone: unit.lead ? wide.lead : wide.alone }, { size, most: 2, upright: false, measure }));
  if (slim && cutsOf(blocks) > 0) return undefined;
  const places = blocks.map(({ w, h, mid }, at): Box => {
    const angle = -Math.PI / 2 + ((at + 0.5) * 2 * Math.PI) / units.length;
    const x = Math.round(Math.max(EDGE, Math.min(width * (0.5 + reach * Math.cos(angle)) - w / 2, width - EDGE - w)));
    return { x, y: Math.round(height * (0.5 + RISE * Math.sin(angle)) - mid), w, h, lines: 0 };
  });
  const mate: Box = { x: width / 2 - MATE.w, y: height / 2 - MATE.h, w: 2 * MATE.w, h: 2 * MATE.h, lines: 0 };
  const isFree = (box: Box, at: number): boolean => box.y >= EDGE && box.y + box.h <= height - EDGE && !meets(box, mate, 4) && places.slice(at + 1).every((other) => !meets(box, other, 8));
  if (!places.every(isFree)) return undefined;
  const draft: Draft = { boxes: new Map(), lines: [] };
  blocks.forEach((block, at) => {
    const { x = 0, y = 0 } = places[at] ?? {};
    block.put(x, y, 1, draft);
  });
  return { height, ...draft, mate: { x: width / 2, y: height / 2, as: "middle" }, ellipse: true, fits: true };
}

const MOST_LINES: Readonly<Record<Size, readonly number[]>> = { full: [2], small: [1, 2], icons: [0] };

/** `screen`: the width of the whole screen, of which the map is a part. */
export function placeAll(units: readonly MapUnit[], room: Room, screen: number, size: Size, measure: Measure): Placed {
  const round = units.some(isUnfolded) ? undefined : (onEllipse(units, room, screen, size, false, measure) ?? onEllipse(units, room, screen, size, true, measure));
  if (round) return round;
  const ways = MOST_LINES[size].flatMap((most) => {
    const beside = (size === "icons" ? [false] : [false, true]).flatMap((upright) => units.flatMap((_, at) => besideMate(units, room, { size, most, upright, measure }, at + 1) ?? []));
    return room.width < ROW.below ? [...beside, underMate(units, room, { size, most, upright: true, measure })] : beside;
  });
  return ways.reduce((best, one) => (one.cost < best.cost ? one : best), ways[0] ?? underMate(units, room, { size, most: 2, upright: true, measure })).make();
}
