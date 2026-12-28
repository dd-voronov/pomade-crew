// The Owner's files on their way through the First Mate: from its record to a group's engine, or to a run in a conversation.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { expect, it, onTestFinished, vi } from "vitest";

import type { EngineState } from "../../engine/api.ts";
import type { EngineFiles } from "../../engine/contract.ts";
import { FILE_BYTES } from "../../engine/sessionApi.ts";
import type { SentFile } from "../engine/sessionFiles.ts";
import { tempFolder } from "../tasks.fixture.ts";
import type { AnswerAsk } from "./answer.ts";
import { copiesIn } from "./files.ts";
import { workspaceMate } from "./mate.ts";
import { type Requests, requestsIn } from "./record.ts";
import type { AgainAsk, SortAsk } from "./router.ts";
import type { GroupName, SortedMessage } from "./shapes.ts";

const [SHOP, QUIZ] = [{ id: "g-shop", name: "Shop" }, { id: "g-quiz", name: "QuizLab" }] as const;
const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(20)]);
const PICTURE: SentFile = { name: "shelf.png", bytes: PNG };
const PRICES: SentFile = { name: "prices.csv", bytes: Buffer.from("bread,3") };
const ZIP: SentFile = { name: "old.zip", bytes: Buffer.from("PK\0\x01") };
const DAY = 24 * 60 * 60_000;
type Had = { group: string; text: string } & EngineFiles;
type Sorted = Omit<SortedMessage, "costUsd">;
const to = (group: GroupName, words: string): Sorted["requests"][number] => ({ words, goes: { to: group, by: "first-mate" } });

/** The First Mate over two groups' engines. `start` is a new process on the same files. A message with a "?" is talk. */
function world() {
  const workspace = tempFolder();
  const folder = join(workspace, "Apps/pomade-crew/engine/.first-mate/.pomade/files");
  const engine = new Map<string, Had>();
  const at = { isUp: true, sorted: undefined as Sorted | undefined, sorts: [] as SortAsk[], again: [] as AgainAsk[], asked: [] as AnswerAsk[] };
  const start = () => {
    const mate = workspaceMate({
      workspace,
      isOn: true,
      router: {
        sort(ask) {
          at.sorts.push(ask);
          const { message } = ask;
          return Promise.resolve({ ok: true, sorted: { costUsd: 0, ...(at.sorted ?? (message.includes("?") ? { requests: [], answers: [], talk: { words: message, changes: [] } } : { requests: [to(SHOP, message)], answers: [] })) } });
        },
        again(ask) {
          at.again.push(ask);
          return Promise.resolve({ ok: true, to: QUIZ, likely: [QUIZ.id], why: "Theirs.", costUsd: 0 });
        },
      },
      answerer: {
        answer(ask) {
          at.asked.push(ask);
          return Promise.resolve({ ok: true, answer: { reply: "I see.", changed: [], costUsd: 0, ...(ask.words === undefined ? { draft: { text: "Use these.", group: SHOP.id } } : {}) } });
        },
      },
      groups: () => Promise.resolve({ groups: [], ungrouped: [] }),
      knows: () => Promise.resolve({ groups: [], ungrouped: [] }),
      waiting: () => new Set(),
      states: () => [SHOP, QUIZ].map(({ id: groupId, name }) => ({ groupId, name, status: at.isUp ? "running" : "starting", waiting: [] }) as unknown as EngineState),
      engineOf: (group) =>
        at.isUp
          ? { engine: { ask: () => Promise.resolve(null), sessions: { mate: { present: () => "s", take: ({ id, ...message }) => Promise.resolve(void engine.set(id, { group, ...message })), request: (id) => (engine.has(id) ? { state: "waiting", cards: [], tasks: [] } : undefined), callBack: (id) => Promise.resolve((engine.delete(id), "cancelled" as const)), calledBack: () => [], stopWork: () => Promise.resolve() } } } }
          : undefined,
      changed: () => {},
      say: () => {},
    });
    onTestFinished(mate.stop);
    const { kept } = mate;
    if (!kept) throw new Error("it is on");
    const send = (text: string, files: SentFile[] = [], conversation?: string): void => expect(mate.send(text, conversation, files)).toMatchObject({ status: "done" });
    const request = (index = 0) => kept.request(kept.lists().requests.at(-1 - index)?.id ?? "");
    const conversation = () => kept.conversation(kept.lists().conversations[0]?.id ?? "");
    return { mate, kept, send, request, conversation };
  };
  const had = (): Had[] => [...engine.values()];
  return { workspace, folder, at, engine, had, start, copies: () => (existsSync(folder) ? readdirSync(folder) : []) };
}
const asSent = { images: [{ mimeType: "image/png", data: PNG.toString("base64"), name: "shelf.png" }], files: [{ name: "prices.csv", text: "bread,3" }], attachedFiles: [{ name: "old.zip", data: ZIP.bytes.toString("base64") }] };
const all = [PICTURE, PRICES, ZIP];

it("reach the group's leader in the forms of its own messages, and are named on the request's line and shown", async () => {
  const { had, start, at, workspace } = world();
  const { kept, send, request } = start();
  send("Use these", all);
  await vi.waitFor(() => expect(had()).toEqual([{ group: SHOP.id, text: "Use these", ...asSent }]));
  const line = kept.lists().requests[0];
  expect(line?.files).toEqual([
    { id: expect.any(String) as string, name: "shelf.png", kind: "picture", type: "image/png", size: 28 },
    { id: expect.any(String) as string, name: "prices.csv", kind: "text", size: 7 },
    { id: expect.any(String) as string, name: "old.zip", kind: "file", size: 4 },
  ]);
  expect(request()?.files).toEqual(line?.files);
  expect(kept.find("prices").requests).toHaveLength(1);
  const [picture, prices] = line?.files ?? [];
  expect(kept.file(picture?.id ?? "")).toMatchObject({ status: "ok", file: picture, picture: { type: "image/png", data: PNG.toString("base64") } });
  const shown = kept.file(prices?.id ?? "");
  expect(shown).not.toHaveProperty("picture");
  expect(shown.status === "ok" && readFileSync(join(workspace, shown.path), "utf8")).toBe("bread,3");
  expect(kept.file("../requests.json")).toEqual({ status: "missing" });
  // Whoever sorts is given no way to a file.
  expect(at.sorts[0]?.files).toEqual(line?.files);
  expect(JSON.stringify(at.sorts)).not.toContain("Apps/pomade-crew");
});

it("are kept once the message is, over a stop before its group has it", async () => {
  const { had, start, at, copies } = world();
  at.isUp = false;
  const first = start();
  first.send("Use these", all);
  expect(copies()).toHaveLength(3);
  await vi.waitFor(() => expect(first.request()?.waits).toContain("starting"));
  first.mate.stop();
  at.isUp = true;
  start().mate.look();
  await vi.waitFor(() => expect(had()).toEqual([{ group: SHOP.id, text: "Use these", ...asSent }]));
});

it("leave no copy when a stop or a failed write came before their message, and nothing else in the folder is touched", () => {
  const { workspace, folder, start, copies } = world();
  copiesIn(folder).keep([PRICES]);
  writeFileSync(join(folder, "mine.csv"), "bread,3");
  const { mate } = start();
  expect(copies()).toEqual(["mine.csv"]);
  // In the way of the record's own write.
  mkdirSync(join(workspace, "Apps/pomade-crew/engine/.first-mate/.pomade/requests.json.tmp/x"), { recursive: true });
  expect(mate.send("Use these", undefined, all)).toMatchObject({ status: "refused", reason: expect.stringContaining("not kept") as string });
  expect(copies()).toEqual(["mine.csv"]);
});

it("go with each request of one message, and a copy goes with the last that names it", async () => {
  const { had, start, at } = world();
  at.sorted = { requests: [to(SHOP, "Sell it."), to(QUIZ, "Ask about it.")], answers: [] };
  const { send, kept } = start();
  send("Sell it. Ask about it.", all);
  await vi.waitFor(() => expect(had()).toEqual([{ group: SHOP.id, text: "Sell it.", ...asSent }, { group: QUIZ.id, text: "Ask about it.", ...asSent }]));
  const [one, two] = kept.lists().requests;
  expect(one?.files).toEqual(two?.files);
});

it("go along when the request is sent back, sent elsewhere, called back and talked over", async () => {
  const { engine, had, start, at, copies } = world();
  const { mate, send, request, conversation } = start();
  send("Use these", all);
  await vi.waitFor(() => expect(mate.openIn(SHOP.id)).toHaveLength(1));
  await vi.waitFor(() => expect(had()).toHaveLength(1));
  mate.passedOf(SHOP.id)?.sendBack([...engine.keys()][0] ?? "", "Not ours.");
  await vi.waitFor(() => expect(had().at(-1)).toEqual({ group: QUIZ.id, text: "Use these", ...asSent }));
  expect(at.again[0]?.files.map(({ name }) => name)).toEqual(["shelf.png", "prices.csv", "old.zip"]);
  await vi.waitFor(() => expect(mate.openIn(QUIZ.id)).toHaveLength(1));
  expect(await mate.pick(request()?.id ?? "", SHOP)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(had().at(-1)).toEqual({ group: SHOP.id, text: "Use these", ...asSent }));
  expect(await mate.switchTo(request()?.id ?? "", "conversation")).toMatchObject({ status: "done" });
  expect(request()).toMatchObject({ state: "called-back", files: [{}, {}, {}] });
  expect(conversation()?.messages[0]?.files).toEqual(request()?.files);
  expect(copies()).toHaveLength(3);
});

it("are refused when one message does not take them, whole or as a draft, and without a word they are fine", async () => {
  const { start, copies, at } = world();
  const { mate, send, conversation } = start();
  const big = { name: "big.bin", bytes: Buffer.alloc(FILE_BYTES) };
  const tooLarge = { status: "refused", reason: "One message takes 25 MB of files. Leave some out." };
  expect(mate.send("Use these", undefined, [big, PRICES])).toEqual(tooLarge);
  expect(copies()).toEqual([]);
  expect(mate.send(" ", undefined, [])).toEqual({ status: "refused", reason: "Write something first." });
  at.sorted = { requests: [], answers: [], talk: { words: "Hm?", changes: [] } };
  send("Hm?", [big]);
  await vi.waitFor(() => expect(conversation()?.messages[0]?.reply).toBe("I see."));
  const id = conversation()?.id ?? "";
  send("", [PRICES], id);
  mate.draft(id);
  await vi.waitFor(() => expect(conversation()?.draft?.files).toHaveLength(2));
  const draft = conversation()?.draft?.id ?? "";
  expect(mate.sendDraft(id, draft, "Use it", SHOP)).toEqual(tooLarge);
  expect(conversation()?.draft?.id).toBe(draft);
});

it("lie under an id of Crew's, whatever their names say", () => {
  const { folder, workspace, copies, start } = world();
  const { send, kept, mate } = start();
  const names = ["../../../../../evil.sh", "..\\..\\evil.txt", "..", "a\nb\u202e.md", "fake.png", "n".repeat(300), "x.tar.%2e%2e"];
  send("Use these?", names.map((name) => ({ name, bytes: Buffer.from("text") })));
  mate.stop();
  expect(kept.lists().sorting[0]?.files?.map(({ name }) => name)).toEqual(["evil.sh", "evil.txt", "file", "ab.md", "fake.png", "n".repeat(120), "x.tar.%2e%2e"]);
  expect(copies()).toHaveLength(names.length);
  for (const name of copies()) expect(name).toMatch(/^[0-9a-f-]{36}(\.(sh|txt|md))?$/);
  expect(readdirSync(workspace)).toEqual(["Apps"]);
  expect(existsSync(join(folder, "../evil.sh"))).toBe(false);
});

it("whose copy is gone keep the request from its group until the Owner says so, and hold up no other", async () => {
  const { folder, had, start, at, copies } = world();
  at.isUp = false;
  const { mate, send, request } = start();
  send("Use these", all);
  send("", [PRICES]);
  send("Fix the till");
  await vi.waitFor(() => expect(request(2)?.waits).toContain("starting"));
  for (const name of copies().filter((each) => each.endsWith(".csv"))) rmSync(join(folder, name));
  at.isUp = true;
  mate.look();
  await vi.waitFor(() => expect(had().map(({ text }) => text)).toEqual(["Fix the till"]));
  expect(request()).toMatchObject({ state: "needs-you", asks: { likely: [SHOP.id], why: "Crew’s copy of prices.csv is gone, so nothing went to Shop. Pick a group to send the rest, or write anew with the files." }, files: [{ name: "shelf.png" }, { name: "old.zip" }] });
  expect(await mate.pick(request()?.id ?? "", SHOP)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(had().at(-1)).toEqual({ group: SHOP.id, text: "Use these", images: asSent.images, attachedFiles: asSent.attachedFiles }));
  // Nothing else was in this one.
  expect(request(1)?.asks?.why).toContain("send the files again");
  expect(await mate.pick(request(1)?.id ?? "", SHOP)).toMatchObject({ status: "refused" });
  expect(await mate.callBack(request(1)?.id ?? "")).toMatchObject({ status: "called-back" });
});

it("are open to the run that replies in their conversation, and go with a draft but for those the Owner leaves out", async () => {
  const { folder, had, start, at } = world();
  const { mate, kept, send, conversation } = start();
  send("Are these good?", [PICTURE, PRICES]);
  await vi.waitFor(() => expect(conversation()?.messages[0]?.reply).toBe("I see."));
  const id = conversation()?.id ?? "";
  expect(at.asked[0]?.files).toMatchObject([{ name: "shelf.png", kind: "picture", isNew: true }, { name: "prices.csv", kind: "text", isNew: true }]);
  expect(at.asked[0]?.files.map(({ path = "" }) => readFileSync(path).length)).toEqual([28, 7]);
  const csv = basename(at.asked[0]?.files[1]?.path ?? "");
  rmSync(join(folder, csv));
  send("", [ZIP], id);
  await vi.waitFor(() => expect(at.asked).toHaveLength(2));
  expect(at.asked[1]).toMatchObject({ words: "", files: [{ isNew: false }, { name: "prices.csv", path: undefined, isNew: false }, { name: "old.zip", isNew: true }] });
  // Another conversation is told of none of them.
  await vi.waitFor(() => expect(conversation()?.messages[1]?.reply).toBe("I see."));
  send("And this?");
  await vi.waitFor(() => expect(at.asked).toHaveLength(3));
  expect(at.asked[2]?.files).toEqual([]);
  mate.draft(id);
  await vi.waitFor(() => expect(kept.conversation(id)?.draft?.files).toHaveLength(3));
  const { draft, files } = kept.conversation(id) ?? {};
  expect(draft?.files).toEqual(files);
  const [picture, , zip] = files ?? [];
  expect(mate.sendDraft(id, draft?.id ?? "", "Use these.", SHOP, ["gone"])).toMatchObject({ status: "refused" });
  const chosen = [picture?.id ?? "", zip?.id ?? ""];
  const sent = mate.sendDraft(id, draft?.id ?? "", "Use these.", SHOP, chosen);
  expect(sent).toMatchObject({ status: "done" });
  // Sent twice, it is one request.
  expect(mate.sendDraft(id, draft?.id ?? "", "Use these.", SHOP, chosen)).toEqual(sent);
  await vi.waitFor(() => expect(had()).toEqual([{ group: SHOP.id, text: "Use these.", images: asSent.images, attachedFiles: asSent.attachedFiles }]));
});

function recordWorld() {
  const workspace = tempFolder();
  const pomade = join(workspace, "Apps/pomade-crew/engine/.first-mate/.pomade");
  const at = { now: 10 * DAY };
  return { at, pomade, open: (): Requests => requestsIn({ workspace, say: () => {}, now: () => at.now }), copies: () => readdirSync(join(pomade, "files")).length };
}

it("have their copies taken away when the record is thinned out, and nothing else", () => {
  const { at, pomade, open, copies } = recordWorld();
  const record = open();
  const old = record.add("Old", [PRICES, PICTURE]);
  writeFileSync(join(pomade, "../notes.txt"), "mine");
  record.sorted(old.id, { requests: [to(SHOP, "One"), to(QUIZ, "Two")], answers: [], costUsd: 0 });
  const [one, two] = record.requests();
  record.closes(record.add("Closed", [ZIP]).id);
  record.leg(one?.legs[0]?.askId ?? "", { state: "called-back" });
  writeFileSync(join(pomade, "files/mine.csv"), "mine");
  expect(copies()).toBe(4);
  at.now += 31 * DAY;
  // The other request still names the first two.
  record.add("New");
  expect(record.requests().map(({ words }) => words)).toEqual(["Two"]);
  expect(copies()).toBe(3);
  record.leg(two?.legs[0]?.askId ?? "", { state: "called-back" });
  at.now += 31 * DAY;
  record.add("Newer");
  expect(readdirSync(join(pomade, "files"))).toEqual(["mine.csv"]);
  expect(readFileSync(join(pomade, "../notes.txt"), "utf8")).toBe("mine");
});

it("of an answer go with the request it is about, or right behind it when one message does not take all", () => {
  const record = recordWorld().open();
  const asked = (files: SentFile[]): string => {
    record.sorted(record.add("Use it", files).id, { requests: [{ words: "Use it", goes: { asks: { likely: [], why: "Which?" } } }], answers: [], costUsd: 0 });
    return record.requests().at(-1)?.id ?? "";
  };
  const answer = (request: string): void => record.sorted(record.add("The shop's", [ZIP]).id, { requests: [], answers: [{ request, to: SHOP, added: "The shop's" }], costUsd: 0 });
  answer(asked([PRICES]));
  expect(record.requests().map(({ files = [] }) => files.map(({ name }) => name))).toEqual([["prices.csv", "old.zip"]]);
  answer(asked([{ name: "big.bin", bytes: Buffer.alloc(FILE_BYTES) }]));
  expect(record.requests().slice(1).map(({ words, files = [], legs }) => [words, files.map(({ name }) => name), legs[0]?.group])).toEqual([["Use it", ["big.bin"], SHOP.id], ["The shop's", ["old.zip"], SHOP.id]]);
});

it("are put aside with a record that cannot be read", () => {
  const { pomade, open } = recordWorld();
  open().add("Use these", all);
  writeFileSync(join(pomade, "requests.json"), "{");
  const record = open();
  expect(record.problem()).toContain("could not be read");
  const [aside = ""] = readdirSync(pomade).filter((name) => name.startsWith("files.damaged-"));
  expect(readdirSync(join(pomade, aside))).toHaveLength(3);
  expect(existsSync(join(pomade, "files"))).toBe(false);
  // Nor is a path taken from a record.
  writeFileSync(join(pomade, "requests.json"), JSON.stringify({ format: 1, messages: [{ id: "m", at: 1, text: "t", stage: "sorting", files: [{ id: "../../x", name: "x", kind: "text", size: 1 }] }], requests: [], conversations: [], numbers: { requests: 0, conversations: 0 }, costUsd: 0 }));
  expect(open().messages()).toEqual([]);
});
