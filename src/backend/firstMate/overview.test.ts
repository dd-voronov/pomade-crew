import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { ProjectListResult } from "pomade-kit/protocol";
import { expect, it, onTestFinished, vi } from "vitest";

import { APP_ID } from "../../app.ts";
import type { EngineCrewFacts } from "../../engine/contract.ts";
import type { EngineState } from "../../engine/api.ts";
import type { AboutAnswer, CrewUpdate, FirstMateAnswer, MateDocumentAnswer, MateSettings, RequestLine } from "../../firstMate/api.ts";
import { testPomade } from "../cards.fixture.ts";
import { AT, FEE, fakeEngine, type FakeEngine, MERGE, PLAN, SHIPPING } from "../engine/engineCards.fixture.ts";
import { groupCards } from "../engine/groupCards.ts";
import { type SentFile, sessionFiles } from "../engine/sessionFiles.ts";
import { groupDocuments } from "../groupDocuments.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { mateDocuments } from "./documents.ts";
import { aboutsOf } from "./knows.ts";
import type { Lists } from "./lines.ts";
import { lookedIn } from "./looked.ts";
import { firstMateMethods } from "./methods.ts";
import { overviewOf } from "./overview.ts";
import { mateChoices } from "./settings.ts";

const HOUR = 60 * 60_000;
const fact = (id: string, more: Partial<EngineCrewFacts> = {}): [string, EngineCrewFacts] => [id, { id, key: id.toUpperCase(), title: `Title of ${id}`, status: "active", createdAt: AT, startedAt: AT, cost: { ownUsd: 0, totalUsd: 0, limitUsd: null }, ...more }];
const row = (id: string, more: Partial<typeof SHIPPING> = {}): typeof SHIPPING => ({ ...SHIPPING, id, key: id.toUpperCase(), title: `Title of ${id}`, ...more });

async function world(engines: FakeEngine[], { failed = [] as string[], lists }: { failed?: string[]; lists?: Lists } = {}) {
  const [workspace, state] = [tempFolder(), tempFolder()];
  const { host } = await testPomade();
  const published = vi.spyOn(host.events, "publish").mockResolvedValue(undefined as never);
  const at = { now: AT, hindrance: undefined as string | undefined, isOn: lists !== undefined, update: undefined as CrewUpdate | undefined };
  const turned = vi.fn();
  const names = [...engines.map(({ running }) => running.group), ...failed.map((id) => ({ id, name: id }))];
  const tree: ProjectListResult = {
    workspace: { id: "workspace", name: "Workspace", root: "" } as ProjectListResult["workspace"],
    groups: names.map(({ id, name }) => ({ id, name, parentId: null, path: [name], icon: { kind: "emoji", text: "🥐" } })),
    projects: [{ kind: "project", id: "p-shop", name: "Shop", root: "Projects/shop", groupId: "g-shop", groupPath: ["Shop"] }] as unknown as ProjectListResult["projects"],
  };
  const running = () => engines.map((engine) => engine.running);
  const states = (): EngineState[] => names.map(({ id: groupId, name }) => (failed.includes(groupId) ? { groupId, name, status: "failed", reason: "No room." } : ({ groupId, name, status: "running", waiting: [] } as unknown as EngineState)));
  const cards = groupCards({ running, changed: () => {}, say: () => {} });
  await cards.all();
  const abouts = aboutsOf({ workspace, documents: groupDocuments(workspace), say: () => {} });
  const looked = lookedIn(state, () => {}, () => at.now);
  const kept = new Map<string, unknown>();
  const choices = mateChoices({ workspace, state: () => ({ get: (key) => Promise.resolve((kept.get(key) ?? null) as never), set: (key, value) => Promise.resolve(void kept.set(key, value)) }), turned, say: () => {} });
  const list = () => Promise.resolve(tree);
  const read = overviewOf({ list, states, running, cards: cards.rows, hindrance: () => at.hindrance, abouts, looked, isOn: () => at.isOn, update: () => at.update, kept: { lists: () => lists ?? { sorting: [], requests: [], conversations: [] }, problem: () => undefined }, say: () => {}, now: () => at.now });
  const mate = { isOn: vi.fn(() => true), send: vi.fn((text: string, _conversation?: string, _files?: readonly SentFile[]) => (text.trim() === "" ? { status: "refused" as const, reason: "Write something first." } : { status: "done" as const, message: "m-1" })), pick: vi.fn(() => Promise.resolve({ status: "done" as const })), addFiles: vi.fn((_request: string, _files: readonly SentFile[], _now: (id: string) => { id: string; name: string } | undefined) => ({ status: "done" as const })), deleteFile: vi.fn(() => ({ status: "done" as const })), callBack: vi.fn(() => Promise.resolve({ status: "called-back" as const, left: [] })), switchTo: vi.fn(() => Promise.resolve({ status: "done" as const, id: "c-1" })), draft: vi.fn(() => ({ status: "done" as const })), dropDraft: vi.fn(() => ({ status: "done" as const })), sendDraft: vi.fn(() => ({ status: "done" as const, request: "r-1" })), kept: { lists: vi.fn(), request: () => undefined, conversation: () => undefined, find: () => ({ requests: [], conversations: [] }), problem: () => undefined, file: () => ({ status: "missing" as const }), files: () => ({ files: [] }) } };
  const methods = firstMateMethods({ host: () => host, list, read, mate, files: sessionFiles(), abouts, documents: mateDocuments(workspace), choices, looked, updates: { close: () => void (at.update = undefined) }, say: () => {}, settlesMs: 5 });
  onTestFinished(methods.stop);
  const ask = async <T = FirstMateAnswer>(method: string, params: object = {}, from = APP_ID): Promise<T> => (await methods.handlers[method]?.(params as never, { from } as never)) as T;
  return { at, mate, ask, read: () => ask("firstMate.read"), methods, published, state, cards, workspace, choices, turned };
}

it("shows each group with its cards, the oldest first, and counts the groups that need the Owner", async () => {
  const shop = fakeEngine();
  shop.open = [MERGE, { ...FEE, createdAt: AT - HOUR }, { ...PLAN, createdAt: AT + HOUR }] as typeof shop.open;
  const { read, at } = await world([shop, fakeEngine("g-quiz", "QuizLab")], { failed: ["g-money"] });
  at.isOn = true;
  const answer = await read();
  expect(answer).toMatchObject({ on: true, number: 1, sorting: [], requests: [], conversations: [], lookedAt: AT });
  expect(answer.groups.map(({ id, engine, reason, leader }) => [id, engine, reason, leader])).toEqual([["g-shop", "running", undefined, true], ["g-quiz", "running", undefined, true], ["g-money", "failed", "No room.", false]]);
  expect(answer.groups[0]).toMatchObject({ name: "Shop", icon: { kind: "emoji" }, about: null, projects: [{ id: "p-shop", name: "Shop", icon: null, about: null }], working: [], finished: [] });
  expect(answer.groups[0]?.cards).toEqual([
    { id: FEE.id, kind: "decision", title: "Which shipping fee?", projectId: "p-shop", when: AT - HOUR },
    { id: MERGE.id, kind: "merge", title: "Shipping is counted once an order", projectId: "p-shop", when: AT },
    { id: PLAN.id, kind: "note", title: "The week’s plan", projectId: null, when: AT + HOUR },
  ]);
  // A sign-out is one hindrance, and no group needs the Owner for it.
  at.hindrance = "signed out";
  expect(await read()).toMatchObject({ hindrance: "signed out", number: 1 });
  // Switched off, nothing is counted on its line, and the groups are told as before.
  at.isOn = false;
  expect(await read()).toMatchObject({ on: false, number: 0, groups: [{ cards: [{}, {}, {}] }, {}, {}] });
});

// T-072: the one thing its line counts while it is off.
it("counts an update of Crew on its line, on and off, until the Owner closes its card", async () => {
  const shop = fakeEngine();
  shop.open = [MERGE] as typeof shop.open;
  const { read, at, ask } = await world([shop]);
  at.update = { from: "0.3.0", to: "0.3.1", releases: [{ version: "0.3.1", changes: [{ title: "One card", text: "From the First Mate." }] }] };
  expect(await read()).toMatchObject({ on: false, number: 1, update: { from: "0.3.0", to: "0.3.1" } });
  at.isOn = true;
  expect(await read()).toMatchObject({ on: true, number: 2 });
  expect(await ask("firstMate.closeUpdate")).toEqual({ status: "done" });
  expect(await read()).toMatchObject({ number: 1 });
  at.isOn = false;
  const closed = await read();
  expect(closed.number).toBe(0);
  expect(closed).not.toHaveProperty("update");
});

it("counts each question to the Owner once, and not a card of a request again beside its group", async () => {
  const asks: RequestLine = { id: "r", number: 3, words: "w", at: 1, state: "needs-you", asks: { likely: [], why: "Which?" } };
  const { read } = await world([fakeEngine()], { lists: { sorting: [{ id: "m", at: 1, text: "w", stage: "asks" }, { id: "n", at: 1, text: "w", stage: "sorting" }], requests: [asks, { id: "r3", number: 2, words: "w", at: 1, state: "needs-you" }], conversations: [] } });
  expect(await read()).toMatchObject({ on: true, number: 2, requests: [{ id: "r" }, { id: "r3" }] });
});

it("lists what goes on: a lead for its whole crew, nothing that only helps, nobody who waits for the Owner or a leader", async () => {
  const shop = fakeEngine();
  shop.board = [
    row("late", { startedAt: AT }),
    row("lead", { activity: "idle" }),
    row("member"),
    row("review"),
    row("checks", { activity: "idle", waits: [{ kind: "checks", label: "Checks" }] }),
    row("asks", { activity: "idle", waitingCardId: "card" }),
    row("reported", { activity: "idle" }),
    row("paused"),
    row("queued", { status: "open", activity: null }),
  ];
  shop.waiting = [{ lane: "paused", crashed: false, held: "paused" }];
  shop.crew = new Map([
    fact("late", { startedAt: AT + 9, plan: { done: 1, of: 3, now: "Two fees" } }),
    fact("lead", { startedAt: AT + 1, crew: ["member"], plan: { done: 0, of: 2, now: "First half" } }),
    fact("member", { lead: "lead" }),
    fact("review", { helps: { task: "late", as: "review" } }),
    fact("checks", { startedAt: AT + 2 }),
    fact("asks"),
    fact("reported"),
    fact("paused"),
    fact("queued", { status: "open", startedAt: null }),
  ]);
  shop.tasks = { late: { key: "LATE", title: "", project: "r-shop", closed: false, works: true } };
  const [group] = (await (await world([shop])).read()).groups;
  expect(group?.working).toEqual([
    { task: "lead", key: "LEAD", title: "Title of lead", projectId: "", now: "First half", lead: true },
    { task: "checks", key: "CHECKS", title: "Title of checks", projectId: "", now: "waits for its checks" },
    { task: "late", key: "LATE", title: "Title of late", projectId: "p-shop", now: "Two fees" },
  ]);
});

it("has what finished since the last look, or since the first start, also after a restart", async () => {
  const shop = fakeEngine();
  const done = (id: string, closedAt: number, more: Partial<typeof SHIPPING> = {}) => row(id, { status: "done", activity: null, closedAt, ...more });
  shop.board = [done("before", AT - 1), done("first", AT + 1), done("second", AT + 2), done("dropped", AT + 3, { status: "dropped" }), done("member", AT + 3), done("notice", AT + 3, { kind: "operation" })];
  shop.crew = new Map([fact("member", { lead: "x", status: "done" })]);
  const { at, ask, read, published, state } = await world([shop]);
  const finished = async (): Promise<string[]> => (await read()).groups[0]!.finished.map(({ task }) => task);
  expect(await finished()).toEqual(["second", "first"]);
  at.now = AT + 1;
  expect(await ask("firstMate.looked", { groupId: "g-shop" })).toBeNull();
  await vi.waitFor(() => expect(published).toHaveBeenCalledWith("firstMate.changed", {}));
  expect(await finished()).toEqual(["second"]);
  expect(lookedIn(state, () => {}).at("g-shop")).toBe(AT + 1);
  expect(lookedIn(state, () => {}).at("g-other")).toBe(AT);
  // Without a group it is the First Mate's own screen.
  at.now = AT + 7;
  await ask("firstMate.looked");
  expect((await read()).lookedAt).toBe(AT + 7);
  expect(await finished()).toEqual(["second"]);
});

it("reads ten groups in one pass: one request for each, and none for a task", async () => {
  const engines = Array.from({ length: 10 }, (_, at) => Object.assign(fakeEngine(`g-${at}`, `Group ${at}`), { board: Array.from({ length: 30 }, (__, task) => row(`t-${task}`)) }));
  const { read } = await world(engines);
  for (const engine of engines) engine.asked = [];
  expect((await read()).groups).toHaveLength(10);
  for (const { asked } of engines) expect(asked).toEqual([["inf:tasks:board"]]);
});

it("goes on when one group cannot be read", async () => {
  const shop = fakeEngine();
  shop.open = [FEE];
  shop.answers["inf:tasks:board"] = () => {
    throw new Error("busy");
  };
  expect(await (await world([shop, fakeEngine("g-quiz", "QuizLab")])).read()).toMatchObject({ groups: [{ id: "g-shop", working: [], cards: [{}] }, { id: "g-quiz" }] });
});

it("writes the Owner's sentence about a group or a project, and answers no other app", async () => {
  const { ask, read, published } = await world([fakeEngine()]);
  expect(await ask<AboutAnswer>("firstMate.about", { groupId: "g-shop" })).toEqual({ status: "ok", about: null });
  expect(await ask<AboutAnswer>("firstMate.setAbout", { groupId: "g-shop", text: " Bread\n and cakes. " })).toEqual({ status: "ok", about: { text: "Bread and cakes.", from: "own" } });
  await vi.waitFor(() => expect(published).toHaveBeenCalledWith("firstMate.changed", {}));
  expect(await ask<AboutAnswer>("firstMate.setAbout", { projectId: "p-shop", text: "The counter." })).toMatchObject({ status: "ok" });
  expect((await read()).groups[0]).toMatchObject({ about: { text: "Bread and cakes." }, projects: [{ about: "The counter." }] });
  expect(await ask<AboutAnswer>("firstMate.setAbout", { groupId: "g-shop", text: "a".repeat(301) })).toMatchObject({ status: "refused" });
  expect(await ask<AboutAnswer>("firstMate.about", { groupId: "g-gone" })).toEqual({ status: "missing" });
  await expect(ask("firstMate.about", {})).rejects.toMatchObject({ code: "invalid-params" });
  await expect(ask("firstMate.read", {}, "pomade-runner")).rejects.toMatchObject({ code: "capability-denied" });
});

it("tells a burst of changes once", async () => {
  const { methods, published } = await world([fakeEngine()]);
  for (let count = 0; count < 20; count += 1) methods.changed();
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(published).toHaveBeenCalledTimes(1);
});

it("takes a message as it was written, and the group the Owner names, from Crew alone", async () => {
  const { ask, mate } = await world([fakeEngine()]);
  expect(await ask("firstMate.send", { text: " One\n\n  two " })).toEqual({ status: "done", message: "m-1" });
  expect(mate.send).toHaveBeenCalledWith(" One\n\n  two ", undefined, []);
  await ask("firstMate.send", { text: "Two", conversation: "c" });
  expect(mate.send).toHaveBeenLastCalledWith("Two", "c", []);
  expect(await ask("firstMate.send", { text: " " })).toEqual({ status: "refused", reason: "Write something first." });
  await expect(ask("firstMate.send", {})).rejects.toThrow("Give a text.");
  expect(await ask("firstMate.pick", { request: "r", groupId: "g-shop" })).toEqual({ status: "done" });
  expect(mate.pick).toHaveBeenLastCalledWith("r", { id: "g-shop", name: "Shop" }, false);
  await ask("firstMate.pick", { request: "r", groupId: "g-shop", stopWork: true });
  expect(mate.pick).toHaveBeenLastCalledWith("r", { id: "g-shop", name: "Shop" }, true);
  expect(await ask("firstMate.callBack", { request: "r" })).toEqual({ status: "called-back", left: [] });
  expect(mate.callBack).toHaveBeenLastCalledWith("r", false);
  await ask("firstMate.callBack", { request: "r", stopWork: true });
  expect(mate.callBack).toHaveBeenLastCalledWith("r", true);
  await expect(ask("firstMate.callBack", { request: "r", stopWork: "yes" })).rejects.toThrow("stopWork is not true or false");
  expect(await ask("firstMate.pick", { request: "r", groupId: "g-gone" })).toEqual({ status: "missing" });
  await expect(ask("firstMate.send", { text: "One" }, "pomade-notes")).rejects.toThrow();
  expect(mate.send).toHaveBeenCalledTimes(3);
});

it("passes on what the Owner does with conversations and drafts, and says when there is no such thing", async () => {
  const { ask, mate } = await world([fakeEngine()]);
  expect(await ask("firstMate.switch", { id: "r", to: "conversation", stopWork: true })).toEqual({ status: "done", id: "c-1" });
  expect(mate.switchTo).toHaveBeenCalledWith("r", "conversation", true);
  await expect(ask("firstMate.switch", { id: "r", to: "card" })).rejects.toThrow("to is neither request nor conversation");
  expect(await ask("firstMate.draft", { conversation: "c" })).toEqual({ status: "done" });
  expect(await ask("firstMate.dropDraft", { conversation: "c" })).toEqual({ status: "done" });
  const sent = { conversation: "c", draft: "d", text: " Fix\n it ", groupId: "g-shop" };
  expect(await ask("firstMate.sendDraft", sent)).toEqual({ status: "done", request: "r-1" });
  expect(mate.sendDraft).toHaveBeenCalledWith("c", "d", " Fix\n it ", { id: "g-shop", name: "Shop" }, undefined);
  await ask("firstMate.sendDraft", { ...sent, files: ["f"] });
  expect(mate.sendDraft).toHaveBeenLastCalledWith("c", "d", " Fix\n it ", { id: "g-shop", name: "Shop" }, ["f"]);
  await expect(ask("firstMate.sendDraft", { ...sent, files: [{ id: "f" }] })).rejects.toMatchObject({ code: "invalid-params" });
  expect(await ask("firstMate.sendDraft", { ...sent, groupId: "g-gone" })).toEqual({ status: "missing" });
  expect([await ask("firstMate.request", { id: "r" }), await ask("firstMate.conversation", { id: "c" }), await ask("firstMate.find", { text: "" })]).toEqual([{ status: "missing" }, { status: "missing" }, { requests: [], conversations: [] }]);
  for (const method of ["request", "conversation", "find", "draft", "sendDraft", "dropDraft", "switch"]) await expect(ask(`firstMate.${method}`, sent, "pomade-notes")).rejects.toMatchObject({ code: "capability-denied" });
});

it("takes the files of a message as they arrived, the way those of a session do", async () => {
  const { ask, mate } = await world([fakeEngine()]);
  const files = [{ id: "f", name: "a.txt" }];
  await expect(ask("firstMate.send", { text: "Look", files })).rejects.toThrow("a.txt did not arrive whole");
  await expect(ask("firstMate.send", { text: "Look", files: "f" })).rejects.toMatchObject({ code: "invalid-params" });
  const part = (at: number, text: string) => ask("firstMate.filePart", { id: "f", at, data: Buffer.from(text).toString("base64") });
  expect(await part(0, "bre")).toBeNull();
  expect(await part(3, "ad")).toBeNull();
  await expect(part(9, "x")).rejects.toThrow("in order");
  expect(await ask("firstMate.send", { text: " ", files })).toMatchObject({ status: "refused" });
  expect(await ask("firstMate.send", { text: "Look", files })).toMatchObject({ status: "done" });
  expect(mate.send).toHaveBeenLastCalledWith("Look", undefined, [{ name: "a.txt", bytes: Buffer.from("bread") }]);
  await expect(ask("firstMate.send", { text: "Look", files })).rejects.toThrow("did not arrive whole");
  expect(await ask("firstMate.file", { id: "f" })).toEqual({ status: "missing" });
  for (const method of ["file", "filePart"]) await expect(ask(`firstMate.${method}`, { id: "f", at: 0, data: "eA==" }, "pomade-notes")).rejects.toMatchObject({ code: "capability-denied" });
  // Switched off, nothing is held and the refusal is the First Mate's own.
  mate.isOn.mockReturnValue(false);
  await part(0, "bread");
  expect(await ask("firstMate.send", { text: "Look", files })).toMatchObject({ status: "done" });
  expect(mate.send).toHaveBeenLastCalledWith("Look", undefined, []);
});

it("deletes a file by a name in the folder alone, and hands over those that are added to a request with its group as it is now", async () => {
  const { ask, mate } = await world([fakeEngine()]);
  expect(await ask("firstMate.files")).toEqual({ files: [] });
  expect(await ask("firstMate.deleteFile", { name: "prices 2.csv" })).toEqual({ status: "done" });
  expect(mate.deleteFile).toHaveBeenLastCalledWith("prices 2.csv");
  for (const name of ["../CAPTAIN.md", "a/b", ".DS_Store", "..", "", "a\0", 3, undefined]) await expect(ask("firstMate.deleteFile", { name })).rejects.toMatchObject({ code: "invalid-params" });
  expect(mate.deleteFile).toHaveBeenCalledTimes(1);
  const files = [{ id: "f", name: "a.txt" }];
  await expect(ask("firstMate.addFiles", { request: "r", files })).rejects.toThrow("a.txt did not arrive whole");
  await expect(ask("firstMate.addFiles", { files })).rejects.toMatchObject({ code: "invalid-params" });
  await ask("firstMate.filePart", { id: "f", at: 0, data: Buffer.from("bread").toString("base64") });
  expect(await ask("firstMate.addFiles", { request: "r", files })).toEqual({ status: "done" });
  const [request, given, now] = mate.addFiles.mock.lastCall ?? [];
  expect([request, given, now?.("g-shop")?.id, now?.("g-gone")]).toEqual(["r", [{ name: "a.txt", bytes: Buffer.from("bread") }], "g-shop", undefined]);
  // They went, so they are not held any more.
  await expect(ask("firstMate.addFiles", { request: "r", files })).rejects.toThrow("did not arrive whole");
  for (const method of ["files", "deleteFile", "addFiles"]) await expect(ask(`firstMate.${method}`, { name: "a.txt", request: "r", files }, "pomade-notes")).rejects.toMatchObject({ code: "capability-denied" });
});

it("reads and writes its two documents, over the version that was read alone", async () => {
  const { ask, published, workspace } = await world([fakeEngine()]);
  const path = "Apps/pomade-crew/first-mate/CAPTAIN.md";
  const missing = { status: "ok", path, text: null, version: null };
  expect(await ask<MateDocumentAnswer>("firstMate.document", { name: "CAPTAIN.md" })).toEqual(missing);
  // To read makes no file.
  expect(existsSync(join(workspace, "Apps"))).toBe(false);
  const first = await ask<MateDocumentAnswer>("firstMate.writeDocument", { name: "CAPTAIN.md", text: "Nora bakes.\n", version: null });
  expect(first).toMatchObject({ status: "ok", path, text: "Nora bakes.\n" });
  expect(readFileSync(join(workspace, path), "utf8")).toBe("Nora bakes.\n");
  await vi.waitFor(() => expect(published).toHaveBeenCalledWith("firstMate.changed", {}));
  writeFileSync(join(workspace, path), "Nora teaches.\n");
  for (const version of [null, first.version]) expect(await ask<MateDocumentAnswer>("firstMate.writeDocument", { name: "CAPTAIN.md", text: "Mine.", version })).toMatchObject({ status: "changed", text: "Nora teaches.\n" });
  expect(readFileSync(join(workspace, path), "utf8")).toBe("Nora teaches.\n");
  expect(await ask("firstMate.document", { name: "WORKSPACE.md" })).toMatchObject({ text: null });
  for (const name of ["../settings.json", "GROUP.md"]) await expect(ask("firstMate.writeDocument", { name, text: "x", version: null })).rejects.toMatchObject({ code: "invalid-params" });
  await expect(ask("firstMate.document", { name: "CAPTAIN.md" }, "pomade-notes")).rejects.toMatchObject({ code: "capability-denied" });
});

it("keeps whether it is on, the model and the switch for the workspace's instructions, and leaves the other settings", async () => {
  const { ask, workspace, choices, turned } = await world([fakeEngine()]);
  const file = join(workspace, "Apps/pomade-crew/settings.json");
  expect(await ask<MateSettings>("firstMate.settings")).toEqual({ on: false, model: { model: "haiku", effort: "low" }, ran: null, instructions: false });
  mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
  writeFileSync(file, '{ "sessions": "own" }\n');
  expect(await ask("firstMate.setSettings", { model: { model: "sonnet", effort: "medium" } })).toMatchObject({ status: "ok", settings: { model: { model: "sonnet" }, instructions: false } });
  expect(await ask("firstMate.setSettings", { instructions: true })).toMatchObject({ settings: { model: { model: "sonnet" }, instructions: true } });
  expect(choices.readsInstructions()).toBe(true);
  expect(turned).not.toHaveBeenCalled();
  for (const on of [true, true, false]) {
    expect(await ask("firstMate.setSettings", { on })).toMatchObject({ status: "ok", settings: { on, instructions: true } });
    expect(choices.isOn()).toBe(on);
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ firstMate: on });
  }
  expect(turned).toHaveBeenCalledTimes(2);
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ sessions: "own", firstMate: false, firstMateInstructions: true });
  choices.ran({ model: "opus", effort: "medium" });
  expect(await ask("firstMate.setSettings", { model: null })).toMatchObject({ settings: { model: { model: "haiku" }, ran: { model: "opus" } } });
  for (const wrong of [{ model: "haiku" }, { model: { model: "haiku" } }, { instructions: "yes" }]) await expect(ask("firstMate.setSettings", wrong)).rejects.toMatchObject({ code: "invalid-params" });
  writeFileSync(file, "{");
  expect(await ask("firstMate.setSettings", { instructions: false, model: { model: "fable", effort: "low" } })).toMatchObject({ status: "refused" });
  expect(await ask<MateSettings>("firstMate.settings")).toMatchObject({ model: { model: "haiku" }, instructions: false });
});
