import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";

import { cardPaths, cardPlaceOf, parseCardFile, parseThread } from "pomade-kit/cards";
import { expect, it, onTestFinished } from "vitest";

import type { EngineTaskRecord } from "../../engine/contract.ts";
import { parseTaskFile, taskPlaceOf, type TaskRecord } from "../../tasks/record.ts";
import { taskFiles } from "../taskFiles.ts";
import type { EngineCard, EngineMessage } from "./cardShapes.ts";
import { AT, FEE, FEE_PAST, fakeEngine } from "./engineCards.fixture.ts";
import { ENDED_NEWS, STARTED_NEWS } from "./engines.ts";
import { engineFiles } from "./files.ts";

const TASKS = "Apps/pomade-crew/own-sessions/tasks";
const CARDS = "Apps/pomade-crew/own-sessions/cards";

const taskOf = (id: string, seq: number, more: Partial<EngineTaskRecord> = {}): EngineTaskRecord => ({
  id,
  key: `SHOP-${seq}`,
  seq,
  title: `Work ${seq}`,
  goal: "A flat fee",
  userWords: "one price for all please",
  prompt: "Make the fee flat.",
  project: "r-shop",
  status: "open",
  startsByItself: false,
  rigor: "standard",
  delivery: "local-only",
  createdAt: AT,
  updatedAt: AT,
  waitsOn: [],
  relatedTo: [],
  sessions: [],
  events: [{ at: AT, actor: "firstmate", kind: "created", text: "filed", data: null }],
  ...more,
});

/** A workspace with the engine of one group, whose database is `tasks` and the fake engine's cards. */
function world() {
  const workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-files-")));
  onTestFinished(() => rmSync(workspace, { recursive: true, force: true }));
  const fake = fakeEngine();
  const tasks = new Map<string, EngineTaskRecord>();
  const said: string[] = [];
  let changed: Parameters<typeof fake.running.engine.records.onChange>[0] | undefined;
  fake.running.engine.records = {
    tasks: () => [...tasks.keys()],
    task: (id) => tasks.get(id),
    cards: () => [...fake.open.map(({ id, taskId }) => ({ id, ...(taskId === undefined ? {} : { task: taskId }) })), ...fake.closed.map(({ id, at, card }) => ({ id, closedAt: at, ...(card.taskId === undefined ? {} : { task: card.taskId }) }))],
    onChange: (hear) => {
      changed = hear;
      return () => (changed = undefined);
    },
  };
  fake.running.engine.cards.taskOf = (id) => {
    const task = tasks.get(id);
    return task && { key: task.key, title: task.title, ...(task.project === undefined ? {} : { project: task.project }), closed: false, works: false };
  };
  let files: ReturnType<typeof engineFiles> | undefined;
  const heard = (channel: string, payload?: unknown): void => files?.heard("g-shop", channel, payload);
  const begin = (): void => {
    files = engineFiles({ workspace, running: () => [fake.running], say: (words) => said.push(words), pace: { settleMs: 0, retryMs: [10] } });
    heard(STARTED_NEWS);
  };
  const stop = (): void => {
    heard(ENDED_NEWS);
    files?.stop();
  };
  onTestFinished(stop);
  return {
    workspace,
    fake,
    tasks,
    said,
    heard,
    begin,
    stop,
    at: (path: string) => join(workspace, path),
    settled: async () => files?.settled(),
    save(task: EngineTaskRecord) {
      tasks.set(task.id, task);
      changed?.({ tasks: [task.id], removed: [], all: false });
    },
    drop(id: string) {
      tasks.delete(id);
      changed?.({ tasks: [], removed: [id], all: false });
    },
    cards: () => heard("inf:cards", []),
    record: (path: string): TaskRecord => {
      const read = parseTaskFile(readFileSync(join(workspace, TASKS, path, "task.json"), "utf8"), path);
      if (read.status !== "ok") throw new Error(JSON.stringify(read));
      return read.task;
    },
    card: (path: string) => {
      const read = parseCardFile(readFileSync(join(workspace, CARDS, path), "utf8"), cardPlaceOf(path));
      if (read.status !== "ok") throw new Error(JSON.stringify(read));
      return read.saved;
    },
  };
}
type World = ReturnType<typeof world>;

const FEE_TASK = taskOf("9f2c1a7b", 9);
const FEE_FOLDER = "project-p-shop/SHOP-9-9f2c1a7b";
const FEE_FILE = `project-p-shop/${FEE.id}.card.json`;
const PICTURE = "0123456789abcdef0123456789abcdef.png";

function withFee(): World {
  const at = world();
  at.tasks.set(FEE_TASK.id, FEE_TASK);
  at.fake.open.push(FEE);
  at.fake.threads[FEE.id] = [
    { id: 71, who: "captain", text: "Why two?", at: AT + 5 },
    { id: 72, who: "crewmate", text: "One is by weight.", at: AT + 6, unheardOf: true } as EngineMessage,
  ];
  const picture = at.at(`${at.fake.running.data}/crewmates/9f2c1a7b/cards/9f2c1a7b-${PICTURE}`);
  mkdirSync(dirname(picture), { recursive: true });
  writeFileSync(picture, "a picture");
  at.begin();
  return at;
}

it("writes a task in Crew's shape: its record, what happened and its brief", async () => {
  const at = world();
  at.begin();
  at.save(
    taskOf("9f2c1a7b", 9, {
      status: "active",
      level: "medium",
      model: "anthropic/claude-sonnet-5",
      effort: "high",
      startedAt: AT + 1,
      worktreeDir: at.at("Apps/pomade-crew/engine/g-shop/.pomade/worktrees/fee"),
      repoDir: "/elsewhere/shop",
      sessions: ["s-1", "s-2"],
      waitsOn: ["aaaaaaaa"],
      events: [
        { at: AT, actor: "firstmate", kind: "created", text: "filed", data: null },
        { at: AT + 1, actor: "host", kind: "dispatched", text: "started", data: { branch: "crew/fee" } },
        { at: AT + 2, actor: "captain", kind: "steered", text: "Round it.", data: null },
        { at: AT + 3, actor: "crewmate", kind: "report", text: "It is in.", data: { summary: "In", finished: true, usage: {} } },
        { at: AT + 4, actor: "host", kind: "note", text: "the title changed", data: null },
        { at: AT + 5, actor: "firstmate", kind: "status", text: "settled", data: { status: "done" } },
      ],
    }),
  );
  await at.settled();
  expect(at.record(FEE_FOLDER)).toMatchObject({
    own: true,
    groupId: "g-shop",
    projectId: "p-shop",
    model: "claude-sonnet-5",
    effort: "high",
    worktreeDir: "Apps/pomade-crew/engine/g-shop/.pomade/worktrees/fee",
    repoDir: "/elsewhere/shop",
    crewmate: { agentId: "Crew-agent", sessionId: "s-2" },
    waitsOn: ["aaaaaaaa"],
    intent: { goal: "A flat fee", userWords: "one price for all please" },
  });
  expect(taskFiles(at.at(TASKS)).history(FEE_FOLDER)).toEqual([
    { at: AT, kind: "created", by: "firstmate" },
    { at: AT + 1, kind: "started", agentId: "Crew-agent", tabId: "", branch: "crew/fee" },
    { at: AT + 2, kind: "message", text: "Round it." },
    { at: AT + 3, kind: "report", text: "It is in.", summary: "In", declared: { finished: true } },
    { at: AT + 4, kind: "changed", changes: ["the title changed"] },
    { at: AT + 5, kind: "settled", outcome: "done", sentence: "settled", by: "firstmate" },
  ]);
  expect(readFileSync(at.at(`${TASKS}/${FEE_FOLDER}/brief.md`), "utf8")).toBe("Make the fee flat.");
});

it("writes a card as pomade-kit has it, with its thread and its pictures", async () => {
  const at = withFee();
  await at.settled();
  const { card, session, state } = at.card(FEE_FILE);
  expect({ state, session, title: card.title }).toEqual({ state: "open", session: "g-shop/9f2c1a7b", title: FEE.title });
  expect(card.body).toContain(`src="crew-picture:${PICTURE}"`);
  expect(card.pictures?.map(({ id }) => id)).toEqual([PICTURE.slice(0, 32)]);
  expect(readFileSync(at.at(`${CARDS}/project-p-shop/${FEE.id}/${PICTURE}`), "utf8")).toBe("a picture");
  expect(parseThread(readFileSync(at.at(`${CARDS}/project-p-shop/${FEE.id}.thread.jsonl`), "utf8"), FEE.id)).toMatchObject([{ kind: "message", message: { who: "captain", text: "Why two?" } }, { kind: "message", message: { who: "crewmate", text: "One is by weight." } }]);

  at.fake.open = [];
  at.fake.closed = [{ id: FEE.id, at: FEE_PAST.ending.at, unheard: false, card: FEE, past: FEE_PAST }];
  at.cards();
  await at.settled();
  expect(at.card(FEE_FILE).state).toBe("answered");
});

it("keeps a team lead's test card, whose button does what only the engine knows", async () => {
  const at = withFee();
  const tested = { ...FEE, actions: [{ id: "tested", label: "I have tested it, it is done", default: true, effect: { kind: "host", op: "owner-tested", arg: "9f2c1a7b" } }] } as unknown as typeof FEE;
  at.fake.open = [tested];
  at.cards();
  await at.settled();
  expect(at.card(FEE_FILE).card.actions).toEqual([{ id: "tested", label: "I have tested it, it is done", default: true }]);
});

it("writes a deleted or damaged file again at the next start, and when its task or card changes", async () => {
  const at = withFee();
  await at.settled();
  const paths = [`${TASKS}/${FEE_FOLDER}/task.json`, `${TASKS}/${FEE_FOLDER}/history.jsonl`, `${TASKS}/${FEE_FOLDER}/brief.md`, `${CARDS}/${FEE_FILE}`, `${CARDS}/project-p-shop/${FEE.id}.thread.jsonl`, `${CARDS}/project-p-shop/${FEE.id}/${PICTURE}`].map(at.at);
  const whole = paths.map((path) => readFileSync(path, "utf8"));
  const now = (): string[] => paths.map((path) => readFileSync(path, "utf8"));

  at.stop();
  for (const path of paths) rmSync(path);
  at.begin();
  await at.settled();
  expect(now()).toEqual(whole);

  at.stop();
  for (const path of paths) appendFileSync(path, "{damage");
  at.begin();
  await at.settled();
  expect(now()).toEqual(whole);

  for (const path of paths) writeFileSync(path, "");
  at.save(FEE_TASK);
  at.heard("inf:cards:thread", { cardId: FEE.id });
  await at.settled();
  expect(now()).toEqual(whole);
});

it("moves a task's folder and its cards with its project, also one that came before its project was known", async () => {
  const at = withFee();
  const projects = at.fake.running.projectOf;
  at.fake.running.projectOf = () => undefined;
  await at.settled();
  expect(at.record("__workspace__/SHOP-9-9f2c1a7b").title).toBe("Work 9");
  at.fake.running.projectOf = projects;
  at.heard("inf:repos:list");
  await at.settled();
  expect(readdirSync(at.at(TASKS)).flatMap((owner) => readdirSync(at.at(`${TASKS}/${owner}`)))).toEqual(["SHOP-9-9f2c1a7b"]);
  expect(at.card(FEE_FILE).owner).toEqual({ kind: "project", id: "p-shop" });
  expect(existsSync(at.at(`${CARDS}/group-g-shop/${FEE.id}.card.json`))).toBe(false);
});

it("brings a card's file back with its task, moved away and back while the card was written", async () => {
  const at = withFee();
  await at.settled();
  const { engine } = at.fake.running;
  const { ask } = engine;
  const move = (project: string): void => at.save({ ...FEE_TASK, project });
  // The task is elsewhere just when the card is made anew, and back before its own turn comes.
  engine.ask = async (channel, args) => {
    const answer = await ask(channel, args);
    if (channel === "inf:cards:thread") {
      engine.ask = ask;
      move("r-quiz");
      setImmediate(() => move("r-shop"));
    }
    return answer;
  };
  at.heard("inf:cards:thread", { cardId: FEE.id });
  await at.settled();
  expect(at.card(FEE_FILE).owner).toEqual({ kind: "project", id: "p-shop" });
  expect(existsSync(at.at(`${CARDS}/project-p-quiz/${FEE.id}.card.json`))).toBe(false);
});

it("says on an open card's file that it was taken back once the engine has the card no more", async () => {
  const at = withFee();
  await at.settled();
  at.fake.open = [];
  at.cards();
  await at.settled();
  expect(at.card(FEE_FILE).state).toBe("withdrawn");
});

it("takes the folder of a start that did not come about away, and that of worked-on tasks never", async () => {
  const at = withFee();
  at.save(taskOf("aaaaaaaa", 1));
  at.save(taskOf("bbbbbbbb", 2));
  at.save(taskOf("cccccccc", 3, { status: "active", startedAt: AT }));
  await at.settled();
  const there = (): string[] => readdirSync(at.at(`${TASKS}/project-p-shop`)).map((name) => name.split("-")[1] ?? "").sort();
  at.drop("aaaaaaaa");
  await at.settled();
  expect(there()).toEqual(["2", "3", "9"]);
  at.stop();
  // Gone while no file was written.
  at.tasks.delete("bbbbbbbb");
  at.tasks.delete("cccccccc");
  at.begin();
  await at.settled();
  expect(there()).toEqual(["3", "9"]);
  // A database that was lost takes no file with it, and an open card of it asks nothing more.
  at.stop();
  at.tasks.clear();
  at.fake.open = [];
  at.begin();
  await at.settled();
  expect(there()).toEqual(["3", "9"]);
  expect(at.said.join()).toContain("2 tasks in Apps/pomade-crew/own-sessions/tasks are not in its database");
  expect(at.card(FEE_FILE).state).toBe("withdrawn");
});

it("leaves a folder whose record cannot be read, since nobody can say whose it is", async () => {
  const at = world();
  at.begin();
  at.save(taskOf("aaaaaaaa", 1));
  at.save(taskOf("bbbbbbbb", 2));
  await at.settled();
  at.stop();
  at.tasks.delete("aaaaaaaa");
  writeFileSync(at.at(`${TASKS}/project-p-shop/SHOP-1-aaaaaaaa/task.json`), "{");
  at.begin();
  await at.settled();
  expect(readdirSync(at.at(`${TASKS}/project-p-shop`)).sort()).toEqual(["SHOP-1-aaaaaaaa", "SHOP-2-bbbbbbbb"]);
});

it("says once that the disk takes nothing, tries again, and holds nobody up", async () => {
  const at = world();
  const folder = at.at(TASKS);
  mkdirSync(folder, { recursive: true });
  chmodSync(folder, 0o500);
  at.begin();
  for (let seq = 1; seq <= 20; seq += 1) at.save(taskOf(String(seq).padStart(8, "0"), seq));
  await at.settled();
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(at.said).toHaveLength(1);
  expect(at.said[0]).toContain("is tried again: EACCES");
  chmodSync(folder, 0o700);
  await expect.poll(() => at.said.at(-1)).toContain("all written again");
  expect(readdirSync(join(folder, "project-p-shop"))).toHaveLength(20);
});

/** A generator of the same numbers for the same seed (mulberry32). */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below;
  };
}

/** Every file against the database, each read back by the readers of Crew's own files. */
function compare(at: World): void {
  const folders = existsSync(at.at(TASKS)) ? readdirSync(at.at(TASKS)).flatMap((owner) => readdirSync(at.at(`${TASKS}/${owner}`)).map((name) => `${owner}/${name}`)) : [];
  expect(folders.map((folder) => taskPlaceOf(folder)?.id).sort()).toEqual([...at.tasks.keys()].sort());
  for (const folder of folders) {
    const { id, title, status, key, projectId } = at.record(folder);
    const task = at.tasks.get(id);
    expect({ title, status, key, projectId }).toEqual({ title: task?.title, status: task?.status, key: task?.key, projectId: task?.project === "r-quiz" ? "p-quiz" : "p-shop" });
    expect(taskFiles(at.at(TASKS)).history(folder)).toHaveLength(task?.events.length ?? 0);
  }
  const cards = existsSync(at.at(CARDS)) ? readdirSync(at.at(CARDS)).flatMap((owner) => readdirSync(at.at(`${CARDS}/${owner}`)).filter((name) => name.endsWith(".card.json")).map((name) => `${owner}/${name}`)) : [];
  const known = [...at.fake.open.map((card) => ({ card, state: "open", title: card.title })), ...at.fake.closed.map(({ card, past }) => ({ card, state: "answered", title: past.title }))];
  expect(cards).toHaveLength(known.length);
  for (const { card, state, title } of known) {
    const project = at.tasks.get(card.taskId ?? "")?.project === "r-quiz" ? "p-quiz" : "p-shop";
    const paths = cardPaths({ owner: { kind: "project", id: project }, cardId: card.id });
    const saved = at.card(paths.card);
    expect({ state: saved.state, title: saved.card.title }).toEqual({ state, title });
    const thread = at.at(`${CARDS}/${paths.thread}`);
    expect(existsSync(thread) ? parseThread(readFileSync(thread, "utf8"), card.id) : []).toHaveLength(at.fake.threads[card.id]?.length ?? 0);
  }
}

it("has files and database alike after each part of 1,000 random changes, with restarts and damage between", { timeout: 60_000 }, async () => {
  const seed = Number(process.env.CREW_FILES_SEED ?? Math.floor(Math.random() * 2 ** 31));
  const any = numbers(seed);
  const pick = <Each>(list: readonly Each[]): Each | undefined => list[any(list.length || 1)];
  const at = world();
  at.begin();
  let made = 0;
  const hex = (): string => (0x10000000 + (made += 1)).toString(16);
  const change = (): void => {
    const task = pick([...at.tasks.values()]);
    const card = pick(at.fake.open);
    const kind = any(9);
    if (!task || kind === 0) return at.save(taskOf(hex(), made, any(2) ? { project: "r-quiz" } : {}));
    switch (kind) {
      case 1:
        return at.save({ ...task, title: `Title ${any(1000)}`, updatedAt: task.updatedAt + 1 });
      case 2:
        return at.save({ ...task, status: "active", startedAt: AT, sessions: [...task.sessions, `s-${any(1000)}`] });
      case 3:
        return at.save({ ...task, status: any(2) ? "done" : "dropped", closedAt: AT + 9 });
      case 4:
        return at.save({ ...task, events: [...task.events, { at: AT, actor: "crewmate", kind: "progress", text: `Step ${any(1000)}`, data: null }] });
      case 5: {
        const to = task.project === "r-quiz" ? { project: "r-shop", key: `SHOP-${task.seq}` } : { project: "r-quiz", key: `QUIZ-${task.seq}` };
        at.save({ ...task, ...to });
        return at.cards();
      }
      case 6:
        at.fake.open.push({ ...FEE, id: `card-${task.id}-${hex()}`, taskId: task.id, body: "<p>Which?</p>", pictures: undefined } as unknown as EngineCard);
        return at.cards();
      case 7: {
        if (!card) return;
        const index = at.fake.open.indexOf(card);
        if (any(2)) {
          at.fake.open.splice(index, 1);
          at.fake.closed.push({ id: card.id, at: AT + any(1000), unheard: false, card, past: { ...FEE_PAST, title: card.title, body: card.body } });
        } else at.fake.open[index] = { ...card, title: `Card ${any(1000)}` };
        return at.cards();
      }
      default: {
        if (card) {
          at.fake.threads[card.id] = [...(at.fake.threads[card.id] ?? []), { id: any(1e6), who: "captain", text: "And?", at: AT }];
          return at.heard("inf:cards:thread", { cardId: card.id });
        }
        if (task.startedAt === undefined && !at.fake.open.some(({ taskId }) => taskId === task.id) && !at.fake.closed.some(({ card: { taskId } }) => taskId === task.id)) at.drop(task.id);
      }
    }
  };
  const damage = (): void => {
    const all = [TASKS, CARDS].flatMap((folder) => (existsSync(at.at(folder)) ? readdirSync(at.at(folder), { recursive: true, withFileTypes: true }) : [])).filter((each) => each.isFile());
    // One dropped just now keeps its record: without it its folder stays, as the test above has it.
    const isDropped = (path: string): boolean => path.startsWith(at.at(TASKS)) && !at.tasks.has(taskPlaceOf(relative(at.at(TASKS), dirname(path)))?.id ?? "");
    for (let count = 0; count < 5; count += 1) {
      const file = pick(all);
      const path = file && join(file.parentPath, file.name);
      if (!path || !existsSync(path) || isDropped(path)) continue;
      if (any(2)) rmSync(path);
      else writeFileSync(path, readFileSync(path, "utf8").slice(0, any(200)));
    }
  };
  try {
    for (let part = 0; part < 20; part += 1) {
      for (let count = 0; count < 50; count += 1) {
        change();
        if (any(10) === 0) await new Promise((resolve) => setTimeout(resolve, any(4)));
      }
      if (part % 2) {
        // Changes are saved after the last file was written: a stop in the middle of the work.
        at.stop();
        change();
        damage();
        at.begin();
      }
      await at.settled();
      compare(at);
    }
  } catch (error) {
    throw new Error(`seed ${seed} (CREW_FILES_SEED): ${String(error)}`, { cause: error });
  }
});
