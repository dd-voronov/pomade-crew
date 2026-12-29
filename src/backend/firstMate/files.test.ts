// The Owner's files on their way through the First Mate: from its record to a group's engine, or to a run in a conversation.

import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

import { expect, it, onTestFinished, vi } from "vitest";

import type { EngineState } from "../../engine/api.ts";
import type { EngineFiles } from "../../engine/contract.ts";
import { FILE_BYTES } from "../../engine/sessionApi.ts";
import type { SentFile } from "../engine/sessionFiles.ts";
import { tempFolder } from "../tasks.fixture.ts";
import type { AnswerAsk } from "./answer.ts";
import { COPIES_FOLDER, copiesIn } from "./files.ts";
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
  const folder = join(workspace, "Apps/pomade-crew/first-mate/files");
  const requests = join(workspace, "Apps/pomade-crew/engine/.first-mate/.pomade/requests.json");
  const engine = new Map<string, Had>();
  const at = { isUp: true, sorted: undefined as Sorted | undefined, sorts: [] as SortAsk[], again: [] as AgainAsk[], asked: [] as AnswerAsk[] };
  const start = () => {
    const mate = workspaceMate({
      workspace,
      isOn: () => true,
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
    const send = (text: string, files: SentFile[] = [], conversation?: string): void => expect(mate.send(text, conversation, files)).toMatchObject({ status: "done" });
    const request = (index = 0) => kept.request(kept.lists().requests.at(-1 - index)?.id ?? "");
    const conversation = () => kept.conversation(kept.lists().conversations[0]?.id ?? "");
    return { mate, kept, send, request, conversation };
  };
  const had = (): Had[] => [...engine.values()];
  return { workspace, folder, requests, at, engine, had, start, copies: () => (existsSync(folder) ? readdirSync(folder) : []) };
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
  const { workspace, folder, requests, start, copies } = world();
  const folderOf = copiesIn(folder, join(workspace, "coming"));
  const planned = folderOf.plan(all, []);
  folderOf.write(planned.slice(0, 2));
  writeFileSync(join(folder, "mine.csv"), "bread,3");
  // The stop came as the third was being written: all three are listed.
  mkdirSync(join(requests, "../coming"), { recursive: true });
  writeFileSync(join(requests, "../coming/half"), "PK");
  writeFileSync(requests, JSON.stringify({ format: 1, messages: [], requests: [], conversations: [], copies: planned.map(({ copy }) => copy), numbers: { requests: 0, conversations: 0 }, costUsd: 0 }));
  expect(copies().sort()).toEqual(["mine.csv", "prices.csv", "shelf.png"]);
  const { mate } = start();
  expect(copies()).toEqual(["mine.csv"]);
  expect(existsSync(join(requests, "../coming"))).toBe(false);
  expect(readFileSync(requests, "utf8")).toContain('"copies":[]');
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
  mate.passedOf(SHOP.id).sendBack([...engine.keys()][0] ?? "", "Not ours.");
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

it("lie under the names the Owner knows them by, and never outside their folder, whatever those say", () => {
  const { folder, workspace, copies, start } = world();
  const { send, kept, mate } = start();
  const names = ["../../../../../evil.sh", "..\\..\\evil.txt", "..", "a\nb\u202e.md", "fake.png", "n".repeat(300), "x.tar.%2e%2e"];
  send("Use these?", names.map((name) => ({ name, bytes: Buffer.from("text") })));
  mate.stop();
  expect(kept.lists().sorting[0]?.files?.map(({ name }) => name)).toEqual(["evil.sh", "evil.txt", "file", "ab.md", "fake.png", "n".repeat(120), "x.tar.%2e%2e"]);
  expect(copies().sort()).toEqual(["ab.md", "evil.sh", "evil.txt", "fake.png.txt", "file", "n".repeat(120), "x.tar.%2e%2e"].sort());
  expect(readdirSync(join(folder, ".."))).toEqual(["files"]);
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
  expect(copies().sort()).toEqual(["old.zip", "prices 2.csv", "prices.csv", "shelf.png"]);
  for (const name of copies().filter((each) => each.endsWith(".csv"))) rmSync(join(folder, name));
  at.isUp = true;
  mate.look();
  await vi.waitFor(() => expect(had().map(({ text }) => text)).toEqual(["Fix the till"]));
  expect(request()).toMatchObject({ state: "needs-you", asks: { likely: [SHOP.id], why: "prices.csv is gone, so nothing went to Shop yet.", gone: ["prices.csv"] }, files: [{ name: "shelf.png" }, { name: "old.zip" }], way: [] });
  expect(await mate.pick(request()?.id ?? "", SHOP)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(had().at(-1)).toEqual({ group: SHOP.id, text: "Use these", images: asSent.images, attachedFiles: asSent.attachedFiles }));
  // Nothing else was in this one.
  expect(request(1)?.asks?.why).toContain("Nothing else was in this request.");
  expect(await mate.pick(request(1)?.id ?? "", SHOP)).toMatchObject({ status: "refused" });
  expect(await mate.switchTo(request(1)?.id ?? "", "conversation")).toMatchObject({ status: "refused" });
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
  const folder = join(workspace, COPIES_FOLDER);
  const at = { now: 10 * DAY };
  return { at, workspace, pomade, folder, open: (): Requests => requestsIn({ workspace, say: () => {}, now: () => at.now }), copies: () => readdirSync(folder).length };
}

it("have their copies taken away when the record is thinned out, and nothing else", () => {
  const { at, pomade, folder, open, copies } = recordWorld();
  const record = open();
  const old = record.add("Old", [PRICES, PICTURE]);
  writeFileSync(join(pomade, "../notes.txt"), "mine");
  record.sorted(old.id, { requests: [to(SHOP, "One"), to(QUIZ, "Two")], answers: [], costUsd: 0 });
  const [one, two] = record.requests();
  record.closes(record.add("Closed", [ZIP]).id);
  record.leg(one?.legs[0]?.askId ?? "", { state: "called-back" });
  writeFileSync(join(folder, "mine.csv"), "mine");
  expect(copies()).toBe(4);
  at.now += 31 * DAY;
  // The other request still names the first two.
  record.add("New");
  expect(record.requests().map(({ words }) => words)).toEqual(["Two"]);
  expect(copies()).toBe(3);
  record.leg(two?.legs[0]?.askId ?? "", { state: "called-back" });
  at.now += 31 * DAY;
  record.add("Newer");
  expect(readdirSync(folder)).toEqual(["mine.csv"]);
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

it("stay with a record that cannot be read, and are the Owner's to delete then", () => {
  const { pomade, folder, open, copies } = recordWorld();
  open().add("Use these", all);
  writeFileSync(join(pomade, "requests.json"), "{");
  const record = open();
  expect(record.problem()).toContain("could not be read");
  expect(copies()).toBe(3);
  record.closes(record.add("Use these", all).id);
  expect(readdirSync(folder).sort()).toEqual(["old 2.zip", "old.zip", "prices 2.csv", "prices.csv", "shelf 2.png", "shelf.png"]);
  record.deletes("old.zip");
  expect(copies()).toBe(5);
  // Nor is a path taken from a record, for a file or for its copy.
  const saved = (id: string, name: string) => JSON.stringify({ format: 1, messages: [{ id: "m", at: 1, text: "t", stage: "sorting", files: [{ id, name: "x", kind: "text", size: 1 }] }], requests: [], conversations: [], copies: [{ id, name, hash: "" }], numbers: { requests: 0, conversations: 0 }, costUsd: 0 });
  const id = "00000000-0000-4000-8000-000000000000";
  for (const text of [saved("../../x", "x"), saved(id, "../WORKSPACE.md"), saved(id, ".."), saved(id, "")]) {
    writeFileSync(join(pomade, "requests.json"), text);
    expect(open().messages()).toEqual([]);
  }
  writeFileSync(join(pomade, "requests.json"), saved(id, "x"));
  expect(open().messages()).toHaveLength(1);
});

/** Of one record, with a message that is called back, and so over, after 31 days. */
function overWorld(files: SentFile[]) {
  const { at, open, ...rest } = recordWorld();
  const record = open();
  record.closes(record.add("Use these", files).id);
  const ends = (): void => {
    at.now += 31 * DAY;
    record.add("New");
    expect(record.requests()).toEqual([]);
  };
  return { ...rest, record, ends };
}

it("are taken away only while they are what Crew wrote: not one that was changed, replaced, or is another's by its capitals", () => {
  const texts = ["changed.txt", "other.txt", "linked.txt", "capitals.txt", "own.txt"].map((name): SentFile => ({ name, bytes: Buffer.from(name) }));
  const { workspace, folder, ends } = overWorld(texts);
  const at = (name: string): string => join(folder, name);
  writeFileSync(at("changed.txt"), "The Owner wrote in it.");
  // File sync brings one of the same name from another Mac.
  writeFileSync(at("other.txt.new"), "Another Mac's.");
  renameSync(at("other.txt.new"), at("other.txt"));
  // The same bytes behind a link.
  writeFileSync(join(workspace, "linked.txt"), "linked.txt");
  unlinkSync(at("linked.txt"));
  symlinkSync(join(workspace, "linked.txt"), at("linked.txt"));
  renameSync(at("capitals.txt"), at("Capitals.txt"));
  ends();
  expect(readdirSync(folder).sort()).toEqual(["Capitals.txt", "changed.txt", "linked.txt", "other.txt"]);
  expect(readFileSync(join(workspace, "linked.txt"), "utf8")).toBe("linked.txt");
});

it("are neither written, read nor taken away through a link in place of their folder", () => {
  const { workspace, folder, record, ends } = overWorld([PRICES]);
  const [file] = record.requests()[0]?.files ?? [];
  if (!file) throw new Error("no file");
  expect(record.copies.read(file)?.toString()).toBe("bread,3");
  renameSync(folder, join(workspace, "elsewhere"));
  symlinkSync(join(workspace, "elsewhere"), folder);
  expect(record.copies.read(file)).toBeUndefined();
  expect(record.copies.pathOf(file)).toBeUndefined();
  for (const press of [() => record.add("More", [ZIP]), () => record.folder(), () => record.deletes("prices.csv")]) expect(press).toThrow("is a link");
  ends();
  expect(readdirSync(join(workspace, "elsewhere"))).toEqual(["prices.csv"]);
  expect(lstatSync(folder).isSymbolicLink()).toBe(true);
});

it("have a name nobody else has there, by its capitals too, and the ending of what they are", () => {
  const { folder, open } = recordWorld();
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "PRICES.csv"), "The Owner's.");
  const [first, second] = [open(), "Käse"];
  const text = (name: string): SentFile => ({ name, bytes: Buffer.from(name) });
  first.add("Use these", [text("prices.csv"), text("Prices.CSV"), text(`${second.normalize("NFD")}.txt`), text(`${second.normalize("NFC")}.txt`), text("Screen\u202fshot  1.txt"), text(".env"), text("CLAUDE.md"), text("ж".repeat(120)), text("a\ud83d.txt")]);
  first.add("And these", [{ name: "photo.png", bytes: Buffer.from("\xff\xd8\xff", "latin1") }, { name: "photo", bytes: PNG }, { name: "large.PNG", bytes: Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]) }, { name: "broken.gif", bytes: Buffer.from("\0") }]);
  expect(readFileSync(join(folder, "PRICES.csv"), "utf8")).toBe("The Owner's.");
  expect(readdirSync(folder).map((name) => name.normalize("NFC")).sort()).toEqual(["PRICES.csv", "prices 2.csv", "Prices 3.csv", "Käse.txt", "Käse 2.txt", "Screen shot 1.txt", "env", "CLAUDE 2.md", "ж".repeat(100), "a.txt", "photo.jpg", "photo.png", "large.png", "broken.gif.bin"].sort());
  // The name of one that is gone stays its own while a message names it.
  const [file] = first.messages()[0]?.files ?? [];
  unlinkSync(join(folder, "prices 2.csv"));
  first.add("Again", [text("prices.csv")]);
  expect(readdirSync(folder)).toContain("prices 4.csv");
  expect(file && first.copies.read(file)).toBeUndefined();
});

it("are not a picture any more once what is there is none", () => {
  const { folder, open } = recordWorld();
  const record = open();
  const [file] = record.add("Look", [PICTURE]).files ?? [];
  if (!file) throw new Error("no file");
  expect(record.copies.pathOf(file)).toBe(join(folder, "shelf.png"));
  writeFileSync(join(folder, "shelf.png"), "Not a picture");
  expect(record.copies.pathOf(file)).toBeUndefined();
  expect(record.copies.read(file)).toBeUndefined();
});

it("are listed with what else lies in their folder, the newest first and each with what still needs it, and deleted by the Owner's press", async () => {
  const { folder, start, at } = world();
  const { mate, kept, send } = start();
  expect(kept.files()).toEqual({ files: [] });
  send("Use these", [PRICES]);
  await vi.waitFor(() => expect(mate.openIn(SHOP.id)).toHaveLength(1));
  at.sorted = { requests: [], answers: [], talk: { words: "And this?", changes: [] } };
  send("And this?", [ZIP]);
  await vi.waitFor(() => expect(kept.lists().conversations).toHaveLength(1));
  at.sorted = { requests: [], answers: [], unsure: { words: "Hm", why: "?" } };
  send("Hm", [PICTURE]);
  await vi.waitFor(() => expect(kept.lists().sorting[0]?.stage).toBe("asks"));
  writeFileSync(join(folder, "mine.csv"), "mine");
  writeFileSync(join(folder, ".DS_Store"), "");
  mkdirSync(join(folder, "A folder"));
  for (const [index, name] of ["prices.csv", "old.zip", "shelf.png", "mine.csv"].entries()) utimesSync(join(folder, name), index + 1, index + 1);
  const path = (name: string): string => `Apps/pomade-crew/first-mate/files/${name}`;
  const [request, conversation] = [kept.lists().requests[0], kept.lists().conversations[0]];
  expect(kept.files()).toEqual({
    files: [
      { name: "mine.csv", path: path("mine.csv"), size: 4, at: 4000, of: [] },
      { name: "shelf.png", path: path("shelf.png"), size: 28, at: 3000, of: [], unsorted: true },
      { name: "old.zip", path: path("old.zip"), size: 4, at: 2000, of: [{ kind: "conversation", id: conversation?.id, number: 1, isOpen: true }] },
      { name: "prices.csv", path: path("prices.csv"), size: 7, at: 1000, of: [{ kind: "request", id: request?.id, number: 1, isOpen: true }] },
    ],
  });
  await mate.callBack(request?.id ?? "");
  expect(kept.files().files[3]?.of).toMatchObject([{ number: 1, isOpen: false }]);
  // By its exact name alone.
  for (const name of ["MINE.csv", "gone.csv", "mine.csv", "old.zip"]) expect(mate.deleteFile(name)).toEqual({ status: "done" });
  expect(kept.files().files.map(({ name }) => name)).toEqual(["shelf.png", "prices.csv"]);
  // A file put in its place is another one.
  writeFileSync(join(folder, "old.zip"), ZIP.bytes);
  expect(kept.files().files.find(({ name }) => name === "old.zip")?.of).toEqual([]);
  expect(kept.file(conversation?.files?.[0]?.id ?? "")).toEqual({ status: "missing" });
  expect(mate.deleteFile("A folder")).toEqual({ status: "done" });
  expect(existsSync(join(folder, "A folder"))).toBe(true);
});

it("that are gone are added again, and the request goes to its group with them; while one is missing it asks on", async () => {
  const { had, start, at } = world();
  at.isUp = false;
  const { mate, send, request } = start();
  send("Use these", all);
  send("", [PRICES]);
  await vi.waitFor(() => expect(request(1)?.waits).toContain("starting"));
  const id = request()?.id ?? "";
  const here = (group: string) => [SHOP, QUIZ].find((each) => each.id === group);
  expect(mate.addFiles(id, [ZIP], here)).toMatchObject({ status: "refused" });
  for (const name of ["old.zip", "prices.csv", "prices 2.csv"]) mate.deleteFile(name);
  at.isUp = true;
  mate.look();
  await vi.waitFor(() => expect(request()?.asks?.gone).toEqual(["prices.csv", "old.zip"]));
  expect(request()?.asks?.why).toBe("prices.csv, old.zip are gone, so nothing went to Shop yet.");
  expect(mate.addFiles(id, [], here)).toEqual({ status: "refused", reason: "Choose a file first." });
  expect(mate.addFiles(id, [{ name: "big.bin", bytes: Buffer.alloc(FILE_BYTES) }], here)).toMatchObject({ status: "refused", reason: expect.stringContaining("25 MB") as string });
  expect(mate.addFiles(id, [ZIP], here)).toEqual({ status: "done" });
  expect(request()).toMatchObject({ state: "needs-you", asks: { gone: ["prices.csv"] } });
  expect(had()).toEqual([]);
  expect(mate.addFiles(id, [{ name: "new prices.csv", bytes: PRICES.bytes }], here)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(had()).toEqual([{ group: SHOP.id, text: "Use these", images: asSent.images, files: [{ name: "new prices.csv", text: "bread,3" }], attachedFiles: asSent.attachedFiles }]));
  expect(request()).toMatchObject({ to: SHOP, way: [{ to: SHOP.id, by: "owner", is: "with" }], asked: [{ answer: { files: ["old.zip"] } }, { answer: { to: SHOP.name, files: ["new prices.csv"] } }] });
  // Its group is gone meanwhile.
  await vi.waitFor(() => expect(request(1)?.asks?.gone).toEqual(["prices.csv"]));
  expect(mate.addFiles(request(1)?.id ?? "", [PRICES], () => undefined)).toEqual({ status: "done" });
  expect(request(1)?.asks).toEqual({ likely: [], why: "The group Shop is gone." });
  expect(await mate.pick(request(1)?.id ?? "", QUIZ)).toEqual({ status: "done" });
  await vi.waitFor(() => expect(had().at(-1)).toEqual({ group: QUIZ.id, text: "", files: asSent.files }));
});

it("stay with a group that has them, whatever becomes of the copies", async () => {
  const { engine, had, start } = world();
  const { mate, send, request } = start();
  send("Use these", all);
  await vi.waitFor(() => expect(mate.openIn(SHOP.id)).toHaveLength(1));
  await vi.waitFor(() => expect(had()).toHaveLength(1));
  for (const { name } of mate.kept.files().files) mate.deleteFile(name);
  mate.look();
  expect(had()).toEqual([{ group: SHOP.id, text: "Use these", ...asSent }]);
  expect(request()?.asks).toBeUndefined();
  // Sent back, the next group needs them.
  mate.passedOf(SHOP.id).sendBack([...engine.keys()][0] ?? "", "Not ours.");
  await vi.waitFor(() => expect(request()?.asks).toMatchObject({ likely: [QUIZ.id], gone: ["shelf.png", "prices.csv", "old.zip"] }));
  expect(had()).toHaveLength(1);
});
