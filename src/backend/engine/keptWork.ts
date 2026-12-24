// The work the engine kept when a task ended without landing. The engine saves it before it removes a worktree: one
// commit with the folder's whole state, untracked files too, on top of the task's own commits, under a hidden ref of the
// project. Here Crew says where that is, and brings it back as a branch. Git makes a branch whole or not at all, and the
// hidden ref stays, so a stop at any moment loses nothing and the next try finds what the last one did.

import { join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import type { Engine } from "../../engine/contract.ts";
import { type BringBackAnswer, KEPT_SHOWN, type KeptWork, type KeptWorkAnswer, WORK_METHODS } from "../../engine/workApi.ts";
import type { Group, GroupProject } from "../../groups/api.ts";
import { type Git, type Ran, run } from "../git.ts";

/** The engine's own name for it (`KEPT_REF_PREFIX` there); the task's id follows. */
const KEPT = "refs/infinitary/kept/";
/** What was brought back lies on branches of this name. */
const BACK = "crew-kept/";
const GIT_MS = 30_000;

export type KeptWorksOptions = {
  workspace: string;
  engineOf: (groupId: string) => { group: Group; engine: Pick<Engine, "ask"> } | undefined;
  git: Pick<Git, "repoProblem">;
  /** Work was brought back on a new branch. */
  changed?: () => void;
  env?: NodeJS.ProcessEnv;
};

type Found = Pick<KeptWork, "task" | "ref" | "commit" | "keptAt">;
/** `isDelivered`: the task's commits landed, or are those of the work it reviewed. */
type Named = { key: string | null; title: string | null; isDelivered: boolean };

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function keptWorks({ workspace, engineOf, git, changed, env = process.env }: KeptWorksOptions): { handlers: Record<string, ApiHandler> } {
  const ask = (repo: string, ...args: string[]): Promise<Ran> => run("git", ["-C", repo, ...args], { timeout: GIT_MS, env });
  const read = async (repo: string, ...args: string[]): Promise<string> => {
    const { code, stdout, stderr } = await ask(repo, ...args);
    if (code !== 0) throw new Error(`git ${args[0] ?? ""} failed in ${repo}: ${stderr.trim()}`);
    return stdout.trim();
  };
  const refs = async (repo: string, prefix: string): Promise<{ name: string; commit: string; at: number }[]> =>
    (await read(repo, "for-each-ref", "--format=%(refname) %(objectname) %(committerdate:unix)", prefix)).split("\n").flatMap((line) => {
      const [name = "", commit = "", at = ""] = line.split(" ");
      return commit === "" ? [] : [{ name, commit, at: Number(at) * 1000 }];
    });

  const keptIn = async (repo: string): Promise<Found[]> => (await refs(repo, KEPT)).map(({ name, commit, at }) => ({ task: name.slice(KEPT.length), ref: name, commit, keptAt: at }));

  const groupOf = (groupId: string): { group: Group; engine: Pick<Engine, "ask"> } => {
    const found = engineOf(groupId);
    if (!found) throw new HostError("not-found", `No engine runs for the group ${groupId}.`);
    return found;
  };
  const projectOf = (group: Group, projectId: string): GroupProject => {
    const project = group.projects.find(({ id }) => id === projectId);
    if (!project) throw new HostError("not-found", `The group ${group.name} has no project ${projectId}.`);
    return project;
  };
  const nameOf = async (engine: Pick<Engine, "ask">, task: string): Promise<Named> => {
    try {
      const { key, title, closedReason, reviewOf } = (await engine.ask("inf:tasks:detail", [task])) as { key?: string; title?: string; closedReason?: string | null; reviewOf?: string | null };
      return { key: key || null, title: title || null, isDelivered: closedReason === "landed" || closedReason === "merged" || Boolean(reviewOf) };
    } catch {
      return { key: null, title: null, isDelivered: false };
    }
  };

  /** Whether the kept commit has files its task never committed. */
  const hasMore = async (repo: string, commit: string): Promise<boolean> => {
    const [tree, before] = (await read(repo, "rev-parse", `${commit}^{tree}`, `${commit}^^{tree}`)).split("\n");
    return tree !== before;
  };

  /** The branch that has the kept commit, the shortest name first: a branch the Owner has worked on since counts too. */
  const branchWith = async (repo: string, commit: string): Promise<string | undefined> => {
    const names = await read(repo, "for-each-ref", "--format=%(refname:lstrip=2)", "--contains", commit, `refs/heads/${BACK}`);
    return names.split("\n").filter((name) => name !== "").sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
  };

  const kept = async (groupId: string, projectId: string | undefined, task: string | undefined): Promise<KeptWorkAnswer> => {
    const { group, engine } = groupOf(groupId);
    const projects = projectId === undefined ? group.projects : [projectOf(group, projectId)];
    const all: (Found & { projectId: string; repo: string } & Pick<Named, "key" | "title">)[] = [];
    const unread: KeptWorkAnswer["unread"] = [];
    for (const { id, root } of projects) {
      const repo = join(workspace, root);
      try {
        // A folder without git of its own keeps nothing, and the repository around it is not the crew's.
        if ((await git.repoProblem(repo)) !== undefined) continue;
        for (const each of (await keptIn(repo)).filter((found) => task === undefined || found.task === task)) {
          const { isDelivered, ...named } = await nameOf(engine, each.task);
          // The engine saves a task's commits as it closes, before it can see in the project that they landed.
          if (!isDelivered || (await hasMore(repo, each.commit))) all.push({ ...each, ...named, projectId: id, repo });
        }
      } catch (error) {
        unread.push({ projectId: id, reason: reasonOf(error) });
      }
    }
    all.sort((a, b) => b.keptAt - a.keptAt || a.ref.localeCompare(b.ref));
    const shown = await Promise.all(all.slice(0, KEPT_SHOWN).map(async ({ repo, ...each }): Promise<KeptWork> => ({ ...each, branch: (await branchWith(repo, each.commit)) ?? null })));
    return { kept: shown, more: Math.max(0, all.length - KEPT_SHOWN), unread };
  };

  const bringBack = async (groupId: string, projectId: string, task: string): Promise<BringBackAnswer> => {
    const { group, engine } = groupOf(groupId);
    const repo = join(workspace, projectOf(group, projectId).root);
    if ((await git.repoProblem(repo)) !== undefined) return { status: "missing" };
    const found = (await keptIn(repo)).find((each) => each.task === task);
    if (!found) return { status: "missing" };
    const { commit } = found;
    const before = await branchWith(repo, commit);
    if (before !== undefined) return { status: "done", branch: before, commit, isNew: false };
    const { key } = await nameOf(engine, task);
    const name = `${BACK}${(key ?? task).replace(/[^A-Za-z0-9_-]/g, "-")}`;
    const taken = new Set((await refs(repo, `refs/heads/${BACK}`)).map((each) => each.name.slice("refs/heads/".length)));
    // Another version of the same task's work may lie there from an earlier time.
    let branch = name;
    for (let at = 2; taken.has(branch); at++) branch = `${name}-${at}`;
    // Only while there is none of that name: git checks it itself.
    await read(repo, "update-ref", "-m", "crew: bring back", `refs/heads/${branch}`, commit, "0".repeat(commit.length));
    changed?.();
    return { status: "done", branch, commit, isNew: true };
  };

  const text = (params: JsonValue, name: string): string | undefined => {
    const value = typeof params === "object" && params !== null && !Array.isArray(params) ? params[name] : undefined;
    if (value === undefined) return undefined;
    if (typeof value !== "string" || value === "") throw new HostError("invalid-params", `\`${name}\` is a text.`);
    return value;
  };
  const needed = (params: JsonValue, name: string): string => {
    const value = text(params, name);
    if (value === undefined) throw new HostError("invalid-params", `Give a \`${name}\`.`);
    return value;
  };
  // One at a time: two presses at once make one branch.
  let work: Promise<unknown> = Promise.resolve();
  return {
    handlers: {
      [WORK_METHODS.kept]: async (params) => (await kept(needed(params, "groupId"), text(params, "projectId"), text(params, "task"))) as unknown as JsonValue,
      [WORK_METHODS.bringBack]: async (params) => {
        const [groupId, projectId, task] = [needed(params, "groupId"), needed(params, "projectId"), needed(params, "task")];
        const done = work.then(() => bringBack(groupId, projectId, task));
        work = done.catch(() => undefined);
        return (await done) as unknown as JsonValue;
      },
    },
  };
}
