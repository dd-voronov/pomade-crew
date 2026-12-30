// The Group Leader's screen over a scripted Crew: every state a crewmate can be in, and the Group Leader itself, which this
// repo's backend may not have. It answers in the types of Crew's API, so a change of a shape breaks the build here.

import type { FrameLocator, Page } from "@playwright/test";
import { answerCard, type CardAnswered, cardIndexEntry, createCard, type EmitCardParams, type SavedCard } from "pomade-kit/cards";
import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { serveFrameRelay } from "pomade-kit/fake-host/node";
import type { ProjectIcon } from "pomade-kit/protocol";
import { type ApiHandler, connect, type JsonValue } from "pomade-kit/sdk";

import manifest from "../../app/manifest.json" with { type: "json" };
import type { CardFileLink, CardList, CardRow, FileAnswer, ReadAnswer } from "../../src/cards/api";
import { shownKind } from "../../src/cards/shownKind";
import type { DirectionsAnswer } from "../../src/directions/api";
import { type DocumentAnswer, type Group, type GroupAccessAnswer, type GroupList, type GroupProject, GROUPS_CHANGED, type ProjectAccess, type SetAccessRequest, type WriteDocumentRequest } from "../../src/groups/api";
import { type ContinueAllAnswer, type ContinueAnswer, type CrewmateNow, type PauseAnswer, type PlanItem, type StopAnswer, type TaskEvent, type TaskList, type TaskReadAnswer, TASKS_CHANGED } from "../../src/tasks/api";
import type { HeldState } from "../../src/tasks/held";
import type { TaskRecord } from "../../src/tasks/record";
import type { TaskTimes } from "../../src/tasks/times";
import type { MateAnswer, MateSend } from "../../src/mates/api";
import { stageClock } from "./clock";
import { APP_PORT } from "./ports";
import { type ScreenPlace, screenPlace } from "./screenPlace";
import { telling } from "./telling";

const MINUTE = 60_000;
const ago = (count: number): number => Date.now() - count * MINUTE;
const minutes = (count: number): number => count * MINUTE;

const GROUP = "g-pomade";
const PROJECTS = [
  { id: "pomade", name: "Pomade", root: "Projects/pomade", group: GROUP },
  { id: "crew", name: "Pm-Crew", root: "Projects/crew", group: GROUP },
  { id: "runner", name: "Pm-Runner", root: "Projects/runner", group: GROUP },
  { id: "agents", name: "Pm-Agents", root: "Projects/agents", group: GROUP },
  { id: "planner", name: "Pm-Planner", root: "Projects/planner", group: GROUP },
];

const refOf = ({ id, name, root }: GroupProject): GroupProject => ({ id, name, root });

export type StageTask = {
  projectId: string;
  task: TaskRecord;
  /** Undefined for one that has not started. */
  crewmate?: CrewmateNow;
  held?: HeldState;
  queued?: string;
  history: TaskEvent[];
  times: TaskTimes;
  session: { used: number; window: number; costUsd: number; model: string; effort: string };
  /** What a Stop answers in place of ending the session. */
  stays?: Extract<StopAnswer, { status: "refused" }>;
};

type TaskSketch = {
  key: string;
  title: string;
  projectId: string;
  /** Undefined for one that has not started. */
  now?: CrewmateNow;
  held?: HeldState;
  /** What has its project's folder. */
  queued?: string;
  waitsOn?: string[];
  says: string;
  plan: [string, PlanItem["state"]][];
  level: NonNullable<TaskRecord["level"]>;
  model: "opus" | "sonnet";
  asked: string;
  context: number;
  cost: number;
  /** Minutes: worked, waited for the Owner, reviewed, since the start. */
  took: [number, number, number, number];
};

function taskOf(sketch: TaskSketch, index: number): StageTask {
  const { key, title, projectId, now, held, queued, waitsOn, says, plan, level, model, asked, context, cost, took } = sketch;
  const [working, waiting, reviewing, turnaround] = took.map(minutes) as [number, number, number, number];
  const startedAt = ago(took[3]);
  return {
    projectId,
    task: {
      id: `t-${key.toLowerCase()}`,
      key,
      title,
      format: 1,
      seq: Number(key.slice(key.indexOf("-") + 1)),
      projectId,
      groupId: GROUP,
      rigor: "standard",
      delivery: "local-only",
      status: now === undefined ? "open" : "active",
      ...(waitsOn ? { waitsOn, startPolicy: "when-ready" as const } : {}),
      intent: { goal: title, userWords: asked },
      level,
      model,
      effort: model === "opus" ? "medium" : "high",
      ...(now === undefined ? {} : { crewmate: { agentId: "claude", tabId: `tab-${key.toLowerCase()}`, sessionId: `s-${key.toLowerCase()}` } }),
      createdAt: index,
      updatedAt: index,
    },
    ...(now === undefined ? {} : { crewmate: now }),
    ...(held === undefined ? {} : { held }),
    ...(queued === undefined ? {} : { queued }),
    history:
      now === undefined
        ? [{ at: startedAt, kind: "created" }]
        : [
            { at: startedAt, kind: "started", agentId: "claude", tabId: `tab-${key.toLowerCase()}` },
            { at: startedAt + MINUTE, kind: "progress", text: says, plan: plan.map(([label, state]) => ({ label, short: label, state })) },
          ],
    times: { startedAt, closedAt: null, turnaround, parts: { working, paused: 0, waiting, stopped: 0, idle: turnaround - working - waiting }, unrecorded: 0, reviewing },
    session: { used: context * 2000, window: 200_000, costUsd: cost, model: model === "opus" ? "claude-opus-5-6" : "claude-sonnet-5-6", effort: model === "opus" ? "medium" : "high" },
  };
}

const tasksAtWork = (): StageTask[] =>
  (
    [
      { key: "CREW-12", title: "Comments on a card", projectId: "crew", now: "working", says: "writing the tests", plan: [["Read the card code", "done"], ["Build the note box", "done"], ["Write the tests", "current"], ["Update the docs", "next"]], level: "high", model: "opus", asked: "let me comment on a part of a card", context: 71, cost: 6.4, took: [72, 8, 2, 140] },
      { key: "AGNT-31", title: "Limits on the roster page", projectId: "agents", now: "idle", says: "asks how the page should show limits", plan: [["Read the page", "done"], ["Build the first option", "done"], ["Your choice", "current"], ["Finish and test", "next"]], level: "medium", model: "opus", asked: "add limits to the roster page", context: 38, cost: 2.15, took: [24, 41, 3, 65] },
      { key: "POM-399", title: "Interrupt call for agents", projectId: "pomade", now: "working", says: "reading the code", plan: [["Read the code", "current"], ["Add the call", "next"], ["Test it in a terminal", "next"]], level: "high", model: "opus", asked: "add the interrupt now", context: 18, cost: 0.9, took: [11, 0, 0, 11] },
      { key: "RUN-8", title: "Retry a failed job once", projectId: "runner", now: "idle", says: "waits for your approval", plan: [["Add the retry field", "done"], ["Show both attempts", "done"], ["Test", "done"]], level: "medium", model: "sonnet", asked: "let Runner retry a failed job once", context: 44, cost: 1.8, took: [36, 18, 0, 60] },
      { key: "CREW-13", title: "Read the roster from Crew", projectId: "crew", now: "idle", held: "paused", says: "stopped after changing 4 files", plan: [["Ask Agents for the roster", "done"], ["Show it", "current"], ["Test", "next"]], level: "medium", model: "opus", asked: "Crew should show which agents have room", context: 52, cost: 3.3, took: [48, 0, 0, 100] },
      { key: "PLAN-2", title: "Week view loads slowly", projectId: "pomade", now: "closed", held: "broken", says: "the session ended with an error", plan: [["Measure it", "current"], ["Fix it", "next"]], level: "low", model: "sonnet", asked: "the week view is slow, look why", context: 9, cost: 0.25, took: [4, 0, 0, 25] },
    ] satisfies TaskSketch[]
  ).map(taskOf);

/** One waits for a project's folder, one for another task. */
const tasksInQueue = (): StageTask[] =>
  (
    [
      { key: "PLAN-3", title: "Print the week", projectId: "planner", queued: 'PLAN-2 "Week view loads slowly" has the project\'s folder until its task closes or its crewmate is stopped.', says: "", plan: [], level: "low", model: "sonnet", asked: "let me print the week", context: 0, cost: 0, took: [0, 0, 0, 0] },
      { key: "RUN-9", title: "Show both attempts in the notice", projectId: "runner", waitsOn: ["t-run-8"], says: "", plan: [], level: "low", model: "sonnet", asked: "say in the notice that it ran twice", context: 0, cost: 0, took: [0, 0, 0, 0] },
    ] satisfies TaskSketch[]
  ).map((sketch, at) => taskOf(sketch, 100 + at));

/** What Crew found for the names on the cards. The last one is gone since. */
const LINKS: CardFileLink[] = [
  { name: "limits.md", paths: ["Projects/agents/docs/limits.md"] },
  { name: "README.md", paths: ["Projects/agents/README.md", "Projects/agents/docs/README.md"] },
  { name: "roster-notes.pdf", paths: ["Projects/agents/docs/roster-notes.pdf"] },
];
const FILES = LINKS.slice(0, 2).flatMap(({ paths }) => paths);

const FILE_TEXT = `# Limits on the roster page

Each agent's row gets one number: how much of its limit is used today.

- The number comes from the same reading as the panel's bar.
- A row without a reading shows a dash, and no zero.
- Above 85 % the number is red.

## Not in this step

A page of its own for the limits, and a limit for each project.
`;

export type CardSketch = { key: string; projectId: string; time: number; params: EmitCardParams; pressed?: string };

const low = (why: string) => ({ level: "low" as const, why });
export const RISK: NonNullable<EmitCardParams["risk"]> = {
  blast: low("One field of the job file and its reader."),
  behavior: low("Off by default, so today's jobs run as they did."),
  undo: low("A plain revert; an unknown field is ignored."),
  evidence: { level: "medium", why: "Tests pass; a job that failed because the laptop slept was not tried." },
  sensitivity: low("Touches no data of a person."),
  novelty: low("Follows the pattern of the notice field."),
  deps: low("No new packages."),
};

const CARDS = (): CardSketch[] => [
  {
    key: "AGNT-31",
    projectId: "agents",
    time: ago(40),
    params: {
      id: "limits",
      title: "How should the roster page show limits?",
      body: `<p>The page needs one line for the limits. I built the first option so you can see it.</p>
<fieldset data-inf-options-only><legend>Which one?</legend><label><input type="radio" name="o" value="bar" data-inf-recommended required> A bar above the sessions, as in the picture</label>
<label><input type="radio" name="o" value="number"> A number in each agent's row</label></fieldset>
<h3>What it touches</h3><p>Only the roster page. The design is in <code>limits.md</code>, the older notes are in <code>roster-notes.pdf</code>, and <code>README.md</code> says how to run it.</p>
<h3>Decided for you by the Group Leader</h3><ul><li>Percent, not tokens: your words in the first message.</li></ul>`,
      actions: [
        { id: "choose", label: "Choose", default: true },
        { id: "later", label: "Not now" },
      ],
    },
  },
  {
    key: "RUN-8",
    projectId: "runner",
    time: ago(60),
    params: {
      id: "retry",
      title: "Runner retries a failed job once",
      body: `<h3>Why</h3><p>A failed job runs again after one minute, once. A second failure stays failed and raises a notice.</p>
<h3>What changed</h3><ul><li>A retry field in the job file, off by default.</li><li>The run history shows both attempts.</li></ul>
<h3>Before</h3><p>A failed job stayed failed until someone ran it by hand.</p><h3>After</h3><p data-inf-no-picture>It runs once more by itself.</p>
<h3>What I checked</h3><ul><li>41 unit tests and 3 screen tests pass.</li><li><strong>Not checked:</strong> a job that fails because the laptop slept.</li></ul>
<details><summary>How to take it back</summary><p>Revert the merge.</p></details>`,
      actions: [
        { id: "merge", label: "Merge", default: true, effect: { kind: "merge", after: "close" } },
      ],
      risk: RISK,
      required_actions: [],
    },
  },
  {
    key: "CREW-13",
    projectId: "crew",
    time: ago(80),
    params: {
      id: "columns",
      title: "Which columns does the roster table keep?",
      body: "<p>Five columns do not fit beside the side panel.</p>",
      actions: [
        { id: "three", label: "Keep three", default: true },
        { id: "five", label: "Keep all five" },
      ],
    },
  },
  { key: "CREW-12", projectId: "crew", time: ago(100), params: { id: "notices", title: "Follow-up filed: notices without a project", body: "<p>While testing I saw that a notice without a project opens the Workspace. It is outside my task, so I filed it as a task nobody has started.</p>" } },
  { key: "CREW-12", projectId: "crew", time: ago(120), params: { id: "pictures", title: "Cards keep their pictures", body: "<p>A picture in a card is copied when the card is made.</p>", actions: [{ id: "good", label: "Good", default: true }, { id: "no", label: "Not so" }] }, pressed: "good" },
  { key: "AGNT-31", projectId: "agents", time: ago(125), params: { id: "tabs", title: "One tab or two for limits?", body: "<p>Limits could have a tab of their own.</p>", actions: [{ id: "one", label: "One tab", default: true }, { id: "two", label: "Two tabs" }] }, pressed: "one" },
];

const GROUP_MD = `## What this group is for

Pomade and its apps. They share one kit, one look and one way of working.

## How the projects depend on each other

Every app is built on \`pomade-kit\`. Crew also needs Agents for the roster and the limits.

## Agreed for all of them

- Apps pick up a kit release when they need it.
`;

type StageCard = { projectId: string; saved: SavedCard };

function cardOf({ key, projectId, time, params, pressed }: CardSketch): StageCard {
  const taskId = `t-${key.toLowerCase()}`;
  const made = createCard({ params, writer: { role: "crewmate", session: `s-${key.toLowerCase()}`, scope: key.toLowerCase(), taskId, meta: key }, owner: { kind: "project", id: projectId }, now: time, newId: params.id ?? key, facts: { ownCopy: true } });
  if (!made.ok) throw new Error(made.refusal);
  if (made.kind !== "card") throw new Error("a reply, not a card");
  if (pressed === undefined) return { projectId, saved: made.saved };
  const done = answerCard(made.saved, { button: pressed, revision: 1, at: time + MINUTE });
  if (!done.ok) throw new Error(done.message);
  return { projectId, saved: done.saved };
}

const rowOf = ({ projectId, saved }: StageCard): CardRow => {
  const entry = cardIndexEntry(saved);
  return { ...entry, owner: saved.owner, path: `project-${projectId}/${entry.cardId}.card.json`, status: "ok", kind: shownKind(saved.card) };
};

/** An answer as it goes over the wire: what is undefined is left out. */
const sent = (answer: unknown): JsonValue => JSON.parse(JSON.stringify(answer)) as JsonValue;

export type MateStage = {
  page: Page;
  fake: FakeHost;
  screen: FrameLocator;
  place: ScreenPlace;
  tasks: StageTask[];
  /** Each call of a method that changes something, in order. */
  asked: { method: string; params: unknown }[];
  /** What the scripted Crew has changes from now on; the screen is told. */
  tell(): void;
  /** One of Crew's events, as its backend publishes it. */
  publish(event: string, payload: JsonValue): Promise<void>;
};

export type StageOptions = {
  /** The Group Leader waits at a prompt, so nothing can be typed to it. */
  prompted?: boolean;
  /** Two more tasks that have not started. */
  queue?: boolean;
  /** As after a start of Pomade that cut the crew off. */
  restarted?: boolean;
  /** That restart cut the Group Leader off too, or it alone. */
  mateCutOff?: "too" | "alone";
  empty?: boolean;
  /** Cards beside the usual ones; the newest is the first in the list. */
  more?: readonly CardSketch[];
  /** By the project's id. */
  icons?: Readonly<Record<string, ProjectIcon>>;
  /** What else the scripted Crew answers, or answers otherwise. */
  api?: Readonly<Record<string, ApiHandler>>;
};

/** Puts the screen in Pomade's full-screen place, over the window with a tab of Crew's. */
export async function withMateStage(page: Page, { prompted = false, queue = false, restarted = false, mateCutOff, empty = false, more = [], icons = {}, api: given = {} }: StageOptions, use: (stage: MateStage) => Promise<void>): Promise<void> {
  const tasks = empty ? [] : [...tasksAtWork(), ...(queue ? tasksInQueue() : [])];
  if (restarted && mateCutOff !== "alone") for (const task of tasks) if (task.crewmate === "working") Object.assign(task, { crewmate: "closed", held: "cut-off" });
  const cards = empty ? [] : [...more, ...CARDS()].map(cardOf);
  const asked: MateStage["asked"] = [];
  const access = new Map<string, ProjectAccess>(PROJECTS.map(({ id }) => [id, id === "planner" ? { access: "read-only", worksIn: "folder", noGit: "It is in no git repository." } : { access: "open", worksIn: "worktree" }]));
  let document = { text: GROUP_MD, version: "v1" };
  let versions = 1;
  const write = (text: string): void => void (document = { text, version: `v${(versions += 1)}` });
  const mate: MateAnswer = {
    ...(mateCutOff ? { cutOff: true } : {}),
    tabId: "tab-mate",
    doing: mateCutOff ? "cut off when Pomade quit" : prompted ? "waits for you in its terminal" : empty ? "ready, nothing started" : restarted ? "idle" : "watching the crew",
    exchange: empty
      ? []
      : [
          { who: "you", text: "add limits to the roster page and let Runner retry a failed job once" },
          { who: "mate", text: "Two crewmates started, in Pm-Agents and Pm-Runner. Both have cards for you." },
        ],
  };
  const findTask = (params: unknown): StageTask | undefined => tasks.find(({ task }) => task.id === (params as { task: string }).task);
  const projectsOf = (ids: readonly string[]): GroupAccessAnswer => ({
    status: "ok",
    projects: PROJECTS.filter(({ id }) => ids.includes(id)).map((project) => ({ ...refOf(project), ...(access.get(project.id) ?? { access: "read-only", worksIn: "folder" }) })),
  });
  const documentAnswer = (status: "ok" | "changed"): DocumentAnswer => ({ status, path: `Apps/pomade-crew/groups/${GROUP}/GROUP.md`, ...document });
  /** Answers a call that changes something: it is kept in `asked`, and the screen is told. */
  const does = <Answer>(method: string, change: (params: never) => Answer): [string, ApiHandler] => [
    method,
    (params) => {
      asked.push({ method, params });
      const answer = change(params as never);
      tell();
      return sent(answer);
    },
  ];
  const goOn = (task: StageTask): void => {
    delete task.held;
    task.crewmate = "working";
  };
  const heldOf = ({ held, queued, crewmate }: StageTask) => ({ ...(crewmate ? { crewmate } : {}), ...(held ? { held: { state: held, since: ago(5) } } : {}), ...(queued === undefined ? {} : { queued }) });
  const api: Record<string, ApiHandler> = {
    ...stageClock().handlers,
    "groups.list": () => sent({ groups: [{ id: GROUP, name: "Pomade", projects: PROJECTS.map(refOf) } satisfies Group], ungrouped: [] } satisfies GroupList),
    "groups.access": () => sent(projectsOf(PROJECTS.map(({ id }) => id))),
    "groups.document": () => sent(documentAnswer("ok")),
    "directions.list": () => sent({ status: "ok", lines: [], newCount: 0, files: { everywhere: "", group: "" } } satisfies DirectionsAnswer),
    "tasks.list": (params) => {
      const { state } = params as { state: string };
      const found = tasks.filter(({ task }) => task.status === state);
      const answer: TaskList = {
        count: found.length,
        tasks: found.map((each) => {
          const { id, key, projectId, title, status, createdAt, updatedAt, crewmate } = each.task;
          return {
            path: `project-${projectId}/${key}-${id}/task.json`,
            key,
            id,
            projectId,
            status: "ok",
            title,
            goal: title,
            state: status,
            ticket: null,
            groupId: GROUP,
            agentId: crewmate?.agentId ?? null,
            tabId: crewmate?.tabId ?? null,
            sessionId: crewmate?.sessionId ?? null,
            starterTabId: null,
            starterSessionId: null,
            branch: null,
            createdAt,
            updatedAt,
            closedAt: null,
            ...heldOf(each),
          };
        }),
      };
      return sent(answer);
    },
    "tasks.read": (params) => {
      const found = findTask(params);
      const answer: TaskReadAnswer = found
        ? { status: "ok", task: found.task, folder: `/ws/Apps/pomade-crew/tasks/${found.task.key}`, history: found.history, times: found.crewmate ? found.times : null, delivery: null, ...heldOf(found) }
        : { status: "missing" };
      return sent(answer);
    },
    ...Object.fromEntries([
      does("groups.setAccess", ({ projectId, access: next }: SetAccessRequest): GroupAccessAnswer => {
        const now = access.get(projectId);
        if (now) access.set(projectId, { ...now, access: next });
        return projectsOf([projectId]);
      }),
      does("groups.writeDocument", ({ text, version }: WriteDocumentRequest): DocumentAnswer => {
        if (version !== document.version) return documentAnswer("changed");
        write(text);
        return documentAnswer("ok");
      }),
      does("tasks.stop", (params: unknown): StopAnswer => {
        const found = findTask(params);
        if (!found) return { status: "missing" };
        if (found.stays) {
          if (found.stays.paused) Object.assign(found, { crewmate: "idle", held: "paused" });
          return found.stays;
        }
        Object.assign(found, { crewmate: "closed", held: "stopped" });
        found.history.push({ at: Date.now(), kind: "stopped" });
        return { status: "stopped", key: found.task.key, already: false };
      }),
      does("tasks.pause", (params: unknown): PauseAnswer => {
        const found = findTask(params);
        if (!found) return { status: "missing" };
        found.held = "pausing";
        return { status: "pausing", key: found.task.key };
      }),
      does("tasks.continue", (params: unknown): ContinueAnswer => {
        const found = findTask(params);
        if (!found) return { status: "missing" };
        goOn(found);
        return { status: "sent-on", key: found.task.key };
      }),
      does("tasks.continueAll", (): ContinueAllAnswer => {
        const cut = tasks.filter(({ held }) => held === "cut-off");
        cut.forEach(goOn);
        delete mate.cutOff;
        if (mateCutOff) mate.doing = "working";
        return { status: "done", sentOn: cut.map(({ task }) => task.key), left: [] };
      }),
    ]),
    "mates.read": () => sent(mate),
    ...Object.fromEntries([
      does("mates.send", ({ text }: { text: string }): MateSend => {
        mate.exchange.push({ who: "you", text, ...(prompted ? { waits: "The Group Leader waits for you in its terminal." } : {}) });
        return { status: "done" };
      }),
    ]),
    "cards.list": (params) => {
      const { projectId } = params as { projectId?: string };
      const rows = cards.filter((card) => projectId === undefined || card.projectId === projectId).map(rowOf);
      return sent({ count: rows.length, cards: rows } satisfies CardList);
    },
    "cards.read": (params) => {
      const found = cards.find(({ saved }) => saved.card.id === (params as { cardId: string }).cardId);
      if (!found) return { status: "missing" };
      const answer: ReadAnswer = {
        status: "ok",
        saved: found.saved,
        thread: [],
        agent: null,
        pictures: [],
        links: found.projectId === "agents" ? LINKS : [],
        delivery: null,
        landing: null,
        leftOut: [],
        pullRequest: null,
        openAgent: { possible: true },
        agentWorks: false,
        times: { raisedAt: cardIndexEntry(found.saved).createdAt, firstShownAt: null, answeredAt: cardIndexEntry(found.saved).closedAt, reviewing: 0, whole: true },
      };
      return sent(answer);
    },
    "cards.file": (params) => {
      const { link, at } = params as { link: number; at: number };
      const path = LINKS[link]?.paths[at] ?? "";
      return sent((FILES.includes(path) ? { status: "ok", path, projectId: "agents" } : { status: "missing" }) satisfies FileAnswer);
    },
    "cards.answer": (params) => {
      const request = params as { cardId: string; revision: number; button: string; answers?: CardAnswered["answers"] };
      const found = cards.find(({ saved }) => saved.card.id === request.cardId);
      if (!found) return { status: "missing" };
      const done = answerCard(found.saved, { button: request.button, revision: request.revision, at: Date.now(), ...(request.answers ? { answers: request.answers } : {}) });
      if (!done.ok) return { status: "refused", reason: done.message };
      found.saved = done.saved;
      return sent({ status: "answered", saved: done.saved });
    },
    "cards.review": (params) => {
      asked.push({ method: "cards.review", params });
      return { status: "kept" };
    },
    "firstMate.looked": () => null,
    ...given,
  };
  const fake = createFakeHost({
    manifest: { ...manifest, api: [...new Set([...manifest.api, ...Object.keys(api)])] },
    projects: PROJECTS.map((project) => ({ ...project, icon: icons[project.id] ?? null })),
    files: Object.fromEntries(FILES.map((path) => [path, FILE_TEXT])),
    groups: [{ id: GROUP, name: "Pomade" }],
    agentTabs: [
      { tabId: "tab-mate", projectId: "pomade", agentId: "claude", title: "Group Leader" },
      ...tasks.filter(({ crewmate }) => crewmate !== undefined && crewmate !== "closed").map(({ task, projectId }) => ({ tabId: task.crewmate?.tabId ?? "", sessionId: task.crewmate?.sessionId ?? null, projectId, agentId: "claude", title: `${task.key} ${task.title}` })),
    ],
    apps: {
      "pomade-agents": {
        "sessions.get": (params) => {
          const found = tasks.find(({ task }) => task.crewmate?.sessionId === (params as { id: string }).id);
          if (!found) return { session: null };
          const { used, window, costUsd, model, effort } = found.session;
          return { session: { summary: { context: { used, window }, costUsd, model, effort } } };
        },
      },
    },
  });
  const backend = await connect({ transport: fake.transport });
  if (backend.status !== "connected") throw new Error(backend.status);
  await backend.host.api.serve(api);
  const events = telling(backend.host);
  const tell = (): void => {
    events.tell(TASKS_CHANGED, { tasks: [] });
    events.tell(GROUPS_CHANGED);
  };
  fake.openAppTab({ route: "settings" });
  const relay = await serveFrameRelay(fake, { app: `http://localhost:${APP_PORT}/` });
  try {
    await page.goto(relay.url);
    const place = await screenPlace(page, fake);
    await use({ page, fake, screen: await place.open(GROUP), place, tasks, asked, tell, publish: (event, payload) => backend.host.events.publish(event, payload) });
  } finally {
    events.over();
    backend.host.close();
    await relay.close();
  }
}
