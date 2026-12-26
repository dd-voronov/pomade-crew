// The work the engine kept when a task ended without landing. The engine saves it before it removes a worktree: one
// commit with the folder's whole state, untracked files too, on top of the task's own commits, under a hidden ref of the
// project. Here Crew says where that is, brings it back as a branch, and deletes it for good on the Owner's word.
//
// Bringing back: git makes a branch whole or not at all, and the hidden ref stays, so a stop at any moment loses nothing
// and the next try finds what the last one did. The ref stays for good, also for a task that starts from this one's work.
// What was brought back is marked (`keptMarks.ts`), so it is off the list whatever becomes of the branch.
//
// Deleting: the mark comes first, then git takes the ref away while it is at the commit the Owner saw. After a stop
// between the two the work counts as deleted, and `tidy` ends it. The engine makes a ref that its record names and the
// project lacks again at each start; `tidy` takes away those of deleted work.

import { join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import type { Engine } from "../../engine/contract.ts";
import { type BringBackAnswer, type DeleteKeptAnswer, KEPT_SHOWN, type KeptItem, type KeptWork, type KeptWorkAnswer, type NotDeleted, WORK_METHODS } from "../../engine/workApi.ts";
import type { Group, GroupProject } from "../../groups/api.ts";
import { type Git, type Ran, run } from "../git.ts";
import { accessOf } from "../projectAccess.ts";
import { keptMarks } from "./keptMarks.ts";

/** The engine's own name for it (`KEPT_REF_PREFIX` there); the task's id follows. */
const KEPT = "refs/infinitary/kept/";
/** What was brought back lies on branches of this name. */
const BACK = "crew-kept/";
const GIT_MS = 30_000;
/** After an engine's start: it makes missing refs at once, or after it has built its indexes. */
const TIDY_AFTER_MS = [5_000, 60_000];

export type KeptWorksOptions = {
  workspace: string;
  engineOf: (groupId: string) => { group: Group; engine: Pick<Engine, "ask"> } | undefined;
  git: Pick<Git, "repoProblem">;
  /** Work was brought back or deleted. */
  changed?: () => void;
  say?: (words: string) => void;
  env?: NodeJS.ProcessEnv;
};

type Found = Pick<KeptWork, "task" | "ref" | "commit" | "keptAt">;
/** `isDelivered`: the task's commits landed, or are those of the work it reviewed. */
type Named = { key: string | null; title: string | null; isDelivered: boolean };

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export type KeptWorks = {
  handlers: Record<string, ApiHandler>;
  /** Takes away the refs of deleted work that are there again. Never rejects. */
  tidy: (groupId: string) => Promise<void>;
  /** A group's engine runs. */
  started: (groupId: string) => void;
};

export function keptWorks({ workspace, engineOf, git, changed, say = () => {}, env = process.env }: KeptWorksOptions): KeptWorks {
  const marks = keptMarks(workspace);
  // Git's words are read below, so they are always English.
  const ask = (repo: string, ...args: string[]): Promise<Ran> => run("git", ["-C", repo, ...args], { timeout: GIT_MS, env: { ...env, LC_ALL: "C" } });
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

  /** Notes that work is on a branch. It is off the list by the branch alone, so a note that can't be written holds up nothing. */
  const markBack = (commit: string, branch: string): void => {
    try {
      marks.put(commit, { did: "back", branch });
    } catch (error) {
      say(`that ${commit.slice(0, 7)} was brought back was not written down: ${reasonOf(error)}`);
    }
  };

  /** Where the work was brought back, by whatever version of Crew. */
  const backOf = async (repo: string, commit: string, hasBranches: boolean): Promise<KeptWork["back"]> => {
    const mark = marks.of(commit);
    const branch = hasBranches ? await branchWith(repo, commit) : undefined;
    if (branch !== undefined && mark === undefined) markBack(commit, branch);
    if (branch !== undefined) return { branch, isThere: true };
    return mark?.did === "back" ? { branch: mark.branch, isThere: false } : null;
  };

  /** Without `--no-deref` a hidden ref that somebody made a link to a branch would take the branch along. */
  const dropRef = (repo: string, { ref, commit }: Pick<Found, "ref" | "commit">): Promise<Ran> => ask(repo, "update-ref", "--no-deref", "-d", ref, commit);

  const kept = async (groupId: string, projectId: string | undefined, task: string | undefined): Promise<KeptWorkAnswer> => {
    const { group, engine } = groupOf(groupId);
    const projects = projectId === undefined ? group.projects : [projectOf(group, projectId)];
    const all: KeptWork[] = [];
    let isUntidy = false;
    const unread: KeptWorkAnswer["unread"] = [];
    for (const { id, root } of projects) {
      const repo = join(workspace, root);
      try {
        // A folder without git of its own keeps nothing, and the repository around it is not the crew's.
        if ((await git.repoProblem(repo)) !== undefined) continue;
        const found = (await keptIn(repo)).filter((each) => task === undefined || each.task === task);
        const hasBranches = found.length > 0 && (await refs(repo, `refs/heads/${BACK}`)).length > 0;
        for (const each of found) {
          const did = marks.of(each.commit)?.did;
          if (did === "deleted") {
            isUntidy = true;
            continue;
          }
          if (did === "back" && task === undefined) continue;
          const back = await backOf(repo, each.commit, hasBranches);
          if (back && task === undefined) continue;
          const { isDelivered, ...named } = await nameOf(engine, each.task);
          // The engine saves a task's commits as it closes, before it can see in the project that they landed.
          if (!isDelivered || (await hasMore(repo, each.commit))) all.push({ ...each, ...named, projectId: id, back });
        }
      } catch (error) {
        unread.push({ projectId: id, reason: reasonOf(error) });
      }
    }
    all.sort((a, b) => b.keptAt - a.keptAt || a.ref.localeCompare(b.ref));
    if (isUntidy) void tidy(groupId);
    return { kept: all.slice(0, KEPT_SHOWN), more: Math.max(0, all.length - KEPT_SHOWN), unread };
  };

  const bringBack = async (groupId: string, projectId: string, task: string): Promise<BringBackAnswer> => {
    const { group, engine } = groupOf(groupId);
    const repo = join(workspace, projectOf(group, projectId).root);
    if ((await git.repoProblem(repo)) !== undefined) return { status: "missing" };
    const found = (await keptIn(repo)).find((each) => each.task === task);
    if (!found || marks.of(found.commit)?.did === "deleted") return { status: "missing" };
    const { commit } = found;
    const before = await branchWith(repo, commit);
    if (before !== undefined) {
      if (!marks.of(commit)) {
        markBack(commit, before);
        changed?.();
      }
      return { status: "done", branch: before, commit, isNew: false };
    }
    const { key } = await nameOf(engine, task);
    const name = `${BACK}${(key ?? task).replace(/[^A-Za-z0-9_-]/g, "-")}`;
    const taken = new Set((await refs(repo, `refs/heads/${BACK}`)).map((each) => each.name.slice("refs/heads/".length)));
    // Another version of the same task's work may lie there from an earlier time.
    let branch = name;
    for (let at = 2; taken.has(branch); at++) branch = `${name}-${at}`;
    // Only while there is none of that name: git checks it itself.
    await read(repo, "update-ref", "-m", "crew: bring back", `refs/heads/${branch}`, commit, "0".repeat(commit.length));
    markBack(commit, branch);
    changed?.();
    return { status: "done", branch, commit, isNew: true };
  };

  /** Deletes one piece of work, or leaves it as it was. */
  const deleteOne = async (repo: string, { task, commit }: KeptItem): Promise<"deleted" | NotDeleted> => {
    const ref = `${KEPT}${task}`;
    const now = async (): Promise<string | undefined> => (await refs(repo, ref)).find(({ name }) => name === ref)?.commit;
    const before = marks.of(commit);
    const there = await now();
    if (there === undefined || before?.did === "deleted") return "missing";
    if (there !== commit) return "changed";
    marks.put(commit, { did: "deleted" });
    let left: string | undefined = commit;
    let refused = "";
    try {
      const { code, stderr } = await dropRef(repo, { ref, commit });
      if (code === 0) return "deleted";
      refused = stderr.trim();
      left = await now();
    } catch (error) {
      refused = reasonOf(error);
    }
    // Another program took it away meanwhile.
    if (left === undefined) return "deleted";
    marks.undo(commit, before);
    if (left !== commit) return "changed";
    say(`the kept work of the task ${task} was not deleted in ${repo}: ${refused}`);
    return /\.lock'?: File exists/.test(refused) ? "locked" : "failed";
  };

  const deleteKept = async (groupId: string, items: readonly KeptItem[]): Promise<DeleteKeptAnswer> => {
    const { group } = groupOf(groupId);
    const stands = new Map<string, NotDeleted | undefined>();
    /** Why nothing can be deleted in a project. */
    const standOf = async (projectId: string): Promise<NotDeleted | undefined> => {
      const project = group.projects.find(({ id }) => id === projectId);
      if (!project) return "no-project";
      const { access, noGit } = await accessOf({ workspace, git }, project);
      return noGit !== undefined ? "no-repository" : access === "read-only" ? "read-only" : undefined;
    };
    const results: DeleteKeptAnswer["results"] = [];
    for (const item of items) {
      const { projectId } = item;
      let status: "deleted" | NotDeleted;
      try {
        if (!stands.has(projectId)) stands.set(projectId, await standOf(projectId));
        status = stands.get(projectId) ?? (await deleteOne(join(workspace, projectOf(group, projectId).root), item));
      } catch (error) {
        say(`the kept work of the task ${item.task} was not deleted: ${reasonOf(error)}`);
        status = "failed";
      }
      results.push({ ...item, status });
    }
    if (results.some(({ status }) => status === "deleted")) changed?.();
    return { results };
  };

  const tidyNow = async (groupId: string): Promise<void> => {
    for (const { name, root } of engineOf(groupId)?.group.projects ?? []) {
      const repo = join(workspace, root);
      try {
        if ((await git.repoProblem(repo)) !== undefined) continue;
        for (const each of await keptIn(repo)) if (marks.of(each.commit)?.did === "deleted") await dropRef(repo, each);
      } catch (error) {
        say(`${name}: deleted work was not looked for: ${reasonOf(error)}`);
      }
    }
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
  const itemsOf = (params: JsonValue): KeptItem[] => {
    const items = typeof params === "object" && params !== null && !Array.isArray(params) ? params.items : undefined;
    if (!Array.isArray(items)) throw new HostError("invalid-params", "`items` is a list.");
    return items.map((item) => {
      const [projectId, task, commit] = [needed(item, "projectId"), needed(item, "task"), needed(item, "commit")];
      if (!/^[\w-]+$/.test(task) || !/^[0-9a-f]{40,64}$/.test(commit)) throw new HostError("invalid-params", "Give each item's `task` and `commit` as `work.kept` names them.");
      return { projectId, task, commit };
    });
  };
  // One at a time: two presses at once make one branch, and nothing is brought back while it is deleted.
  let work: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(does: () => Promise<T>): Promise<T> => {
    const done = work.then(does);
    work = done.catch(() => undefined);
    return done;
  };
  const tidy = (groupId: string): Promise<void> => inTurn(() => tidyNow(groupId));
  return {
    tidy,
    started(groupId) {
      for (const ms of TIDY_AFTER_MS) setTimeout(() => void tidy(groupId), ms).unref();
    },
    handlers: {
      [WORK_METHODS.kept]: async (params) => (await kept(needed(params, "groupId"), text(params, "projectId"), text(params, "task"))) as unknown as JsonValue,
      [WORK_METHODS.bringBack]: async (params) => {
        const [groupId, projectId, task] = [needed(params, "groupId"), needed(params, "projectId"), needed(params, "task")];
        return (await inTurn(() => bringBack(groupId, projectId, task))) as unknown as JsonValue;
      },
      [WORK_METHODS.deleteKept]: async (params) => {
        const [groupId, items] = [needed(params, "groupId"), itemsOf(params)];
        return (await inTurn(() => deleteKept(groupId, items))) as unknown as JsonValue;
      },
    },
  };
}
