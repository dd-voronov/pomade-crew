import { closePopups, emptyPopups, openPopups, type PopupMain, POPUP_CARD_KEY_RE, type PopupsModel, popupsState } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { isMain, itemOf, type MainItem, nextAfter, popupOf, stepBack, stepFrom } from "./popups";

const CARD: MainItem = { kind: "card", cardId: "card-t1-flour" };
const TASK: MainItem = { kind: "task", projectId: "quizlab", taskId: "t-1" };

describe("the main popup's name with Pomade", () => {
  it.each<MainItem>([CARD, TASK, { kind: "group" }, { kind: "directions" }, { kind: "conversations" }, { kind: "terminal", tabId: "tab-1" }])("is read back as what was opened: $kind", (item) => {
    expect(itemOf(popupOf(item))).toEqual(item);
  });

  it("is one Pomade takes, also for the longest id a card may have", () => {
    for (const item of [{ kind: "card", cardId: `card-${"a".repeat(123)}` }, TASK] as const) {
      const popup = popupOf(item);
      expect(popup.kind === "card" && POPUP_CARD_KEY_RE.test(popup.key)).toBe(true);
    }
  });

  it("says nothing of what Crew never opens", () => {
    for (const main of [null, { kind: "file", path: "a.md" }, { kind: "card", key: "task:quizlab" }, { kind: "card", key: "elsewhere" }] as (PopupMain | null)[]) expect(itemOf(main)).toBeUndefined();
  });
});

const stateOf = (model: PopupsModel) => popupsState(model, 1280, 800);
const opened = (...given: Parameters<typeof openPopups>[1][]): PopupsModel =>
  given.reduce((model, params) => {
    const next = openPopups(model, params);
    if (!next.ok) throw new Error(next.error.message);
    return next.model;
  }, emptyPopups());

it("tells the main popup from another", () => {
  const state = stateOf(opened({ main: popupOf(CARD) }));
  expect([CARD, TASK, { kind: "terminal", tabId: "tab-1" } as const].map((item) => isMain(state, item))).toEqual([true, false, false]);
  expect(isMain(stateOf(opened({ main: { kind: "terminal", tabId: "tab-1" } })), { kind: "terminal", tabId: "tab-1" })).toBe(true);
});

it("goes back one step at a time: the one that covers, the open one beside, the other beside, the main one", () => {
  const terminal = { kind: "terminal", tabId: "tab-1" } as const;
  const file = { kind: "file", path: "docs/limits.md" } as const;
  let model: PopupsModel = { ...opened({ main: popupOf(CARD) }, { beside: terminal }, { beside: file }), expanded: "beside" };
  expect(stepBack(stateOf(model))).toEqual({ does: "shrink" });
  model = { ...model, expanded: null };
  expect(stepBack(stateOf(model))).toEqual({ does: "close", item: file });
  model = closePopups(model, { item: file });
  expect(stepBack(stateOf(model), true)).toEqual({ does: "close", item: terminal });
  model = closePopups(model, { item: terminal });
  expect(stepBack(stateOf(model))).toEqual({ does: "close" });
  expect(stepBack(stateOf(model), true)).toEqual({ does: "return" });
  expect(stepBack(stateOf(closePopups(model, {})))).toBeUndefined();
});

it("steps through the cards that wait, around the end", () => {
  expect([stepFrom(["a", "b", "c"], 2, 1), stepFrom(["a", "b", "c"], 0, -1), stepFrom([], -1, 1)]).toEqual(["a", "c", undefined]);
});

it("goes on to the card in the place of the one answered, or the last", () => {
  expect([nextAfter(["a", "b", "c"], 0), nextAfter(["a", "b", "c"], 2), nextAfter(["a"], 0)]).toEqual(["b", "b", undefined]);
});
