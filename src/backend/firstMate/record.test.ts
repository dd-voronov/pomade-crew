import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { type Requests, requestsIn } from "./record.ts";
import { type Goes, sentText, stageOf } from "./shapes.ts";

const DAY = 24 * 60 * 60_000;
const BAKERY = { id: "g-bakery", name: "Bakery" };
const QUIZ = { id: "g-quiz", name: "QuizLab" };
const to = (group: typeof BAKERY): Goes => ({ to: group, by: "first-mate" });

function world(workspace = tempFolder()) {
  const file = join(workspace, "Apps/pomade-crew/engine/.first-mate/.pomade/requests.json");
  const at = { now: 10 * DAY };
  const said: string[] = [];
  const open = (): Requests => requestsIn({ workspace, say: (words) => said.push(words), now: () => at.now });
  return { workspace, file, at, said, open };
}
const sortedTo = (record: Requests, id: string, ...goes: Goes[]): void => record.sorted(id, { requests: goes.map((each, index) => ({ words: `Part ${index}`, goes: each })), answers: [], costUsd: 0.01 });

it("has a message on the disk before anything is done with it, and the same after a stop", () => {
  const { open, file, workspace } = world();
  const { id } = open().add("  The till is off. ");
  const again = open();
  expect(again.messages()).toMatchObject([{ id, text: "  The till is off. ", stage: "sorting" }]);
  sortedTo(again, id, to(BAKERY), { asks: { likely: ["g-quiz"], why: "Which?" } });
  expect(open().requests()).toEqual(again.requests());
  expect(open().requests().map(stageOf)).toEqual(["sent", "asks"]);
  // No git takes it in, whatever stands beside it.
  expect(readFileSync(join(workspace, "Apps/pomade-crew/engine/.first-mate/.gitignore"), "utf8")).toBe("*\n");
  expect(existsSync(`${file}.tmp`)).toBe(false);
});

it("takes one answer for a message: a second one changes nothing", () => {
  const record = world().open();
  const { id } = record.add("Fix it");
  sortedTo(record, id, to(BAKERY));
  const [before] = record.requests();
  sortedTo(record, id, to(QUIZ));
  record.waits(id, "Too late.");
  expect(record.requests()).toEqual([before]);
  expect(record.messages()).toEqual([]);
});

it("keeps the whole way of a request, its cost and the Owner's reply", () => {
  const { open, at, file } = world();
  const record = open();
  const { id } = record.add("Fix the timer");
  sortedTo(record, id, to(BAKERY));
  const request = (): NonNullable<ReturnType<Requests["request"]>> => record.requests()[0]!;
  const first = request().legs[0]!.askId;
  record.leg(first, { state: "there" });
  at.now += 5;
  record.leg(first, { state: "back", reason: "We have no timer." });
  expect(stageOf(request())).toBe("looking");
  record.goesOn(request().id, { asks: { likely: ["g-quiz"], why: "Which timer?" } }, { costUsd: 0.02 });
  expect(stageOf(request())).toBe("asks");
  const answer = record.add("The quiz's, of course");
  record.sorted(answer.id, { requests: [], answers: [{ request: request().id, to: QUIZ, added: "The quiz's, of course" }], costUsd: 0.01 });
  expect(request().asked).toMatchObject([{ why: "Which timer?", over: { to: "QuizLab", words: "The quiz's, of course" } }]);
  expect(sentText(request())).toBe("Part 0\n\nThe quiz's, of course");
  const second = request().legs[1]!.askId;
  expect(second).not.toBe(first);
  record.leg(second, { state: "taken", tasks: [{ id: "t-1", key: "QUIZ-1", title: "Old", began: false, status: "done" }, { id: "t-2", key: "QUIZ-2", title: "Timer", began: true, status: "active" }] });
  record.leg("unknown", { state: "back" });
  expect(open().request(request().id)?.legs).toMatchObject([{ group: "g-bakery", state: "back", reason: "We have no timer.", endedAt: 10 * DAY + 5 }, { group: "g-quiz", by: "owner", state: "taken" }]);
  expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ costUsd: 0.04 });
});

it("gives a message in parts to requests, a conversation and the Owner, in one write", () => {
  const record = world().open();
  const { id } = record.add("Fix it. Why blue? And red?");
  record.sorted(id, { requests: [{ words: "Fix it.", goes: to(BAKERY) }], answers: [], talk: { words: "Why blue?", changes: [] }, unsure: { words: "And red?", why: "Now?" }, costUsd: 0 });
  expect(record.requests()).toMatchObject([{ number: 1, message: id, words: "Fix it." }]);
  expect(record.conversations()).toMatchObject([{ number: 1, message: id, talks: [{ text: "Why blue?" }] }]);
  expect(record.messages()).toMatchObject([{ id, stage: "asks", text: "And red?", why: "Now?" }]);
  // Nobody sorts it again: the Owner says what it is.
  record.sorted(id, { requests: [{ words: "And red?", goes: to(BAKERY) }], answers: [], costUsd: 0 });
  record.waits(id, "Signed out.");
  expect(record.messages()).toMatchObject([{ stage: "asks" }]);
  expect(record.decides(id, "conversation")).toMatchObject({ number: 2 });
  expect([record.messages().length, record.requests().length, record.conversations().length]).toEqual([0, 1, 2]);
});

it("makes one conversation of a request, however often it is told to", () => {
  const record = world().open();
  sortedTo(record, record.add("Blue?").id, { asks: { likely: [], why: "Which?" } });
  const id = record.requests()[0]?.id ?? "";
  const first = record.becomesConversation(id);
  expect(first).toMatchObject({ number: 1 });
  expect(record.becomesConversation(id)).toEqual(first);
  expect(record.conversations()).toHaveLength(1);
});

it("keeps a greeting with its reply until the next message", () => {
  const record = world().open();
  record.sorted(record.add("Thanks!").id, { requests: [], answers: [], reply: "Gladly.", costUsd: 0 });
  expect(record.messages()).toMatchObject([{ text: "Thanks!", stage: "replied", reply: "Gladly." }]);
  record.add("Fix it");
  expect(record.messages()).toMatchObject([{ text: "Fix it" }]);
});

it("forgets what is over after 30 days, and beyond 500 of each kind, nothing that is open, and gives no number twice", () => {
  const { open, at } = world();
  const record = open();
  sortedTo(record, record.add("Open").id, { asks: { likely: [], why: "Which?" } });
  sortedTo(record, record.add("Late").id, to(BAKERY));
  sortedTo(record, record.add("Done").id, to(BAKERY));
  const [, late, done] = record.requests().map(({ legs }) => legs[0]?.askId ?? "");
  record.calledBack(done!, ["SHOP-1 is on main."]);
  const talk = (words: string): string => {
    const { id } = record.decides(record.add(words).id, "conversation");
    return id;
  };
  const answer = (id: string, more: object = {}): void => record.answered(id, record.conversation(id)!.talks[0]!.id, { reply: "Yes.", changed: [], costUsd: 0, ...more });
  talk("Waits for its reply");
  answer(talk("Holds a draft"), { draft: { text: "Bake." } });
  answer(talk("Over"));
  at.now += 30 * DAY + 1;
  // It took its group a month.
  record.leg(late!, { state: "taken", turn: "ended", tasks: [] });
  sortedTo(record, record.add("New").id, to(BAKERY));
  expect(record.requests().map(({ number }) => number)).toEqual([1, 2, 4]);
  expect(record.conversations().map(({ talks }) => talks[0]?.text)).toEqual(["Waits for its reply", "Holds a draft"]);
  for (let count = 0; count < 505; count += 1) record.closes(record.add(`No ${count}`).id);
  expect(record.requests()).toHaveLength(500);
  expect(record.requests().slice(0, 3).map(({ number }) => number)).toEqual([1, 4, 12]);
  const again = open();
  expect(again.decides(again.add("One more").id, {}).number).toBe(510);
}, 30_000);

it.each(["{", '{"format":2,"messages":[],"requests":[]}', '{"format":1,"messages":[{"id":1}],"requests":[],"conversations":[],"numbers":{"requests":0,"conversations":0},"costUsd":0}', '{"format":1,"messages":[],"requests":[{"id":"r","number":1,"words":"w","legs":[{}],"asked":[]}],"conversations":[],"numbers":{"requests":1,"conversations":0},"costUsd":0}'])("puts a damaged file aside and says so: %s", (text) => {
  const { open, file, said } = world();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  const record = open();
  expect(record.problem()).toContain("could not be read");
  expect(said).toHaveLength(1);
  const [aside] = readdirSync(dirname(file));
  expect(aside).toMatch(/^requests\.damaged-\d+\.json$/);
  expect(readFileSync(join(dirname(file), aside!), "utf8")).toBe(text);
  record.add("New");
  expect(open().messages()).toHaveLength(1);
});

it("writes nothing over a file that can be neither read nor moved", () => {
  const { open, file } = world();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "{");
  chmodSync(dirname(file), 0o500);
  onTestFinished(() => chmodSync(dirname(file), 0o700));
  const record = open();
  expect(record.problem()).toContain("takes no new ones");
  expect(() => record.add("New")).toThrow("takes no new ones");
  expect(readFileSync(file, "utf8")).toBe("{");
});

it("changes nothing when a write fails", () => {
  const { open, file } = world();
  const record = open();
  const { id } = record.add("Fix it");
  chmodSync(dirname(file), 0o500);
  onTestFinished(() => chmodSync(dirname(file), 0o700));
  expect(() => sortedTo(record, id, to(BAKERY))).toThrow();
  expect(record.requests()).toEqual([]);
  expect(record.messages()).toMatchObject([{ stage: "sorting" }]);
});
