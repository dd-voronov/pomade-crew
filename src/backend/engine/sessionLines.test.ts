import { describe, expect, it } from "vitest";

import { earlierThan, type EngineLine, lineOf, PART_BYTES, partOf, sentPicture } from "./sessionLines.ts";

const said = (id: number, text = `line ${id}`): EngineLine => ({ kind: "said", id: `l-${id}`, at: id, text });
const SOME = [0, 1, 2, 3].map((id) => said(id));

describe("a line of the engine's in the view's words", () => {
  it("names who sent it, and each picture so that it is found again", () => {
    const line = lineOf({ kind: "sent", id: "s", at: 1, from: "captain", text: "look", queued: false, sent: { owner: { kind: "ask", id: "a-7" }, pictures: [{ name: "one.png" }, { name: "two.png" }] } });
    expect(line).toEqual({ kind: "sent", id: "s", at: 1, from: "owner", text: "look", pictures: [{ ref: "sent:ask:a-7:1", name: "one.png" }, { ref: "sent:ask:a-7:2", name: "two.png" }] });
    expect(sentPicture("sent:ask:a-7:2")).toEqual({ owner: { kind: "ask", id: "a-7" }, number: 2 });
    expect(sentPicture("sent:inbox:12:1")).toEqual({ owner: { kind: "inbox", id: 12 }, number: 1 });
    expect(sentPicture("result-4")).toBeUndefined();
  });

  it("shows the words beside files, never what the files hold, and says what waits", () => {
    const sent = { kind: "sent", id: "s", at: 1, from: "firstmate", text: "see <file>…</file>", words: "see", files: [{ name: "a.csv", bytes: 9 }] } as const;
    expect(lineOf({ ...sent, files: [...sent.files], queued: true })).toMatchObject({ from: "mate", text: "see", waits: "queued", files: [{ name: "a.csv", bytes: 9 }] });
    expect(lineOf({ ...sent, files: [...sent.files], queued: true, undelivered: true })).toMatchObject({ waits: "never" });
    expect(lineOf({ kind: "sent", id: "ask:a-7", at: 1, from: "captain", text: "look", queued: true, cancels: "a-7" })).toEqual({ kind: "sent", id: "ask:a-7", at: 1, from: "owner", text: "look", waits: "queued", cancel: "a-7" });
  });
});

describe("the lines of an answer", () => {
  it("count from the session's first line", () => {
    expect(partOf({ earlier: 10, lines: SOME, revision: "r1" })).toMatchObject({ base: null, from: 10, oldest: 10, revision: "r1" });
    expect(partOf({ earlier: 10, lines: [said(9)], revision: "r2", base: "r1", from: 3 })).toMatchObject({ base: "r1", from: 13, oldest: 10 });
    expect(partOf({ unchanged: true, revision: "r2" })).toBeNull();
  });

  it("are the newest that go in one, and the ones before are given when asked for", () => {
    const large = [0, 1, 2, 3].map((id) => said(id, "x".repeat(PART_BYTES * 0.4)));
    const answer = partOf({ earlier: 5, lines: large, revision: "r1", base: "r0", from: 0 });
    expect(answer).toMatchObject({ base: null, from: 7, oldest: 5 });
    expect(answer?.lines.map(({ id }) => id)).toEqual(["l-2", "l-3"]);
    const before = earlierThan({ earlier: 5, lines: large, revision: "r1" }, 7);
    expect([before.from, before.oldest, before.lines.map(({ id }) => id)]).toEqual([5, 5, ["l-0", "l-1"]]);
  });

  it("hold one line at least, however long it is", () => {
    expect(partOf({ earlier: 0, lines: [said(0), said(1, "x".repeat(PART_BYTES * 2))], revision: "r" })?.lines).toHaveLength(1);
  });
});
