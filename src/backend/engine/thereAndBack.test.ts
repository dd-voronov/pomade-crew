// The crew goes from Pomade's terminals to its own sessions and back, with work open on both sides: each way's own
// backend code over the same real files, the kit's fake Pomade and an engine that stands in for the core. Pomade runs
// on through all of it, which leaves the most for the other way to touch.

import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import type { ApiHandler } from "pomade-kit/sdk";
import { expect, it, onTestFinished } from "vitest";

import { APP_ID } from "../../app.ts";
import type { CardList } from "../../cards/api.ts";
import type { EngineTaskRecord } from "../../engine/contract.ts";
import type { MateAnswer } from "../../mates/api.ts";
import { taskRecord } from "../../tasks/record.fixture.ts";
import { answerDelivery } from "../answerDelivery.ts";
import { writerOf } from "../caller.ts";
import { cardNotices } from "../cardNotices.ts";
import { CHOICES, NO_LINKS, savedCard } from "../cards.fixture.ts";
import { cardService, writerOfCard } from "../cardService.ts";
import { putOffs } from "../putOffs.ts";
import { groupRowCounts } from "../groupRowCounts.ts";
import { CALLER, crewOf, putTask, taskWorld } from "../tasks.fixture.ts";
import { taskService } from "../taskService.ts";
import { taskOfId } from "../taskWaits.ts";
import { ENDED_NEWS, STARTED_NEWS } from "./engines.ts";
import { FEE, fakeEngine, PLAN, SHIPPING } from "./engineCards.fixture.ts";
import { engineFiles } from "./files.ts";
import { endMate } from "../mates/endMate.ts";
import { mateStates } from "../mates/mateState.ts";
import { shelf } from "../mates/shelf.ts";
import { ownHas, tellingOffWay } from "./offWay.ts";
import { OWN_CARDS_FOLDER, OWN_TASKS_FOLDER } from "./ownFolders.ts";
import { groupHold } from "./restartHolds.ts";
import { crewScreens } from "./screens.ts";
import { type Runs, runsOf, sessionsAtStart } from "./sessions.ts";
import { endOwnMates, ownMates } from "./ownMates.ts";
import { leftWords, terminalsCrew } from "./terminalsCrew.ts";
import { sessionFiles } from "./sessionFiles.ts";

const GROUP = "g-quiz";
const TASK = "0a1b2c3d";
const LANES = ["firstmate", SHIPPING.id];
const SETTINGS = (sessions: string): string => `{ "crewmates": 2,\n   "sessions": "${sessions}", "mine": {"kept": [1, 2]} }\n`;
const quiet = (ms = 200): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function world() {
  const at = await taskWorld({
    groups: [{ id: GROUP, name: "Study" }],
    projects: [{ id: "quizlab", name: "QuizLab", root: "quizlab", group: GROUP }, { id: "bakery", name: "Bakery", root: "bakery", group: GROUP }],
    sessions: [{ agentId: "claude", sessionId: "c-1" }, { agentId: "claude", sessionId: "m-1" }],
  });
  const { fake, host, workspace } = at;
  const { startId } = await host.info();
  // As Pomade has it: `<its data>/app-state/<app id>`.
  const state = join(at.state, "app-state", APP_ID);
  mkdirSync(state, { recursive: true });
  fake.writeFile(`Apps/pomade-crew/groups/${GROUP}/GROUP.md`, "");
  const settings = join(workspace, "Apps/pomade-crew/settings.json");
  mkdirSync(dirname(settings), { recursive: true });
  const engine = fakeEngine(GROUP, "Study");
  engine.open = [FEE, PLAN];
  engine.board = [SHIPPING];
  const say: string[] = [];
  const saying = (words: string): void => void say.push(words);
  const caller = (handlers: Record<string, ApiHandler>) => async <T>(method: string, params: object = {}): Promise<T> => {
    const handler = handlers[method];
    if (!handler) throw new Error(`unknown-method ${method}`);
    return (await handler(params as JsonValue, { from: APP_ID })) as T;
  };

  const run = (sessions: "terminals" | "own"): Runs => {
    writeFileSync(settings, SETTINGS(sessions));
    expect(sessionsAtStart(workspace, saying)).toBe(sessions);
    return runsOf(state, sessions, saying);
  };

  /** What `main.ts` has of that way. */
  const terminals = async () => {
    const runs = run("terminals");
    const pomadeRun = runs.nameOf(startId);
    const crew = crewOf({ ...at, state }, Date.now, { gatherMs: 20, workLastsMs: 150 });
    const store = crew.cards;
    const agentTabs = () => host.agentTabs;
    const delivery = answerDelivery({ state, agentOf: (place) => writerOfCard(store, (id) => taskOfId(at.files, at.index, id), place), agentTabs, changed: () => {}, say: saying });
    const comingBack = putOffs({ store, taskClosed: crew.taskClosed, changed: () => {}, say: saying });
    const notices = cardNotices({ state, index: store.index, files: store.files, host: () => host, source: APP_ID, userData: at.state, say: saying });
    const counts = groupRowCounts({ host: () => host, openCards: () => store.index.list({ state: "open" }).cards, groupOf: crew.cardTasks.groupOf, say: saying });
    if (runs.left !== undefined) endOwnMates({ state, groups: [GROUP], shelf: crew.shelf, say: saying });
    runs.note();
    crew.steering.pomadeRuns(pomadeRun);
    crew.mates.pomadeRuns(pomadeRun);
    await crew.groups.follow();
    crew.crewmates.followAll(await host.agentTabs.list());
    await crew.states.look();
    crew.steers.tryAll();
    crew.messages.tryAll();
    crew.mates.follow(await host.agentTabs.list());
    delivery.tryAll();
    comingBack.follow();
    const heard = await host.events.subscribe("agentTab.changed", (change) => {
      crew.crewmates.tabChanged(change);
      delivery.tabChanged(change.tab);
      crew.states.tabChanged(change);
      crew.turns.tabChanged(change);
      crew.steers.tabChanged(change.tab);
      crew.mates.tabChanged(change);
    });
    notices.ready(startId);
    const call = caller(
      tellingOffWay(
        {
          ...cardService({ store, workspace, agentTabs, delivery, tasks: crew.cardTasks, links: NO_LINKS, changed: () => {}, say: saying }),
          ...taskService({ ...at, ...crew, agentTabs, firstTryMs: 50 }),
        },
        ownHas(workspace),
      ),
    );
    return {
      crew,
      store,
      call,
      async told() {
        notices.follow();
        await notices.settled();
        await counts.setAll();
      },
      async stop() {
        await heard.close();
        delivery.stop();
        comingBack.stop();
        crew.stop();
      },
    };
  };

  /** What `own.ts` has of the other, over the stand-in engine. */
  const own = async () => {
    const runs = run("own");
    const pomadeRun = runs.nameOf(startId);
    const states = mateStates(state, saying);
    const ended = shelf({ state, workspace, host: () => host, nameOf: () => Promise.resolve("Study"), changed: () => {}, say: saying });
    if (runs.left !== undefined) for (const groupId of states.groups()) endMate({ states, shelf: ended, now: Date.now }, groupId, await host.agentTabs.list());
    runs.note();
    const mates = ownMates({ state, shelf: ended, say: saying });
    await mates.started(GROUP, engine.running.engine.sessions);
    const hold = groupHold({ file: join(workspace, "Apps/pomade-crew/engine", GROUP, ".pomade/data/crew-restart.json"), pomadeRun, say: saying });
    hold.begin(LANES);
    hold.attach({ goOn: () => {}, halt: () => {}, lanes: () => LANES, under: () => [], ofCrew: () => false, waiting: () => LANES.filter((lane) => hold.holds(lane)).map((lane) => ({ lane, crashed: false })) });
    engine.running.waiting = hold.waiting;
    engine.running.goOn = hold.goOn;
    const left = terminalsCrew({ workspace, mates: states, ended: ended.ofTab });
    const screens = crewScreens({ workspace, state, git: at.git, host: () => host, running: () => [engine.running], terminals: left, endedAt: mates.endedAt, files: sessionFiles(), account: { read: () => Promise.resolve(engine.account), tryAgain: () => {} }, say: saying });
    await screens.connected(host);
    screens.heard(GROUP, STARTED_NEWS, undefined);
    screens.started();
    fake.ready();
    const written = engineFiles({ workspace, running: () => [engine.running], say: saying, pace: { settleMs: 0 } });
    const files = (channel: string): Promise<void> => {
      written.heard(GROUP, channel, undefined);
      return written.settled();
    };
    await files(STARTED_NEWS);
    return {
      hold,
      left,
      ended,
      call: caller(screens.handlers),
      /** The files after the engine told of its cards, or began anew. */
      files,
      stop() {
        ended.stop();
        screens.stop();
        written.heard(GROUP, ENDED_NEWS, undefined);
        written.stop();
      },
    };
  };

  /** Every file of the terminals' way: its tasks, its cards but those of `other`, and what it keeps on this Mac. */
  const kept = (other: string): Record<string, string> => {
    const under = (root: string, folder: string): [string, string][] =>
      readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && !entry.name.includes(other))
        .map((entry) => join(entry.parentPath, entry.name))
        .map((path) => [path.slice(root.length), createHash("sha256").update(readFileSync(path)).digest("hex")]);
    return Object.fromEntries([...under(workspace, "Apps/pomade-crew/tasks"), ...under(workspace, "Apps/pomade-crew/cards"), ...["answers", "card-agents"].flatMap((folder) => under(state, folder)), ["holds", readFileSync(join(state, "holds.json"), "utf8")]]);
  };
  const tabOf = (sessionId: string): string => fake.agentTabs.filter((tab) => tab.sessionId === sessionId).at(-1)?.tabId ?? "";
  return { ...at, engine, say, settings, terminals, own, kept, tabOf };
}

const idsOf = ({ cards }: CardList): string[] => cards.map(({ cardId }) => cardId).sort();

it("keeps each way's work through a time of the other, and neither shows, answers, sends, counts or wakes the other's", async () => {
  const at = await world();
  const { fake, host, engine } = at;
  let present: string | undefined = "own-1";
  engine.answers["inf:conversation:last-turn"] = () => null;
  engine.running.engine.records = { ...engine.running.engine.records, cards: () => engine.open.map(({ id }) => ({ id })) };
  engine.running.engine.sessions = { ...engine.running.engine.sessions, mate: { ...engine.running.engine.sessions.mate, present: () => present, fresh: () => Promise.resolve(((present = undefined), true)) } };
  const noticed = (): (string | undefined)[] => fake.notices.map(({ key }) => key).sort();

  // Terminals: a Group Leader and a crewmate at work, a card of the crewmate's, one put off, and an answer on its way.
  let old = await at.terminals();
  await old.crew.mates.send(GROUP, "Add a timer to the quiz.");
  await expect.poll(() => fake.agentTabs.find(({ groupId }) => groupId === GROUP)?.tabId).toBeDefined();
  const mateTab = fake.agentTabs.find(({ groupId }) => groupId === GROUP)?.tabId ?? "";
  await expect.poll(() => old.crew.mates.agentOf(GROUP)?.tabId).toBe(mateTab);
  fake.updateAgentTab(mateTab, { sessionId: "m-1", state: "working" }, "first");
  await host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", cwd: "quizlab", background: true });
  const crewmateTab = fake.agentTabs.at(-1)?.tabId ?? "";
  fake.updateAgentTab(crewmateTab, { sessionId: "c-1", state: "working" }, "first");
  const folder = putTask(at, taskRecord({ id: TASK, groupId: GROUP, worktreeDir: "quizlab", startedBy: { tabId: mateTab, sessionId: "m-1", mateOf: GROUP }, crewmate: { agentId: "claude", tabId: crewmateTab, sessionId: "c-1" } }));
  old.crew.states.started(folder, Date.now());
  const byCrewmate = { tabId: crewmateTab, projectId: "quizlab" };
  const emit = (id: string, actions = CHOICES, caller: object = byCrewmate): Promise<{ status: string; cardId: string }> => old.call("cards.emit", { caller, params: { title: `Which ${id}?`, id, body: "<p>Round or square.</p>", actions } });
  const { cardId: clock } = await emit("clock");
  const { cardId: sound } = await emit("sound");
  const { cardId: later } = await emit("later", [CHOICES[0]!, { id: "later", label: "Later", until: { kind: "date", at: new Date(Date.now() + 700).toISOString() } }]);
  const { cardId: flour } = await emit("flour", CHOICES, CALLER);
  fake.setAgentDraft(crewmateTab, true);
  expect(await old.call("cards.answer", { projectId: "quizlab", cardId: sound, revision: 1, button: "wait" })).toMatchObject({ status: "answered" });
  expect(await old.call("cards.answer", { projectId: "quizlab", cardId: later, revision: 1, button: "later" })).toMatchObject({ status: "answered" });
  await quiet();
  await old.told();
  expect(noticed()).toEqual([clock, flour].sort());
  expect(fake.groupRowCounts).toEqual({ [GROUP]: 1 });
  await old.stop();
  const before = at.kept(flour);
  const texts = fake.sentAgentTexts.length;

  // Its own sessions, the crew of the terminals left at work in its tabs.
  let own = await at.own();
  expect(leftWords(own.left.left(await host.agentTabs.list()))).toEqual([expect.stringContaining('the crewmate of QUIZ-1 "Add a timer" still has its tab')]);
  await expect.poll(noticed).toEqual([FEE.id, PLAN.id, flour].sort());
  await expect.poll(() => fake.groupRowCounts).toEqual({ [GROUP]: 2 });
  expect(idsOf(await own.call("cards.list"))).toEqual([FEE.id, PLAN.id, flour].sort());
  expect(idsOf(await own.call("cards.list", { projectId: "quizlab" }))).toEqual([flour]);
  expect(idsOf(await own.call("cards.search", { words: "round" }))).toEqual([flour]);
  expect(await own.call("tasks.list", {})).toEqual({ tasks: [{ id: SHIPPING.id, status: "ok" }] });
  expect(await own.call("cards.read", { projectId: "quizlab", cardId: clock })).toEqual({ status: "missing", off: "terminals" });
  expect(await own.call("tasks.read", { projectId: "quizlab", task: TASK })).toEqual({ status: "missing", off: "terminals" });
  expect(await own.call("cards.answer", { projectId: "quizlab", cardId: clock, revision: 1, button: "buy" })).toEqual({ status: "missing" });
  expect(await own.call("tasks.stop", { task: TASK })).toEqual({ status: "missing" });

  // What the left agents and any other say with Crew's commands.
  const byMate = { tabId: mateTab, projectId: "quizlab" };
  for (const [caller, words] of [[byCrewmate, "QUIZ-1, its branch and its cards are kept"], [byMate, "This conversation has ended and is put away"]] as const) {
    expect(await own.call("cards.emit", { caller, params: { title: "Which colour?", id: "colour", body: "<p>Red.</p>" } })).toMatchObject({ status: "refused", refusal: expect.stringContaining(words) as unknown });
    expect(await own.call("cards.close", { caller, params: { id: "clock" } })).toMatchObject({ status: "refused", text: expect.stringContaining(words) as unknown });
    for (const method of ["tasks.report", "tasks.start", "tasks.stop", "tasks.query", "settings.read"]) expect(await own.call(method, { caller, params: {}, task: TASK }), method).toMatchObject({ status: "refused", refusal: expect.stringContaining(words) as unknown });
    await expect(own.call("tasks.list", { caller })).rejects.toThrow(words);
  }
  expect(await own.call("tasks.start", { caller: CALLER, params: {} })).toMatchObject({ status: "refused", refusal: expect.stringContaining("No agent in a terminal steers it") as unknown });
  expect(await own.call("cards.emit", { caller: CALLER, params: { title: "Butter is low", id: "flour", body: "<p>One pack.</p>" } })).toMatchObject({ status: "shown", cardId: flour, revision: 2 });

  // The Group Leader's turn is cut and its tab closed; the crewmate's and the Owner's own stay.
  const others = fake.agentTabs.map(({ tabId }) => tabId).filter((tabId) => tabId !== mateTab);
  own.ended.ready();
  await expect.poll(() => fake.agentTabs.map(({ tabId }) => tabId)).toEqual(others);
  expect(others).toContain(crewmateTab);

  // The input box is free, the crewmate ends its turn, and the time of the card that was put off comes.
  fake.setAgentDraft(crewmateTab, false);
  fake.updateAgentTab(crewmateTab, { state: "idle" });
  await quiet(800);
  expect(fake.sentAgentTexts).toHaveLength(texts);
  expect(at.kept(flour)).toEqual(before);
  // Work of its own: all let go, then one crewmate paused.
  own.hold.goOn();
  own.hold.halt("paused", SHIPPING.id);
  own.stop();
  const askedOfEngine = engine.asked.length;

  // Back in terminals: held as after a restart, with everything there.
  old = await at.terminals();
  await quiet();
  expect(engine.asked).toHaveLength(askedOfEngine);
  // The Owner's own answers alone go at once, as after any start of Crew that finds the agent's tab free.
  const since = (): string[] => fake.sentAgentTexts.slice(texts).map(({ text }) => text);
  expect(since().map((text) => /the user chose "(\w+)"/.exec(text)?.[1]).sort()).toEqual(["Later", "Wait"]);
  expect(await old.call("tasks.read", { task: TASK })).toMatchObject({ status: "ok", held: { state: "cut-off" } });
  // A new Group Leader, which nobody has begun yet; that of the other way has ended.
  expect(await old.crew.mates.read(GROUP)).toEqual({ doing: "starts with your first message", exchange: [] } satisfies MateAnswer);
  await old.told();
  expect(idsOf(await old.call("cards.list", { state: "open" }))).toEqual([clock, later, flour].sort());
  expect(noticed()).toEqual([clock, later, flour].sort());
  expect(fake.groupRowCounts).toEqual({ [GROUP]: 2 });
  expect(await old.call("cards.read", { projectId: "quizlab", cardId: FEE.id })).toEqual({ status: "missing", off: "own" });
  expect(await old.call("tasks.continue", { task: TASK })).toMatchObject({ status: "sent-on" });
  await expect.poll(() => since().at(-1)).toContain("in the middle of your last turn");
  await old.stop();

  // And there again: its Group Leader waits for the Owner, and the crewmate is paused as it was.
  own = await at.own();
  expect(present).toBeUndefined();
  expect(await own.call("mates.read", { groupId: GROUP })).toEqual({ doing: "starts with your first message", own: true, exchange: [] });
  expect(own.hold.waiting().map(({ lane }) => lane)).toEqual(LANES);
  expect(LANES.map((lane) => own.hold.heldAs?.(lane))).toEqual([undefined, "paused"]);
  expect(idsOf(await own.call("cards.list", { groupId: GROUP }))).toEqual([FEE.id, PLAN.id].sort());
  own.stop();
  expect(readFileSync(at.settings, "utf8")).toBe(SETTINGS("own"));
});

it("leaves each way's files byte for byte as they are while it is off, there and back twice, with one key on both sides", async () => {
  const at = await world();
  const { engine, workspace } = at;
  // The engine has the project QuizLab too, and in it a task with the key and even the id of the terminals' task.
  engine.running.projectOf = () => "quizlab";
  const theirs = taskRecord({ id: TASK, groupId: GROUP, title: "Add a timer" });
  let ours: EngineTaskRecord = { id: TASK, key: theirs.key, seq: theirs.seq, title: "Add a score", goal: "A score", userWords: "count my answers", prompt: "Count.", project: "r-quiz", status: "open", startsByItself: false, rigor: "standard", delivery: "local-only", createdAt: 1, updatedAt: 1, waitsOn: [], relatedTo: [], sessions: [], events: [] };
  engine.running.engine.records = { tasks: () => [ours.id], task: () => ours, cards: () => engine.open.map(({ id }) => ({ id })), onChange: () => () => {} };
  const filesIn = (...folders: string[]): Record<string, string> =>
    Object.fromEntries(
      folders.flatMap((folder) =>
        readdirSync(join(workspace, folder), { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => join(entry.parentPath, entry.name))
          .map((path) => [path.slice(workspace.length + 1), readFileSync(path, "utf8")]),
      ),
    );
  const ofTerminals = () => filesIn("Apps/pomade-crew/tasks", "Apps/pomade-crew/cards");
  const ofOwn = () => filesIn(OWN_TASKS_FOLDER, OWN_CARDS_FOLDER);
  const folder = `project-quizlab/${theirs.key}-${TASK}`;
  let left: Record<string, string> | undefined;

  for (const round of [1, 2]) {
    const old = await at.terminals();
    expect((await old.call<{ tasks: { id: string }[] }>("tasks.list", {})).tasks).toHaveLength(round - 1);
    putTask(at, { ...theirs, title: `Add a timer ${round}` });
    const plain = savedCard("clock");
    old.store.files.put({ ...plain, card: { ...plain.card, id: `card-${TASK}-clock-${round}`, taskId: TASK } });
    old.store.index.followAll();
    // What the engine wrote is no card and no task here.
    expect(idsOf(await old.call("cards.list"))).toEqual([1, 2].slice(0, round).map((each) => `card-${TASK}-clock-${each}`));
    await old.told();
    await old.stop();
    if (left) expect(ofOwn()).toEqual(left);
    const terminals = ofTerminals();
    expect(terminals[`Apps/pomade-crew/tasks/${folder}/task.json`]).toContain(`Add a timer ${round}`);

    const own = await at.own();
    ours = { ...ours, title: `Add a score ${round}` };
    engine.open = round === 1 ? [FEE, PLAN] : [PLAN];
    await own.files(STARTED_NEWS);
    // Neither shown nor counted: the card pages, the tasks, and the number on the group's row.
    expect(idsOf(await own.call("cards.list"))).toEqual(engine.open.map(({ id }) => id).sort());
    await expect.poll(() => at.fake.groupRowCounts).toEqual({ [GROUP]: engine.open.length });
    own.stop();
    expect(ofTerminals()).toEqual(terminals);
    left = ofOwn();
    expect(left[`${OWN_TASKS_FOLDER}/${folder}/task.json`]).toContain(`Add a score ${round}`);
    expect(Object.keys(left).filter((path) => path.endsWith(".card.json"))).toHaveLength(2);
  }
  const old = await at.terminals();
  await old.stop();
  expect(ofOwn()).toEqual(left);
});

it("counts the folder of a project as taken while a crewmate of the terminals has its tab, at rest too", async () => {
  const at = await world();
  await at.host.agentTabs.launch({ agentId: "claude", projectId: "bakery", cwd: "bakery", background: true });
  const tabId = at.fake.agentTabs.at(-1)?.tabId ?? "";
  at.fake.updateAgentTab(tabId, { sessionId: "c-1", state: "idle" }, "first");
  putTask(at, taskRecord({ id: TASK, key: "BAKE-1", projectId: "bakery", repoDir: "bakery", inFolder: true, crewmate: { agentId: "claude", tabId, sessionId: "c-1" } }));
  const own = await at.own();
  onTestFinished(own.stop);
  expect(own.left.holds("bakery", await at.host.agentTabs.list())).toContain("BAKE-1");
  expect(own.left.holds("quizlab", await at.host.agentTabs.list())).toBeUndefined();
  at.fake.closeAgentTab(tabId);
  expect(own.left.holds("bakery", await at.host.agentTabs.list())).toBeUndefined();
});

it("tells the cards of other agents by what their files say: one with buttons that merge names its writer in place of a task", async () => {
  const at = await world();
  const { cards } = crewOf(at, Date.now);
  const plain = savedCard("flour");
  const put = (id: string, taskId: string): void => void cards.files.put({ ...plain, card: { ...plain.card, id, taskId } });
  put("card-crew-1", TASK);
  put("card-shelf-merge", writerOf({ tabId: "", sessionId: plain.session }, undefined).scope);
  const own = await at.own();
  onTestFinished(own.stop);
  expect(idsOf(await own.call("cards.list", { projectId: "quizlab" }))).toEqual(["card-shelf-merge"]);
});
