import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { type Goes, messageLines, type Requests, requestsIn, sentText, stateOf } from "./record.ts";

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
  expect(open().requests().map(stateOf)).toEqual(["sent", "asks"]);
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
  expect(record.messages()).toMatchObject([{ stage: "sorted" }]);
});

it("keeps the whole way of a request, its cost and the Owner's reply", () => {
  const { open, at } = world();
  const record = open();
  const { id } = record.add("Fix the timer");
  sortedTo(record, id, to(BAKERY));
  const request = (): NonNullable<ReturnType<Requests["request"]>> => record.requests()[0]!;
  const first = request().legs[0]!.askId;
  record.leg(first, { state: "there" });
  at.now += 5;
  record.leg(first, { state: "back", reason: "We have no timer." });
  expect(stateOf(request())).toBe("looking");
  record.goesOn(request().id, { asks: { likely: ["g-quiz"], why: "Which timer?" } }, { costUsd: 0.02 });
  expect(stateOf(request())).toBe("asks");
  const answer = record.add("The quiz's, of course");
  record.sorted(answer.id, { requests: [], answers: [{ request: request().id, to: QUIZ, added: "The quiz's, of course" }], costUsd: 0.01 });
  expect(request()).not.toHaveProperty("ask");
  expect(sentText(request())).toBe("Part 0\n\nThe quiz's, of course");
  const second = request().legs[1]!.askId;
  expect(second).not.toBe(first);
  record.leg(second, { state: "taken", tasks: [{ id: "t-1", key: "QUIZ-1", title: "Old", began: false }, { id: "t-2", key: "QUIZ-2", title: "Timer", began: true }] });
  record.leg("unknown", { state: "back" });
  expect(open().request(request().id)?.legs).toMatchObject([{ group: "g-bakery", state: "back", reason: "We have no timer.", endedAt: 10 * DAY + 5 }, { group: "g-quiz", by: "owner", state: "taken" }]);
  expect(record.messages()[0]?.costUsd).toBe(0.03);
  expect(messageLines(record, at.now, () => undefined)[0]?.requests).toMatchObject([{ state: "taken", to: "g-quiz", task: { id: "t-2", key: "QUIZ-2" }, tried: [{ to: "g-bakery", name: "Bakery", said: "We have no timer." }] }]);
});

it("shows what is open, what waits and why, and the last day", () => {
  const { open, at } = world();
  const record = open();
  const old = record.add("Old and done");
  const stuck = record.add("Old and on its way");
  sortedTo(record, old.id, to(BAKERY));
  record.leg(record.requests()[0]!.legs[0]!.askId, { state: "taken" });
  sortedTo(record, stuck.id, to(QUIZ));
  at.now += DAY + 1;
  const fresh = record.add("Hello");
  record.waits(fresh.id, "Claude is signed out.");
  expect(messageLines(record, at.now, () => "Its engine starts.")).toEqual([
    { id: stuck.id, at: 10 * DAY, text: "Old and on its way", stage: "sorted", requests: [{ id: record.requests()[1]!.id, words: "Part 0", at: 10 * DAY, state: "sent", to: "g-quiz", waits: "Its engine starts.", tried: [] }] },
    { id: fresh.id, at: at.now, text: "Hello", stage: "waits", why: "Claude is signed out.", requests: [] },
  ]);
});

it("forgets what is settled after 30 days, and beyond 500 messages, and nothing that is open", () => {
  const { open, at } = world();
  const record = open();
  const asked = record.add("Open");
  sortedTo(record, asked.id, { asks: { likely: [], why: "Which?" } });
  const done = record.add("Done");
  sortedTo(record, done.id, to(BAKERY));
  record.leg(record.requests()[1]!.legs[0]!.askId, { state: "called-back", left: ["SHOP-1 is on main."] });
  at.now += 30 * DAY + 1;
  record.add("New");
  expect(record.messages().map(({ text }) => text)).toEqual(["Open", "New"]);
  expect(record.requests().map(({ message }) => message)).toEqual([asked.id]);
  for (let count = 0; count < 505; count += 1) record.sorted(record.add(`Thanks ${count}`).id, { requests: [], answers: [], toMe: ["Thanks"], reply: "Gladly.", costUsd: 0 });
  expect(record.messages()).toHaveLength(500);
  expect(record.messages().slice(0, 3).map(({ text }) => text)).toEqual(["Open", "New", "Thanks 7"]);
});

it.each(["{", '{"format":2,"messages":[],"requests":[]}', '{"format":1,"messages":[{"id":1}],"requests":[]}', '{"format":1,"messages":[],"requests":[{"id":"r","message":"m","words":"w","legs":[{}]}]}'])("puts a damaged file aside and says so: %s", (text) => {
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
