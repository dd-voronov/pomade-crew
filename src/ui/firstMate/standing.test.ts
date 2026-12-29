import { describe, expect, it } from "vitest";

import type { GroupLine, RequestLine, RequestWhole, SortingLine } from "../../firstMate/api";
import { andNames, askedAt, atWork, awayWords, givenBack, isOut, needing, notRunning, questionsIn, quiet, receiptsIn, runsOf, stateOf, together, waitingCards, wayOf, wordsOf } from "./standing";

const group = (id: string, more: Partial<GroupLine> = {}): GroupLine => ({ id, name: id, icon: null, about: null, projects: [], engine: "running", leader: false, cards: [], working: [], finished: [], ...more });
const card = (id: string, when: number): GroupLine["cards"][number] => ({ id, kind: "decision", title: id, projectId: null, when });
const work = { task: "t", key: "T-1", title: "t", projectId: "" };
const request = (number: number, more: Partial<RequestLine> = {}): RequestLine => ({ id: `r${number}`, number, at: number, words: `words ${number}`, state: "on-its-way", ...more });
const message = (id: string, at: number, stage: SortingLine["stage"]): SortingLine => ({ id, at, text: id, stage });
const names = (groups: readonly GroupLine[]) => groups.map(({ id }) => id);

describe("how the groups stand", () => {
  const groups = [group("late", { cards: [card("a", 30)], working: [work] }), group("early", { cards: [card("b", 10), card("c", 40)] }), group("works", { working: [work], engine: "failed" }), group("idle"), group("broken", { engine: "failed" })];

  it("each stands in one place, the one whose card waits longest first", () => {
    expect([needing, atWork, notRunning, quiet].map((which) => names(which(groups)))).toEqual([["early", "late"], ["works"], ["broken"], ["idle"]]);
  });

  it("all cards stand by age, whatever the group", () => {
    expect(waitingCards(groups).map((each) => each.card.id)).toEqual(["b", "a", "c"]);
  });

  it("what happened while the Owner was away is one line, and none when nothing did", () => {
    const since = 20;
    expect(awayWords(groups, since)).toBe("While you were away: late and early began to need you.");
    expect(awayWords([group("a", { finished: [{ task: "t", key: "A-1", title: "t", at: 25 }, { task: "u", key: "A-2", title: "u", at: 15 }] })], since)).toBe("While you were away: 1 task got done.");
    expect(awayWords([group("a", { cards: [card("x", 21)], finished: [{ task: "t", key: "A-1", title: "t", at: 25 }, { task: "u", key: "A-2", title: "u", at: 26 }] })], since)).toBe("While you were away: a began to need you, and 2 tasks got done.");
    expect(awayWords(Array.from({ length: 5 }, (_, at) => group(`g${at}`, { cards: [card("x", 21)] })), since)).toBe("While you were away: 5 groups began to need you.");
    expect(awayWords(groups, 50)).toBeUndefined();
  });

  it("names stand as a sentence has them", () => {
    expect([[], ["A"], ["A", "B"], ["A", "B", "C"]].map(andNames)).toEqual(["", "A", "A and B", "A, B and C"]);
  });
});

describe("requests", () => {
  it("one that asks or is being called back says so, whatever its state", () => {
    expect(stateOf(request(1, { state: "needs-you", asks: { likely: [], why: "" } }))).toEqual({ is: "asks", words: "asks you" });
    expect(stateOf(request(1, { state: "in-work", callingBack: {} })).words).toBe("being called back");
    expect(stateOf(request(1, { state: "needs-you" })).words).toBe("needs you");
  });

  it("only one that a group has can be called back", () => {
    expect((["on-its-way", "in-work", "needs-you", "done", "called-back"] as const).filter((state) => isOut(request(1, { state })))).toEqual(["on-its-way", "in-work", "needs-you"]);
    expect(isOut(request(1, { asks: { likely: [], why: "" } }))).toBe(false);
    expect(isOut(request(1, { callingBack: {} }))).toBe(false);
  });

  it("the newest question comes first, and messages that wait stand behind the questions", () => {
    const asks = { likely: ["a"], why: "either" };
    const found = questionsIn({ requests: [request(5, { asks }), request(4, { asks, callingBack: {} }), request(3)], sorting: [message("waits", 9, "waits"), message("which", 7, "asks"), message("new", 8, "sorting")] });
    expect(found.map(({ is, id }) => [is, id])).toEqual([["which", "which"], ["group", "r5"], ["waits", "waits"]]);
  });

  it("all that came of one message has a receipt, until it is put away, asks or is called back", () => {
    const all = [request(6, { message: "m" }), request(5, { message: "m" }), request(4, { message: "m", asks: { likely: [], why: "" } }), request(3, { message: "other" }), request(2), request(1, { message: "m", state: "called-back" })];
    const numbers = (followed: string[], gone: string[] = []) => receiptsIn(all, new Set(followed), new Set(gone)).map(({ number }) => number);
    expect(numbers(["m"])).toEqual([5, 6]);
    expect(numbers(["m", "r2"], ["r6"])).toEqual([2, 5]);
    expect(numbers([])).toEqual([]);
  });

  it("the way tells each group it was with, what they made of it and what calling it back left", () => {
    const whole: RequestWhole = {
      ...request(7, { from: { id: "c1", number: 1 }, became: { id: "c2", number: 2 } }),
      asked: [],
      way: [
        { to: "a", name: "A", by: "owner", at: 1, endedAt: 2, is: "sent-back", said: "Not ours." },
        { to: "b", name: "B", by: "first-mate", at: 3, endedAt: 4, is: "called-back", left: ["B-1 was merged already."] },
      ],
      tasks: [{ id: "t", key: "B-1", title: "t", groupId: "b", status: "done" }],
    };
    expect(wayOf(whole)).toEqual([
      { at: 7, before: "You sent it from C-1" },
      { at: 1, before: "Went to", group: { id: "a", name: "A" } },
      { at: 2, group: { id: "a", name: "A" }, after: "sent it back", quote: "Not ours." },
      { at: 3, before: "Went to", group: { id: "b", name: "B" } },
      { group: { id: "b", name: "B" }, after: "made B-1 of it" },
      { at: 4, before: "You called it back", notes: ["B-1 was merged already."] },
      { before: "It goes on as C-2" },
    ]);
  });

  it("requests and conversations stand together by age, and one of only files goes by their names", () => {
    const files = [{ id: "f", name: "shelf.png", kind: "picture" as const, size: 1 }];
    const found = together([request(3), request(1, { words: " ", files })], [{ id: "c1", number: 1, title: "Talk", at: 2, requests: [] }], { request: () => "r", conversation: () => "c" });
    expect(found.map(({ number, words }) => [number, words])).toEqual([["R-3", "words 3"], ["C-1", "Talk"], ["R-1", "shelf.png"]]);
    expect(wordsOf(request(1, { words: "Look", files }))).toBe("Look");
    expect(wordsOf(request(1, { words: "", files, asks: { likely: [], why: "", gone: ["prices.csv"] } }))).toBe("shelf.png, prices.csv");
    expect(wordsOf(request(1, { words: "" }))).toBe("Files that are gone");
  });
});

describe("what is written", () => {
  it("a number is a link only where it stands alone, also with a Cyrillic С", () => {
    expect(runsOf("See R-12, с-5.")).toEqual([{ text: "See " }, { text: "R-12", mention: { kind: "request", number: 12 } }, { text: ", " }, { text: "с-5", mention: { kind: "conversation", number: 5 } }, { text: "." }]);
    for (const text of ["", "USR-12", "R-12a", "X-R-1", "R-1234567890"]) expect(runsOf(text)).toEqual([{ text }]);
  });

  it("an @ asks from the caret back to it, and not in the middle of a word", () => {
    expect(askedAt("Is @r-1 done", 7)).toEqual({ from: 3, words: "r-1" });
    expect(askedAt("@", 1)).toEqual({ from: 0, words: "" });
    expect(askedAt("Is @r-1 done", 12)).toBeUndefined();
    expect(askedAt("me@home", 7)).toBeUndefined();
  });

  it("words that come back never replace what was written meanwhile", () => {
    expect(givenBack("old", " ")).toBe("old");
    expect(givenBack("old", "new")).toBe("old\n\nnew");
  });
});
