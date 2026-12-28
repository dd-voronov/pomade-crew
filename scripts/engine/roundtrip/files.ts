// One group's work from the Owner's words to a merge, in the box, with what Crew writes and reports of it: the files of
// its task and cards against the engine that ran, its sessions as the Agents app gets them, each `claude` a real process,
// and what is inside a session against what Claude was sent.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { cardPlaceOf, parseCardFile } from "pomade-kit/cards";
import type { JsonValue } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import { engineFiles } from "../../../src/backend/engine/files.ts";
import { ENDED_NEWS, type Engines, STARTED_NEWS } from "../../../src/backend/engine/engines.ts";
import { OWN_CARDS_FOLDER, OWN_TASKS_FOLDER } from "../../../src/backend/engine/ownFolders.ts";
import { insideAnswer } from "../../../src/backend/engine/inside.ts";
import { crewInstructions } from "../../../src/backend/engine/instructions.ts";
import { sessionReports } from "../../../src/backend/engine/sessionReports.ts";
import { standInReports } from "../../../src/backend/provider/agents.fixture.ts";
import { taskFiles } from "../../../src/backend/taskFiles.ts";
import type { EngineTexts } from "../../../src/engine/contract.ts";
import type { InsidePart } from "../../../src/engine/insideApi.ts";
import { answerBy, api, claudeFolder, connectionsTried, expect, finish, home, projectFolder, projects, readyCard, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { asked, crewScript, documentOf } from "./script.ts";

const GROUP = "g-one";
const NAME = "QuizLab";
const git = projectFolder(`Projects/${NAME}`);
git("remote", "add", "origin", join(workspace, `Projects/${NAME}/.git`));
projects.push({ id: `p-${NAME}`, name: NAME, root: `Projects/${NAME}`, groupId: GROUP });
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
const story = crewScript({ [GROUP]: NAME });
/** Claude Code puts it between the two parts of a Group Leader's instructions. */
const BOUNDARY = "\n\n__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__\n\n";
type Sent = { system: string; messages: string };
/** What Claude was sent for each agent, all of it; the last request holds what those before it did. */
const sent = new Map<string, Sent>();
const textOf = (content: unknown): string => (typeof content === "string" ? content : Array.isArray(content) ? content.map((each: { text?: string; content?: unknown }) => each.text ?? textOf(each.content)).join("") : "");
answerBy((request) => {
  const answer = story(request);
  const { system, messages = [] } = request.body as { system?: unknown; messages?: { content?: unknown }[] };
  sent.set(answer.role, { system: textOf(system).replace(BOUNDARY, ""), messages: messages.map(({ content }) => textOf(content)).join("\n") });
  return answer;
});
mkdirSync(join(workspace, "Knowledge"), { recursive: true });
writeFileSync(join(workspace, "CLAUDE.md"), "The workspace's instructions.\n@Knowledge/me.md\n");
writeFileSync(join(workspace, "Knowledge/me.md"), "# Who the Owner is\n\n- What everybody reads.\n");
writeFileSync(join(workspace, `Projects/${NAME}/CLAUDE.md`), "The project's instructions.\n");
git("add", "-A");
git("commit", "--quiet", "--amend", "--no-edit");
const instructions = crewInstructions({ workspace, agentFolder: claudeFolder, say, home });
const document = [{ from: { kind: "frame" }, text: "The group's document:\n\n" }, { from: { kind: "group", path: join(workspace, "GROUP.md") }, text: documentOf(GROUP, "first") }] as const;
const texts: EngineTexts = { firstmate: () => ({ group_document: document, crew_instructions: instructions.common() }), crewmate: () => document };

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
engines = await startEngines([GROUP], () => texts, { news: hear, agent: { instructions: instructions.forFolder } });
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
expect("the Group Leader's is live too, and names no folder", lives("first-mate").length === 1 && lives("first-mate")[0]?.live?.cwd === undefined);
await until("a merge card is up", 120, async () => (await readyCard(engine, /merge/i)) !== undefined);
await files.settled();
expect(`every task is a file: ${JSON.stringify(records()).slice(0, 300)}`, records().length === 1 && records().every((read) => read.status === "ok" && read.task.status === "active" && read.task.crewmate?.sessionId !== undefined));
expect("with what happened", tasks.folders().every((folder) => tasks.history(folder).some(({ kind }) => kind === "started")));
expect(`every card is a file: ${JSON.stringify(cards()).slice(0, 300)}`, cards().some((read) => read.status === "ok" && read.saved.state === "open") && cards().every(({ status }) => status === "ok"));

const joined = (parts: readonly InsidePart[]): string => parts.map(({ before, text, after }) => before + text + after).join("");
const answered = () => api.requests.filter(({ body }) => "max_tokens" in body);
const asksBefore = answered().length;
for (const [lane, role] of [["firstmate", "first mate"], [engine.sessions.all().find((each) => each.lane !== "firstmate")?.lane ?? "", "crewmate"]] as const) {
  const mate = lane === "firstmate";
  const found = await engine.sessions.inside(lane);
  const claude = sent.get(`${GROUP} ${role}`);
  const inside = found && insideAnswer(found, { workspace, mate, projects, project: mate ? null : { id: `p-${NAME}`, name: NAME } });
  if (inside?.status !== "ok" || !inside.opening || !claude) {
    expect(`the inside of the ${role}'s session is there`, false);
    continue;
  }
  const opened = joined(inside.opening.parts);
  expect(`what the ${role} opened with is, to the letter, what Claude was sent`, opened !== "" && claude.system.includes(opened));
  for (const { section, parts, without } of inside.told) {
    const told = joined(parts);
    // Facts and texts go to the Group Leader as fields of one message, whose line ends are written out.
    const wrote = [told, JSON.stringify(told).slice(1, -1)].some((text) => claude.messages.includes(text));
    expect(`and the ${role} was told its ${section}${without.length > 0 ? ` (without ${without.join(", ")})` : ""}`, told !== "" && (section === "state" || wrote));
  }
  const sources = [...inside.opening.parts, ...inside.told.flatMap(({ parts }) => parts)];
  const names = sources.map(({ title }) => title);
  expect(`each source of the ${role}'s stands by itself: ${names.join(" | ")}`, ["Agents/Crew-agent/CLAUDE.md", "CLAUDE.md", "Knowledge/me.md", "GROUP.md", ...(mate ? [] : [`${NAME}/CLAUDE.md`])].every((name) => names.includes(name)) && !sources.some(({ kind }) => kind === "whole"));
  expect(`the ${role}'s context is counted: ${JSON.stringify(inside.context?.shares)}`, inside.context?.live === true && inside.context.total > 0);
  expect(`the ${role}'s tools are named`, (inside.tools.crew?.length ?? 0) + inside.tools.commands.length > 5);
}
expect("looking inside asked Claude for no answer", answered().length === asksBefore);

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

const past = await engine.sessions.inside(engine.sessions.all().find((each) => each.lane !== "firstmate")?.lane ?? "");
expect("a closed task's session still says what it was given, and its last count", past?.opening != null && past.usage?.live === false);

await engines.stop();
hear(GROUP, ENDED_NEWS, undefined);
await until("no session is live once the engine ended", 10, () => [...agents.sessions.values()].every(({ live }) => live === undefined));
files.stop();
reports.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
