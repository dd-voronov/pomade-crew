// A Group Leader's merge under a standing direction, through the backend's API: what lets it, each thing that refuses it,
// and what is left of it on the task, with the Group Leader and on its result card.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { EmitCardParams } from "pomade-kit/cards";
import type { AgentTabState, JsonValue } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import type { EmitAnswer, ReadAnswer } from "../cards/api.ts";
import type { ServedAnswer } from "../directions/api.ts";
import { RISK_DIMENSIONS } from "../process/ported/shared/risk.ts";
import type { CrewmateAnswer, TaskEvent } from "../tasks/api.ts";
import { NOW } from "../tasks/record.fixture.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { NO_LINKS } from "./cards.fixture.ts";
import { cardService } from "./cardService.ts";
import type { CrewPartsOptions } from "./crewParts.ts";
import { listPathOf } from "./directionLists.ts";
import type { PullRequests } from "./pullRequests.ts";
import { CALLER, crewOf, type TaskWorld, taskWorld } from "./tasks.fixture.ts";
import { taskService } from "./taskService.ts";

const GROUP = "g-quiz";
const LOW = Object.fromEntries(RISK_DIMENSIONS.map((name) => [name, { level: "low", why: "One label." }]));
const DOCS = "Docs only merges without asking.";
const MERGE = {
  title: "Merge the quiz timer",
  id: "timer",
  body: "<h3>Why</h3><p>Players asked for a clock.</p><h3>What changed</h3><p>A question closes after 30 seconds.</p><h3>Before</h3><p>It never closed.</p><h3>After</h3><p data-inf-no-picture>Only a log line changed.</p>",
  actions: [{ id: "merge", effect: { kind: "merge", after: "close" } }],
  risk: LOW,
  required_actions: [],
} as unknown as EmitCardParams;

const STEP = {
  id: "try-order",
  title: "Place one test order",
  target: "the live shop",
  consequence: "Only a real payment shows it.",
  whyOnlyYou: "It takes your own card",
  instructions: ["Order one roll."],
  criterion: "The order is in the list.",
  prerequisites: [],
  completion: { kind: "manual", label: "Placed" },
};

type Caller = { tabId: string; projectId: string };

async function world(over: Partial<CrewPartsOptions> = {}, risk: object | null = LOW) {
  const made: TaskWorld = await taskWorld({
    groups: [
      { id: GROUP, name: "Quiz" },
      { id: "g-shop", name: "Shop" },
    ],
    projects: [
      { id: "quizlab", name: "QuizLab", root: "quizlab", group: GROUP },
      { id: "snacks", name: "Snacks", root: "snacks", group: GROUP },
      { id: "bakery", name: "Bakery", root: "bakery", group: "g-shop" },
    ],
    sessions: ["c-1", "m-1", "m-2"].map((sessionId) => ({ agentId: "claude", sessionId })),
    apps: { "pomade-agents": { "sessions.lastMessage": () => ({ message: null }), "sessions.get": () => ({ session: { summary: { provider: "claude-code" } } }) } },
  });
  const { fake, host, workspace, files, index } = made;
  for (const id of [GROUP, "g-shop"]) fake.writeFile(`Apps/pomade-crew/groups/${id}/GROUP.md`, "");
  let clock = NOW;
  const now = (): number => (clock += 1);
  const backend = () => {
    const crew = crewOf(made, now, { gatherMs: 20, ...over });
    crew.mates.pomadeRuns("run-1");
    return crew;
  };
  const crew = backend();
  await crew.groups.follow();
  crew.mates.follow(await host.agentTabs.list());
  await host.events.subscribe("agentTab.changed", (change) => {
    crew.crewmates.tabChanged(change);
    crew.states.tabChanged(change);
    crew.turns.tabChanged(change);
    crew.mates.tabChanged(change);
  });
  const call = async <Answer>(method: string, request: object): Promise<Answer> => {
    const agentTabs = () => host.agentTabs;
    const handlers = {
      ...crew.directionMethods,
      ...cardService({ store: crew.cards, workspace, agentTabs, delivery: { deliverAnswer: () => {}, of: () => null }, tasks: crew.cardTasks, links: NO_LINKS, changed: () => {}, say: () => {}, now }),
      ...taskService({ ...made, ...crew, answered: (_caller, _tabs, answer) => Promise.resolve(answer), agentTabs, now }),
    };
    const handler = handlers[method];
    if (!handler) throw new Error(method);
    return (await handler(request as JsonValue, { from: APP_ID })) as Answer;
  };
  /** The leader of a group, at rest after the Owner's first message. */
  const mateOf = async (group: string, sessionId: string): Promise<Caller> => {
    await crew.mates.send(group, "Hello.");
    await expect.poll(() => crew.mates.agentOf(group)?.tabId ?? "").not.toBe("");
    const tabId = crew.mates.agentOf(group)?.tabId ?? "";
    fake.updateAgentTab(tabId, { state: "working", sessionId });
    fake.updateAgentTab(tabId, { state: "idle" });
    await expect.poll(() => crew.mates.agentOf(group)?.sessionId).toBe(sessionId);
    return { tabId, projectId: "__workspace__" };
  };
  const mate = await mateOf(GROUP, "m-1");
  const said = (answer: CrewmateAnswer): string => (answer.status === "answered" ? answer.text : answer.status === "refused" ? `REFUSED ${answer.refusal}` : `INVALID ${answer.message}`);
  expect(await call("tasks.start", { caller: mate, params: { title: "Add a timer", goal: "A question closes.", project: "quizlab" } })).toMatchObject({ status: "started" });
  const folder = index.named("QUIZ-1")[0]?.path.replace("/task.json", "") ?? "";
  const task = (): TaskRecord => {
    const read = files.read(folder);
    if (read.status !== "ok") throw new Error(read.status);
    return read.task;
  };
  const { branch = "", worktreeDir = "", crewmate } = task();
  const crewTab: Caller = { tabId: crewmate?.tabId ?? "", projectId: "quizlab" };
  const tab = async (state: AgentTabState): Promise<void> => {
    fake.updateAgentTab(crewTab.tabId, { state });
    await new Promise((done) => setTimeout(done, 5));
  };
  fake.updateAgentTab(crewTab.tabId, { state: "working", sessionId: "c-1", cwd: join(workspace, worktreeDir) });
  await expect.poll(() => crew.crewmates.agentOf(folder)?.sessionId).toBe("c-1");
  made.commit(branch, "1111111");
  const report = async (more: Record<string, unknown> = {}): Promise<void> => {
    const params: Record<string, unknown> = { text: "The guide says it.", finished: true, ...(risk ? { risk } : {}), ...more };
    const answer = await call("tasks.report", { caller: crewTab, params: Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined)) });
    expect(answer).toMatchObject({ status: "answered" });
  };
  await report();
  await tab("idle");
  const file = (list: string | null = GROUP): string => join(workspace, listPathOf(list));
  const lines = async () => ((await call<ServedAnswer>("directions.read", { caller: mate })) as Extract<ServedAnswer, { status: "ok" }>).lines;
  const change = async (params: object): Promise<string> => said(await call("directions.change", { caller: mate, params })).match(/d:d-[0-9a-f]{8}/g)?.at(-1) ?? "none";
  return {
    ...made,
    crew,
    call,
    mate,
    mateOf,
    crewTab,
    folder,
    branch,
    worktree: join(workspace, worktreeDir),
    task,
    tab,
    report,
    lines,
    change,
    file,
    said,
    write(text: string, list: string | null = GROUP) {
      mkdirSync(dirname(file(list)), { recursive: true });
      writeFileSync(file(list), text);
    },
    history: (): TaskEvent[] => files.history(folder),
    /** The Owner's message to the Group Leader, by its id. */
    message: (text: string): string => `message:${crew.mates.messages.add(GROUP, text, now()).id}`,
    /** A line the Owner approved in a message. */
    approved(text: string, scope = "group"): Promise<string> {
      return change({ op: "add", text, scope, from: this.message(text) });
    },
    review: (act: "keep" | "dismiss" | "delete", id: string) => call("directions." + act, { groupId: GROUP, id: id.replace("d:", "") }),
    emit: (params: Partial<EmitCardParams>, caller: Caller = mate) => call<EmitAnswer>("cards.emit", { caller, cwd: workspace, params }),
    body: async (cardId: string, projectId?: string): Promise<string> => {
      const read = await call<ReadAnswer>("cards.read", { cardId, ...(projectId !== undefined ? { projectId } : {}) });
      return read.status === "ok" ? read.saved.card.body : JSON.stringify(read);
    },
    /** The crewmate's merge card goes up before its report; what it gives is the Owner's comment under it. */
    async withMergeCard(): Promise<() => Promise<void>> {
      await tab("working");
      const card = await call<EmitAnswer>("cards.emit", { caller: crewTab, cwd: workspace, params: MERGE });
      if (card.status !== "shown") throw new Error(JSON.stringify(card));
      await report();
      await tab("idle");
      return async () => expect(await call("cards.comment", { cardId: card.cardId, projectId: "quizlab", revision: 1, words: "Not yet." })).toMatchObject({ status: "sent" });
    },
    merge: async (direction: string, more: object = {}, caller: Caller = mate): Promise<string> => said(await call("tasks.settle", { caller, params: { task_id: "QUIZ-1", mode: "land", direction, ...more } })),
  };
}

type World = Awaited<ReturnType<typeof world>>;
/** Nothing went to main, and the task is at work with its crewmate. */
function untouched({ landed, task, history }: World): void {
  expect(landed).toEqual([]);
  expect(task().status).toBe("active");
  expect(history().some(({ kind }) => kind === "landed")).toBe(false);
}

describe("a merge under a standing direction", () => {
  it("lands the work with no card, and is on the task with the direction's words", async () => {
    const at = await world();
    const id = await at.approved(DOCS);
    expect(await at.merge(id)).toMatch(/^Merged QUIZ-1 "Add a timer" into main, as \w+, under d:d-\w+: "Docs only merges without asking\."\. The task is done/);
    expect(at.landed).toHaveLength(1);
    expect(at.task().status).toBe("done");
    expect(at.history().filter(({ kind }) => kind === "landed")).toEqual([expect.objectContaining({ under: { id: id.slice(2), text: DOCS } })]);
    expect(at.crew.cards.index.list({}).cards).toEqual([]);
    expect(await at.merge(id)).toContain("is closed");
    expect(at.landed).toHaveLength(1);
  });

  it("is on the Group Leader's next note, once, and stays there when the note is shown again", async () => {
    const at = await world();
    await at.merge(await at.approved(DOCS));
    const ask = await at.emit({ title: "Which colour?", body: "<p>One of two.</p>", actions: [{ id: "red", label: "Red", default: true }, { id: "blue", label: "Blue" }] });
    expect(ask.status === "shown" && (await at.body(ask.cardId))).not.toContain("Merged without asking");
    const note = await at.emit({ id: "result", title: "The guide is done", body: "<p>It says how long.</p>" });
    if (note.status !== "shown") throw new Error(JSON.stringify(note));
    const listed = await at.body(note.cardId);
    expect(listed).toContain("Merged without asking");
    expect(listed).toContain("QUIZ-1");
    expect(listed).toContain(DOCS);
    await at.emit({ id: "result", title: "The guide is done", body: "<p>It says it twice.</p>" });
    const revised = await at.body(note.cardId);
    expect(revised).toContain("It says it twice.");
    expect(revised.split("Merged without asking")).toHaveLength(2);
    const next = await at.emit({ id: "other", title: "All quiet", body: "<p>Nothing new.</p>" });
    expect(next.status === "shown" && (await at.body(next.cardId))).not.toContain("Merged without asking");
  });

  it("is on the note of the conversation after Start fresh, which may merge as the one before it did", async () => {
    const at = await world();
    const id = await at.approved(DOCS);
    expect(await at.merge(id)).toMatch(/^Merged/);
    expect(await at.crew.mates.startFresh(GROUP)).toEqual({ status: "done" });
    await at.crew.mates.send(GROUP, "What is next?");
    await expect.poll(() => at.crew.mates.agentOf(GROUP)?.tabId ?? at.mate.tabId).not.toBe(at.mate.tabId);
    const next: Caller = { tabId: at.crew.mates.agentOf(GROUP)?.tabId ?? "", projectId: "__workspace__" };
    at.fake.updateAgentTab(next.tabId, { state: "working", sessionId: "m-2" }, "first");
    await expect.poll(() => at.crew.mates.agentOf(GROUP)?.sessionId).toBe("m-2");
    const note = await at.emit({ title: "The guide is up to date", body: "<p>It is in.</p>" }, next);
    if (note.status !== "shown") throw new Error(JSON.stringify(note));
    expect(await at.body(note.cardId)).toContain("Merged without asking");
    // The one that ended is no Group Leader any more, and the next one is.
    expect(await at.merge(id, {}, at.mate)).toMatch(/^REFUSED/);
    expect(await at.merge(id, {}, next)).toMatch(/^REFUSED Nothing was merged\. QUIZ-1 .* is closed\./);
  });

  it("takes the open merge card away with it", async () => {
    const at = await world();
    await at.tab("working");
    expect(await at.emit(MERGE, at.crewTab)).toMatchObject({ status: "shown" });
    await at.report({ risk: undefined });
    await at.tab("idle");
    expect(await at.merge(await at.approved("Merge when low on everything."))).toMatch(/^Merged/);
    expect(at.crew.cards.index.list({ state: "open" }).cards).toEqual([]);
  });

  describe("needs the Owner's approval of these very words on Crew's record", () => {
    it("and none of a new line's", async () => {
      const at = await world();
      const id = await at.change({ op: "add", text: DOCS, scope: "group", why: "They are safe." });
      expect(await at.merge(id)).toContain("is new: the captain has not approved it");
      untouched(at);
      expect(await at.review("keep", id)).toEqual({ status: "done" });
      expect(await at.merge(id)).toMatch(/^Merged/);
    });

    it("and not the file's word for it, until the Owner approves the line", async () => {
      const at = await world();
      at.write(`- ${DOCS}\n`);
      const [line] = await at.lines();
      expect(line).toMatchObject({ isNew: false });
      expect(line).not.toHaveProperty("heard");
      expect(await at.merge(`d:${line?.id ?? ""}`)).toContain("is approved in the file alone");
      untouched(at);
      await at.review("keep", line?.id ?? "");
      expect(await at.merge(`d:${line?.id ?? ""}`)).toMatch(/^Merged/);
    });

    it("also where the file takes the mark off a new line, or changes an approved one", async () => {
      const at = await world();
      const suggested = await at.change({ op: "add", text: DOCS, scope: "group", why: "They are safe." });
      at.write(readFileSync(at.file(), "utf8").replace(/(Docs only .*) \[new;.*\]$/m, "$1"));
      expect((await at.lines())[0]).toMatchObject({ id: suggested.slice(2), isNew: false });
      expect(await at.merge(suggested)).toContain("is approved in the file alone");
      const id = await at.approved("Test changes merge without asking.");
      at.write(readFileSync(at.file(), "utf8").replace("Test changes", "All changes"));
      expect(await at.merge(id)).toMatch(/^REFUSED/);
      const changed = (await at.lines()).find(({ text }) => text.startsWith("All changes"));
      expect(await at.merge(`d:${changed?.id ?? ""}`)).toContain("is approved in the file alone");
      untouched(at);
    });

    it("and not one the Owner has ended since, whatever the file says", async () => {
      const at = await world();
      const id = await at.approved(DOCS);
      const before = readFileSync(at.file(), "utf8");
      await at.review("delete", id);
      expect(await at.merge(id)).toMatch(/^REFUSED/);
      at.write(before);
      expect(await at.merge(id)).toContain("is approved in the file alone");
      untouched(at);
    });

    it("and not one that moved to another list, there again by hand", async () => {
      const at = await world();
      const id = await at.approved(DOCS);
      const before = readFileSync(at.file(), "utf8");
      const moved = await at.change({ op: "replace", id, text: DOCS, scope: "everywhere", from: at.message("For all.") });
      at.write(before);
      expect(await at.merge(id)).toContain("is approved in the file alone");
      expect(await at.merge(moved)).toMatch(/^Merged/);
    });

    it("and not one whose words the Group Leader has changed since, there again by hand", async () => {
      const at = await world();
      const id = await at.approved(DOCS);
      const before = readFileSync(at.file(), "utf8");
      const other = await at.change({ op: "replace", id, text: "Typos merge without asking.", scope: "group", from: at.message("Typos alone.") });
      expect(await at.merge(id)).toMatch(/^REFUSED/);
      at.write(before);
      expect(await at.merge(id)).toContain("is approved in the file alone");
      expect(await at.merge(other)).toMatch(/^REFUSED/);
      untouched(at);
    });

    it("and judges a line the Owner edited by its new words alone", async () => {
      const at = await world();
      const id = await at.approved("Nothing merges when anything is high.");
      const edited = await at.call<{ id: string }>("directions.edit", { groupId: GROUP, id: id.slice(2), text: "Merge without asking when low on everything.", seen: [] });
      expect(await at.merge(id)).toMatch(/^REFUSED/);
      const stricter = await at.call<{ id: string }>("directions.edit", { groupId: GROUP, id: edited.id, text: "Ask me when anything is at least low on undo.", seen: [] });
      expect(await at.merge(`d:${edited.id}`)).toMatch(/^REFUSED/);
      untouched(at);
      const last = await at.call<{ id: string }>("directions.edit", { groupId: GROUP, id: stricter.id, text: DOCS, seen: [] });
      expect(await at.merge(`d:${last.id}`)).toMatch(/^Merged/);
    });

    it("and not a line that has the id of another", async () => {
      const at = await world();
      const id = await at.approved(DOCS);
      const record = join(at.workspace, "Apps/pomade-crew/directions", `group-${GROUP}.jsonl`);
      writeFileSync(record, readFileSync(record, "utf8").replaceAll(DOCS, "Nothing merges without asking."));
      expect(await at.merge(id)).toContain("is approved in the file alone");
      untouched(at);
    });

    it("and not a line that is not there", async () => {
      const at = await world();
      await at.approved(DOCS);
      expect(await at.merge("d:d-00000000")).toMatch(/^REFUSED/);
      untouched(at);
    });

    it("up to the moment of the merge", async () => {
      const ending: { now?: () => Promise<unknown> } = {};
      const at = await world({
        beforeMerge: async () => {
          await ending.now?.();
          return { ok: true };
        },
      });
      const id = await at.approved(DOCS);
      ending.now = () => at.review("delete", id);
      expect(await at.merge(id)).toMatch(/^REFUSED Nothing was merged\./);
      untouched(at);
    });
  });

  it("holds for the projects the direction reaches", async () => {
    const at = await world();
    expect(await at.merge(await at.approved(DOCS, "snacks"))).toContain("is not for this task's project");
    untouched(at);
    expect(await at.merge(await at.approved("Guides merge without asking.", "captain"))).toMatch(/^Merged/);
  });

  describe("compares the ratings the direction names", () => {
    const { undo: _undo, ...most } = LOW;
    const LINE = "Merge without asking when low on everything.";

    it("and takes none that is missing for a low one", async () => {
      const at = await world({}, most);
      const id = await at.approved(LINE);
      expect(await at.merge(id)).toContain("needs a rating the crewmate did not give: Undo");
      untouched(at);
      await at.tab("working");
      await at.report({ risk: LOW });
      await at.tab("idle");
      expect(await at.merge(id)).toMatch(/^Merged/);
    });

    it.each([
      ["no ratings at all", null, "did not give: Blast radius, Behavior"],
      ["one too high", { ...LOW, evidence: { level: "medium", why: "One test." } }, "Evidence is rated medium"],
    ])("refuses with %s", async (_what, risk, refusal) => {
      const at = await world({}, risk);
      expect(await at.merge(await at.approved(LINE))).toContain(refusal);
      untouched(at);
    });

    it("and refuses one it cannot read", async () => {
      const at = await world();
      expect(await at.merge(await at.approved("Merge when the risk is fine."))).toContain("names ratings in words Crew does not read");
      untouched(at);
    });

    it("and takes the higher of two for the same change", async () => {
      const at = await world();
      await at.tab("working");
      await at.emit({ ...MERGE, risk: { ...LOW, undo: { level: "high", why: "Data moved." } } } as unknown as EmitCardParams, at.crewTab);
      await at.report();
      await at.tab("idle");
      expect(await at.merge(await at.approved(LINE))).toContain("Undo is rated high");
      untouched(at);
    });
  });

  it.each([
    ["a rating above its limit", "Ask when high on novelty.", { ...LOW, novelty: { level: "high", why: "A new part." } }, "Novelty is rated above that"],
    ["a rating that is missing", "Ask me when high on novelty.", { undo: { level: "low", why: "x" } }, "gave no rating for Novelty"],
    ["ratings Crew cannot read", "Ask when low on evidence.", LOW, "Crew cannot read which ratings it means"],
  ])("gives way to a direction that says to ask, with %s", async (_what, line, risk, refusal) => {
    const at = await world({}, risk);
    const id = await at.approved(DOCS);
    // Also a line nobody approved: to ask needs no permission.
    at.write(`- ${line} [new; suggested by the first mate: safer]\n`, null);
    expect(await at.merge(id)).toContain(refusal);
    untouched(at);
    at.write("- Ask when high on evidence.\n", null);
    if (risk === LOW) expect(await at.merge(id)).toMatch(/^Merged/);
  });

  describe("takes only what the crewmate reported finished", () => {
    const refusedAfter = async (what: (at: World) => Promise<unknown>, words: string | RegExp): Promise<void> => {
      const at = await world();
      const id = await at.approved(DOCS);
      await what(at);
      expect(await at.merge(id)).toMatch(words);
      untouched(at);
    };

    it("and not a branch that moved since", () => refusedAfter(({ commit, branch }) => Promise.resolve(commit(branch, "2222222")), /its branch is at 2222222/));
    it("and not from a crewmate that another agent started", () => refusedAfter(({ files, task }) => Promise.resolve(files.put({ ...task(), startedBy: { tabId: CALLER.tabId } })), /another agent started its crewmate/));
    it("and not while it is paused", () => refusedAfter(async ({ call, mate }) => expect(await call("tasks.pause", { caller: mate, task: "QUIZ-1" })).toMatchObject({ status: "paused" }), /its crewmate is paused/));
    it("and not while a text waits for it", () => refusedAfter(({ fake, crew, crewTab, folder }) => {
      fake.setAgentDraft(crewTab.tabId, true);
      crew.messages.deliver(folder, "Look again.", "again");
      return Promise.resolve();
    }, /a text is on its way to its crewmate/));
    it("and not while it is at work", () => refusedAfter(({ tab }) => tab("working"), /its crewmate is at work/));
    it("and not after a turn with no report", () => refusedAfter(async ({ tab }) => { await tab("working"); await tab("idle"); }, /worked on after it reported/));
    it("and not after a message to it", () => refusedAfter(({ files, folder }) => Promise.resolve(files.addEvent(folder, { at: NOW + 1e6, kind: "message", text: "Wait." })), /was told something after it reported/));
    it("and not a report that is no finish", () => refusedAfter(async ({ tab, report }) => { await tab("working"); await report({ finished: undefined, risk: undefined }); await tab("idle"); }, /has not reported it finished/));
    it("and not one that waits for something", () => refusedAfter(async ({ tab, report }) => { await tab("working"); await report({ needs_firstmate: "Which colour?" }); await tab("idle"); }, /says that it waits for something|has not reported/));
    it("and not while a card of its asks the Owner", () =>
      refusedAfter(async ({ tab, emit, crewTab, report }) => {
        await tab("working");
        expect(await emit({ title: "Which colour?", body: "<p>One of two.</p>", actions: [{ id: "red", label: "Red", default: true }, { id: "blue", label: "Blue" }] }, crewTab)).toMatchObject({ status: "shown" });
        await report();
        await tab("idle");
      }, /waits for the captain's choice/));
    it("and not after the Owner wrote on its card", () =>
      refusedAfter(async (at) => {
        await at.tab("working");
        const card = await at.emit(MERGE, at.crewTab);
        await at.report();
        await at.tab("idle");
        if (card.status !== "shown") throw new Error(JSON.stringify(card));
        at.crew.cards.files.addMessage({ owner: { kind: "project", id: "quizlab" }, cardId: card.cardId }, { who: "captain", text: "Not yet.", at: NOW + 1e6 });
      }, /the captain answered or wrote on its card/));
    it("and not after a comment of the Owner's under a card that stays open", async () => {
      const at = await world();
      const id = await at.approved(DOCS);
      const comment = await at.withMergeCard();
      await comment();
      expect(await at.merge(id)).toContain('the captain answered or wrote on its card "Merge the quiz timer" after the last report');
      untouched(at);
    });
    it("and not after one that comes while the merge is on its way", async () => {
      const coming: { now?: () => Promise<void> } = {};
      const at = await world({
        beforeMerge: async () => {
          await coming.now?.();
          return { ok: true };
        },
      });
      const id = await at.approved(DOCS);
      coming.now = await at.withMergeCard();
      expect(await at.merge(id)).toMatch(/^REFUSED Nothing was merged\.[\s\S]*The captain answered or wrote on its card/);
      untouched(at);
    });
    it("and not past steps that are the Owner's", () =>
      refusedAfter(async (at) => {
        await at.tab("working");
        const card = await at.emit({ ...MERGE, required_actions: [STEP] } as unknown as EmitCardParams, at.crewTab);
        expect(card).toMatchObject({ status: "shown" });
        await at.report();
        await at.tab("idle");
      }, /names steps that only the captain can take/));
  });

  it("is refused wherever its card would be", async () => {
    const at = await world();
    const id = await at.approved(DOCS);
    at.dirty.set(at.worktree, 1);
    expect(await at.merge(id)).toMatch(/a merge card of this version is refused[\s\S]*not committed/);
    untouched(at);
  });

  it("is refused with changes that are not committed under a card that is up", async () => {
    const at = await world();
    const id = await at.approved(DOCS);
    await at.tab("working");
    expect(await at.emit(MERGE, at.crewTab)).toMatchObject({ status: "shown" });
    await at.report();
    await at.tab("idle");
    at.dirty.set(at.worktree, 1);
    expect(await at.merge(id)).toMatch(/^REFUSED Nothing was merged\.[\s\S]*cannot merge under this direction/);
    untouched(at);
  });

  it("is a Group Leader's own, for its own group", async () => {
    const at = await world();
    const id = await at.approved(DOCS);
    expect(await at.merge(id, {}, at.crewTab)).toMatch(/^REFUSED Nothing was changed\. Tasks are the first mate's/);
    expect(await at.merge(id, {}, CALLER)).toContain("Only a group's first mate merges under a standing direction");
    expect(await at.merge(id, {}, await at.mateOf("g-shop", "m-2"))).toContain("is not of your group");
    expect(await at.merge(id, { mode: "done" })).toContain("direction goes with merge-pr or land");
    expect(at.said(await at.call("tasks.settle", { caller: at.mate, params: { task_id: "QUIZ-1", mode: "land" } }))).toContain("is not yours to do");
    untouched(at);
  });

  it("that git refuses leaves main as it was, and the crewmate comes back with the reason", async () => {
    const at = await world({ beforeMerge: () => Promise.resolve({ ok: false, waits: false, reason: "The files were not there." }) });
    expect(await at.merge(await at.approved(DOCS))).toMatch(/^REFUSED Nothing was merged\. QUIZ-1 "Add a timer": The files were not there\./);
    untouched(at);
    expect(at.crew.messages.of(at.folder)).toMatchObject({ status: "waiting" });
    expect(readFileSync(join(at.state, "messages", `${at.folder}.json`), "utf8")).toContain("under a standing direction");
  });

  it("that has to wait is told to the Group Leader when it is over, and is on its next note only then", async () => {
    let may = false;
    const at = await world({ landWaitMs: 50, beforeMerge: () => Promise.resolve(may ? { ok: true } : { ok: false, waits: true, reason: "The disk is away." }) });
    expect(await at.merge(await at.approved(DOCS))).toContain("is on its way and waits: The disk is away. You hear when it is over.");
    untouched(at);
    const early = await at.emit({ id: "early", title: "All quiet", body: "<p>Nothing new.</p>" });
    expect(early.status === "shown" && (await at.body(early.cardId))).not.toContain("Merged without asking");
    may = true;
    at.crew.landings.tryAll();
    await at.crew.landings.settled();
    expect(at.landed).toHaveLength(1);
    const toMate = (): string => at.fake.sentAgentTexts.filter(({ tabId }) => tabId === at.mate.tabId).map(({ text }) => text).join("\n");
    await expect.poll(toMate).toContain("You merged it under the standing direction");
    const note = await at.emit({ id: "result", title: "Done", body: "<p>Done.</p>" });
    expect(note.status === "shown" && (await at.body(note.cardId))).toContain(DOCS);
  });

  it("lands a pull request as its card's Merge does, and leaves one the account may not merge", async () => {
    const did: string[] = [];
    const done = (what: string) => (): Promise<{ ok: true }> => {
      did.push(what);
      return Promise.resolve({ ok: true });
    };
    const pulls = (maintainer?: string): PullRequests => ({
      ready: () => Promise.resolve({ ok: true }),
      publish: async ({ message }) => ({ ok: true, pullRequest: { number: 7, url: "https://github.com/nora/quizlab/pull/7" }, pushed: "9999999", message: await message("0000000"), ...(maintainer !== undefined ? { maintainer } : {}) }),
      merge: ({ version, offer }) => {
        did.push(`merge ${version} as ${offer?.pushed ?? ""}`);
        return Promise.resolve({ ok: true, commit: "5555555" });
      },
      leave: done("leave"),
      mayDrop: done("mayDrop"),
      drop: done("drop"),
      isSent: () => Promise.resolve(true),
      forget: () => done("forget")().then(() => undefined),
      renew: done("renew"),
    });
    const kept = await world({ pullRequests: pulls("liam/quizlab") });
    kept.files.put({ ...kept.task(), delivery: "direct-pr" });
    expect(await kept.merge(await kept.approved(DOCS))).toContain("its maintainer decides");
    untouched(kept);
    expect(did).toEqual([]);

    const at = await world({ pullRequests: pulls() });
    at.files.put({ ...at.task(), delivery: "direct-pr" });
    expect(await at.merge(await at.approved(DOCS))).toContain("with pull request #7 on GitHub, as 5555555");
    expect(did).toEqual(["merge 1111111 as 9999999", "leave"]);
    expect(at.task()).toMatchObject({ status: "done", pullRequest: { number: 7 } });
  });
});
