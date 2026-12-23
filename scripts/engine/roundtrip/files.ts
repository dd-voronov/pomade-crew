// One group's work from the Owner's words to a merge, in the box, with what Crew writes and reports of it: the files of
// its task and cards against the engine that ran, and its sessions as the Agents app gets them, each `claude` a real process.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { cardPlaceOf, parseCardFile } from "pomade-kit/cards";
import type { JsonValue } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import { engineFiles } from "../../../src/backend/engine/files.ts";
import { ENDED_NEWS, type Engines, STARTED_NEWS } from "../../../src/backend/engine/engines.ts";
import { OWN_CARDS_FOLDER, OWN_TASKS_FOLDER } from "../../../src/backend/engine/ownFolders.ts";
import { sessionReports } from "../../../src/backend/engine/sessionReports.ts";
import { standInReports } from "../../../src/backend/provider/agents.fixture.ts";
import { taskFiles } from "../../../src/backend/taskFiles.ts";
import { answerBy, claudeFolder, connectionsTried, expect, finish, projectFolder, projects, readyCard, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { asked, crewScript, documentOf } from "./script.ts";

const GROUP = "g-one";
const NAME = "QuizLab";
const git = projectFolder(`Projects/${NAME}`);
git("remote", "add", "origin", join(workspace, `Projects/${NAME}/.git`));
projects.push({ id: `p-${NAME}`, name: NAME, root: `Projects/${NAME}`, groupId: GROUP });
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
answerBy(crewScript({ [GROUP]: NAME }));

let engines: Engines | undefined;
const runningNow = () => engines?.running() ?? [];
const files = engineFiles({ workspace, running: runningNow, say });
const reports = sessionReports({ running: runningNow, say });
const agents = standInReports();
await reports.connected({
  apps: { call: (_app: string, method: string, params: JsonValue) => Promise.resolve(agents.api[method]?.(params, { from: "pomade-crew" })) },
  events: { subscribe: () => Promise.resolve(() => {}) },
} as unknown as HostClient);

const hear = (group: string, channel: string, payload: unknown): void => {
  files.heard(group, channel, payload);
  reports.heard(group, channel, payload);
};
engines = await startEngines([GROUP], (group) => ({ firstmate: () => ({ group_document: documentOf(group, "first") }), crewmate: () => documentOf(group, "first") }), { news: hear });
hear(GROUP, STARTED_NEWS, undefined);
const engine = running.get(GROUP);
if (!engine) throw new Error("the engine does not run");

const tasks = taskFiles(join(workspace, OWN_TASKS_FOLDER));
const records = () => tasks.folders().map((folder) => tasks.read(folder));
const cards = () => {
  const folder = join(workspace, OWN_CARDS_FOLDER);
  return (existsSync(folder) ? readdirSync(folder, { recursive: true, encoding: "utf8" }) : []).filter((path) => path.endsWith(".card.json")).map((path) => parseCardFile(readFileSync(join(folder, path), "utf8"), cardPlaceOf(path)));
};
const lives = (role: string) => [...agents.sessions.values()].filter((each) => each.role.id === role && each.live);
const commandOf = (pid: number): string => {
  try {
    return execFileSync("/bin/ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
  } catch {
    return "";
  }
};

await until("the engine has its group's project", 20, async () => (await reposOf(GROUP)).length === 1);
await engine.ask("inf:converse", [asked(NAME)]);
await until("the crewmate's session is reported live, in its worktree", 90, () => lives("crewmate").some(({ live }) => live?.cwd !== undefined));
for (const role of ["first-mate", "crewmate"])
  for (const { id, live } of lives(role)) expect(`the ${role}'s process works in its session`, (live?.pids ?? []).some((pid) => commandOf(pid).includes(id)));
expect("the first mate's is live too, and names no folder", lives("first-mate").length === 1 && lives("first-mate")[0]?.live?.cwd === undefined);
await until("a merge card is up", 120, async () => (await readyCard(engine, /merge/i)) !== undefined);
await files.settled();
expect(`every task is a file: ${JSON.stringify(records()).slice(0, 300)}`, records().length === 1 && records().every((read) => read.status === "ok" && read.task.status === "active" && read.task.crewmate?.sessionId !== undefined));
expect("with what happened", tasks.folders().every((folder) => tasks.history(folder).some(({ kind }) => kind === "started")));
expect(`every card is a file: ${JSON.stringify(cards()).slice(0, 300)}`, cards().some((read) => read.status === "ok" && read.saved.state === "open") && cards().every(({ status }) => status === "ok"));

const merge = await readyCard(engine, /merge/i);
if (merge) await engine.ask("inf:cards:act", [merge.card.id, merge.action, "chrome"]);
say("the Owner pressed merge");
await until("the task's file says it is done", 60, () => records().every((read) => read.status === "ok" && read.task.status === "done"));
await until("the card's file says it was answered", 20, () => cards().some((read) => read.status === "ok" && read.saved.state === "answered"));
await until("the Agents app hears that its task is closed", 20, () => [...agents.sessions.values()].some(({ task }) => task?.closed === true));

const listed = engine.sessions.all().map(({ id }) => id);
expect("every session is reported, with a page, and none refused", listed.length >= 2 && listed.every((id) => agents.sessions.get(id)?.page !== undefined) && agents.refused.length === 0);
const transcripts = readdirSync(join(claudeFolder, "projects"), { recursive: true, encoding: "utf8" });
expect("each has a transcript in the crew's own folder, from which its cost is counted", listed.every((id) => transcripts.some((path) => path.endsWith(`${id}.jsonl`))));

await engines.stop();
hear(GROUP, ENDED_NEWS, undefined);
await until("no session is live once the engine ended", 10, () => [...agents.sessions.values()].every(({ live }) => live === undefined));
files.stop();
reports.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
