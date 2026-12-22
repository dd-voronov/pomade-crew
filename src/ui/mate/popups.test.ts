import { describe, expect, it } from "vitest";

import { answered, type BesideItem, clear, closeBeside, escape, type MainItem, nextAfter, NO_POPUPS, openBeside, openMain, type Popups, share, stepFrom, swap, toggleWhole, unroll } from "./popups";

const FLOUR: MainItem = { kind: "card", projectId: "shop", cardId: "card-flour" };
const YEAST: MainItem = { kind: "card", projectId: "shop", cardId: "card-yeast" };
const TERMINAL: BesideItem = { kind: "terminal", projectId: "shop", taskId: "t-1" };
const OTHER_TERMINAL: BesideItem = { kind: "terminal", projectId: "shop", taskId: "t-2" };
const NOTES: BesideItem = { kind: "file", projectId: "shop", path: "Projects/shop/notes.md" };
const PLAN: BesideItem = { kind: "file", projectId: "shop", path: "Projects/shop/plan.md" };
const flour = openMain(NO_POPUPS, FLOUR);
const all = (popups: Popups, ...items: BesideItem[]): Popups => items.reduce(openBeside, popups);

describe("the popups of the first mate's screen", () => {
  it("stacks what opens beside a card: the terminal first, one at a time, each file once", () => {
    const three = all(flour, NOTES, TERMINAL, PLAN);
    expect(three.beside).toEqual({ items: [TERMINAL, NOTES, PLAN], open: 2 });
    expect(openBeside(three, { ...NOTES }).beside).toEqual({ items: [TERMINAL, NOTES, PLAN], open: 1 });
    expect(openBeside(three, OTHER_TERMINAL).beside).toEqual({ items: [OTHER_TERMINAL, NOTES, PLAN], open: 0 });
    expect(unroll(three, 1).beside?.open).toBe(1);
    expect(openBeside(NO_POPUPS, TERMINAL)).toBe(NO_POPUPS);
  });

  it("keeps the same one open when another of the stack is closed, else the one before it", () => {
    const three = all(flour, TERMINAL, NOTES, PLAN);
    expect(closeBeside(three, 0).beside).toEqual({ items: [NOTES, PLAN], open: 1 });
    expect(closeBeside(three, 2).beside).toEqual({ items: [TERMINAL, NOTES], open: 1 });
    expect(closeBeside(unroll(three, 0), 0).beside).toEqual({ items: [NOTES, PLAN], open: 0 });
    expect(closeBeside(openBeside(flour, NOTES), 0).beside).toBeUndefined();
  });

  it("hides the list when something opens beside, and nothing but the Owner shows it", () => {
    const hidden = openBeside(flour, TERMINAL);
    expect(hidden.list).toBe(false);
    for (const next of [clear(hidden), closeBeside(hidden, 0), openMain(hidden, YEAST), answered(hidden, FLOUR, YEAST), escape(hidden)]) expect(next.list).toBe(false);
    expect(openBeside({ ...hidden, list: true }, TERMINAL).list).toBe(false);
  });

  it("brings each card back with its popups and their places", () => {
    const placed = swap(share(all(flour, TERMINAL, NOTES), 0.4));
    const other = openMain(placed, YEAST);
    expect(other).toMatchObject({ main: YEAST, beside: undefined, share: 0.5, swapped: false });
    for (const back of [openMain(other, FLOUR), openMain(clear(placed), FLOUR)]) expect(back).toMatchObject({ beside: placed.beside, share: 0.4, swapped: true });
  });

  it("forgets them once the card is answered, and opens the next in its place", () => {
    const answer = answered(all(flour, TERMINAL), FLOUR, YEAST);
    expect(answer).toMatchObject({ main: YEAST, beside: undefined });
    expect(openMain(answer, FLOUR).beside).toBeUndefined();
    expect(answered(flour, FLOUR, undefined).main).toBeUndefined();
    // They went elsewhere while the answer was on its way.
    const elsewhere = openMain(all(flour, TERMINAL), { kind: "group" });
    expect(answered(elsewhere, FLOUR, YEAST).main).toEqual({ kind: "group" });
    expect(openMain(answered(elsewhere, FLOUR, YEAST), FLOUR).beside).toBeUndefined();
  });

  it("goes back one thing at a time with Esc", () => {
    const whole = toggleWhole(all(flour, TERMINAL), "beside");
    const one = escape(whole);
    expect(one).toMatchObject({ whole: undefined, main: FLOUR });
    expect(escape(one)).toMatchObject({ beside: undefined, main: FLOUR });
    expect(escape(escape(one)).main).toBeUndefined();
    expect(toggleWhole(whole, "beside").whole).toBeUndefined();
  });

  it("leaves neither popup too narrow", () => {
    expect(share(flour, 0.05).share).toBe(0.3);
    expect(share(flour, 0.95).share).toBe(0.7);
  });
});

describe("the cards that wait", () => {
  it("are stepped through around the ends", () => {
    expect(stepFrom(["a", "b", "c"], 2, 1)).toBe("a");
    expect(stepFrom(["a", "b", "c"], 0, -1)).toBe("c");
  });

  it("give the next in an answered one's place, else the last", () => {
    expect(nextAfter(["a", "b", "c"], 1)).toBe("c");
    expect(nextAfter(["a", "b", "c"], 2)).toBe("b");
    expect(nextAfter(["a"], 0)).toBeUndefined();
  });
});
