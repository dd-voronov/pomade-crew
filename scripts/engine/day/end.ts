// The state at the end of the day, in words that are the same each time the day went the same way: no id, no time, no
// commit's name.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { EngineStates } from "../../../src/engine/api.ts";
import type { KeptWorkAnswer } from "../../../src/engine/workApi.ts";
import { OWN_TASKS_FOLDER } from "../../../src/backend/engine/ownFolders.ts";
import { taskFiles } from "../../../src/backend/taskFiles.ts";
import { bakeryOnGitHub, call, cardsIn, folderOf, github, git, gitOr, type GroupId, GROUPS, PROJECTS, workspace } from "./world.ts";

/** The working copies that tasks of the group have now. The engine keeps spare ones beside them, as many as it likes. */
export const copiesOf = (group: GroupId): string[] => {
  const folder = join(workspace, "Apps/pomade-crew/engine", group, ".pomade/worktrees/tasks");
  return existsSync(folder) ? readdirSync(folder) : [];
};
/** What the app says of the used-up limit, and takes back itself, depends on who met it first. */
const isOfTheDay = ({ title, state }: { title: string; state: string }): boolean => !(state === "withdrawn" && /allowance/.test(title));
/** A task's branch ends with four signs of its id. */
const nameless = (branch: string): string => branch.replace(/^(crew\/.*)-[0-9a-f]{4}$/, "$1");
const sorted = (lines: string[]): string[] => [...lines].sort((one, other) => one.localeCompare(other));

async function tasksOf(): Promise<string[]> {
  const files = taskFiles(join(workspace, OWN_TASKS_FOLDER));
  return sorted(
    files.folders().map((folder) => {
      const read = files.read(folder);
      if (read.status !== "ok") return `a task that can't be read: ${folder}`;
      const { task } = read;
      const ends = files.history(folder).flatMap(({ kind }) => (["landed", "discarded", "closed", "broken", "not-started"].includes(kind) ? [kind] : []));
      return `${task.key} ${task.title}: ${task.status}${ends.length > 0 ? ` (${[...new Set(ends)].join(", ")})` : ""}`;
    }),
  );
}

async function cardsOf(): Promise<string[]> {
  const lines: string[] = [];
  for (const { id, name } of GROUPS)
    for (const state of ["open", "answered", "withdrawn"] as const) for (const card of (await cardsIn(id, state)).filter(isOfTheDay)) lines.push(`${name}: “${card.title}”, a ${card.kind}, ${state}${card.answerLabel ? `: ${card.answerLabel}` : ""}`);
  return sorted(lines);
}

/** A project's main, whatever lies beside it, and what is in its folder uncommitted. */
function projectLines(name: (typeof PROJECTS)[number]["name"]): string[] {
  const folder = folderOf(name);
  const files = readdirSync(folder).filter((each) => !each.startsWith(".")).sort();
  if (!existsSync(join(folder, ".git"))) return [`its files: ${files.map((each: string) => `${each} (${readFileSync(join(folder, each), "utf8").trim()})`).join(", ")}`];
  const inMain = git(folder, "ls-tree", "-r", "--name-only", "main").split("\n");
  return [
    ...git(folder, "log", "--reverse", "--format=%s", "main").split("\n").map((subject) => `commit: ${subject}`),
    ...inMain.filter((path) => path.endsWith(".md") && path !== "README.md").map((path) => `${path}: ${git(folder, "show", `main:${path}`).replaceAll("\n", " / ")}`),
    `branches: ${sorted(git(folder, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").map(nameless)).join(", ")}`,
    `changed and not committed: ${git(folder, "status", "--porcelain") || "nothing"}`,
  ];
}

export async function endOfDay(): Promise<string> {
  const { engines } = await call<EngineStates>("engine.state");
  const waiting = engines.flatMap((engine) => (engine.status === "running" ? engine.waiting.map(({ lane, held }) => `${engine.name}: ${lane}${held ? ` (${held})` : ""}`) : [`${engine.name} does not run`]));
  const kept: string[] = [];
  for (const { id, name } of GROUPS) for (const each of (await call<KeptWorkAnswer>("work.kept", { groupId: id })).kept) kept.push(`${name}: ${each.key} ${each.title}, ${each.branch === null ? "on no branch" : `on ${nameless(each.branch)}`}`);
  const copies = GROUPS.map(({ id, name }) => `${name}: ${copiesOf(id).length}`);
  const parts: [string, string[]][] = [
    ["Tasks", await tasksOf()],
    ["Cards", await cardsOf()],
    ...PROJECTS.map(({ name }): [string, string[]] => [name, projectLines(name)]),
    ["Bakery on GitHub", [...gitOr(bakeryOnGitHub, "log", "--reverse", "--format=%s", "main").split("\n").map((subject) => `commit: ${subject}`), `branches: ${sorted(git(bakeryOnGitHub, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").map(nameless)).join(", ")}`, ...github.pulls().map(({ title, merged, closed }) => `pull request: ${title}, ${merged ? "merged" : closed ? "closed" : "open"}`), `merges: ${github.merges().length}`]],
    ["Working copies of tasks", copies],
    ["Kept work", sorted(kept)],
    ["Waiting", sorted(waiting)],
  ];
  return `${parts.map(([title, lines]) => `${title}\n${(lines.length > 0 ? lines : ["none"]).map((line) => `  ${line}`).join("\n")}`).join("\n\n")}\n`;
}
