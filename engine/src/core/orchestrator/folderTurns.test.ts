/**
 * Whose turn a project's own folder is, in a project with git (`folderTurns.ts`): a real CrewSupervisor and
 * RepoRegistry over real folders and real git, each task with a stand-in crewmate of its own.
 */

import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { workShapeSchema } from "@shared/routingPolicy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  reboot,
  setup,
} from "../../../tests/helpers/crewHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { TaskService } from "../tasks/taskService";
import { git } from "../workspace/git";
import { workShape } from "./workShape";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();

const WAIT = { timeout: 8_000, interval: 25 };

const newRepo = async (dir: string): Promise<void> => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "README.md"), "One line\n");
  await git(dir, ["init", "-q", "-b", "main"]);
  await commit(dir);
};
const commit = async (dir: string): Promise<void> => {
  await git(dir, ["add", "."]);
  await git(dir, ["-c", "user.name=T", "-c", "user.email=t@l", "commit", "-qm", "change"]);
};

/** The project QuizLab with git, in it the folder `private` with git of its own, which the project leaves out, and the folder `docs`. */
async function world() {
  const root = scratchDir("folder-turns-");
  const folder = join(root, "quizlab");
  await newRepo(folder);
  writeFileSync(join(folder, ".gitignore"), "/private/\n");
  mkdirSync(join(folder, "docs"));
  writeFileSync(join(folder, "docs/rules.md"), "Rules\n");
  await commit(folder);
  await newRepo(join(folder, "private"));
  const crewmates = Array.from({ length: 6 }, () => fakeCrewmate());
  const [first, ...others] = crewmates as [(typeof crewmates)[0]];
  const h = setup(first, { realWorkspace: true, crewmates: others });
  const { repo } = await h.repos.setup({ kind: "adopt", path: folder });
  const at = (taskId: string) => h.tasks.get(taskId);
  /** Files a task that waits for a go, has it work where it is said, and starts it. */
  const spawn = async (
    title: string,
    where: true | string | "worktree" = true,
    repoId = repo.id,
  ) => {
    const { id: taskId } = h.supervisor.intake.plan({
      title,
      intent: { goal: title, userWords: title, constraints: [] },
      repoId,
      startPolicy: "on-request",
      ...(where === "worktree" ? {} : { shape: { in_folder: true } }),
    });
    if (typeof where === "string" && where !== "worktree")
      h.tasks.placement.recordShape(
        taskId,
        { in_place: { folder: where } },
        at(taskId)?.difficulty ?? null,
      );
    await h.supervisor.starts.dispatchQueuedTask(taskId, { requested: { by: "firstmate" } });
    return taskId;
  };
  const works = (taskId: string) =>
    vi.waitFor(() => expect(at(taskId)).toMatchObject({ status: "active", activity: "running" }), WAIT);
  const waitsFor = (taskId: string) => {
    expect(at(taskId)?.status).toBe("open");
    return at(taskId)?.shape?.placement_wait?.words;
  };
  /** The nth crewmate's turn ends, with a report or without one. */
  const ends = async (nth: number, taskId: string, words?: string) => {
    if (words) h.specs[nth]?.onReport?.(words, undefined, { finished: true });
    crewmates[nth]?.finishPrompt();
    await vi.waitFor(() => expect(at(taskId)?.activity).toBe("idle"), WAIT);
  };
  const sweep = () => h.supervisor.watch.sweepGates(Date.now());
  const close = (taskId: string) => h.supervisor.settling.settle.settleTask(taskId, "discard", true);
  return { ...h, crewmate: first, root, folder, repo, crewmates, at, spawn, works, waitsFor, ends, sweep, close };
}

describe("tasks in the folder of a project with git", { timeout: 60_000 }, () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("run one after the other, and a task in a working copy beside them waits for neither", async () => {
    const h = await world();
    const first = await h.spawn("Tidy the docs");
    await h.works(first);
    const second = await h.spawn("Sort the notes");
    expect(h.waitsFor(second)).toContain(`${h.at(first)?.key} "Tidy the docs" has it`);
    expect(h.waitsFor(second)).toContain("the folder of quizlab");
    const beside = await h.spawn("Fix the timer", "worktree");
    await h.works(beside);
    expect(h.at(beside)?.worktreeDir).not.toBe("");
    await h.sweep();
    expect(h.at(second)?.status).toBe("open");
    await h.close(first);
    await h.works(second);
    await h.supervisor.disposeAll();
  });

  it("lets one of two starts made together have the folder", async () => {
    const h = await world();
    const both = await Promise.all([h.spawn("Tidy the docs"), h.spawn("Sort the notes")]);
    await h.sweep();
    expect(both.map((id) => h.at(id)?.status).sort()).toEqual(["active", "open"]);
    await h.supervisor.disposeAll();
  });

  it("goes on once the first has reported and left nothing uncommitted, not before", async () => {
    const h = await world();
    const first = await h.spawn("Tidy the docs");
    await h.works(first);
    const second = await h.spawn("Sort the notes");
    await h.ends(0, first);
    await h.sweep();
    expect(h.at(second)?.status).toBe("open");

    await h.supervisor.steer.steerCrewmate(first, "Write the rest");
    await h.works(first);
    writeFileSync(join(h.folder, "docs/more.md"), "More\n");
    await h.ends(0, first, "The docs are tidy.");
    await h.sweep();
    expect(h.waitsFor(second)).toContain("nothing uncommitted");
    await commit(h.folder);
    await h.sweep();
    await h.works(second);
    expect(h.at(first)?.status).toBe("active");
    await h.supervisor.disposeAll();
  });

  it("keeps what the first is told meanwhile until the second is done there, and then gives it its turn", async () => {
    const h = await world();
    const first = await h.spawn("Tidy the docs");
    await h.works(first);
    await h.ends(0, first, "The docs are tidy.");
    const second = await h.spawn("Sort the notes");
    await h.works(second);

    await h.supervisor.steer.steerCrewmate(first, "One more page");
    await h.sweep();
    expect(h.crewmates[0]?.promptCalls).toHaveLength(1);
    expect(h.supervisor.facts.laneHold(first)).toMatchObject({ kind: "folder", title: "Sort the notes" });
    await h.ends(1, second, "The notes are sorted.");
    await h.sweep();
    h.supervisor.watch.deliverLane(first);
    await h.works(first);
    expect(h.crewmates[0]?.promptCalls.at(-1)).toContain("One more page");
    // It is the first one's again.
    await h.supervisor.steer.steerCrewmate(second, "And the old ones");
    expect(h.supervisor.facts.laneHold(second)).toMatchObject({ title: "Tidy the docs" });
    const third = await h.spawn("Count the pages");
    expect(h.waitsFor(third)).toContain("Tidy the docs");
    await h.supervisor.disposeAll();
  });

  it("counts a folder inside the other as the same, and two beside each other as two", async () => {
    const h = await world();
    const inside = await h.spawn("Write the plan", "private");
    await h.works(inside);
    expect(h.sessionSpecs.at(-1)?.cwd).toBe(join(h.folder, "private"));
    expect(h.crewmates[0]?.promptCalls[0]).toContain(join(h.folder, "private"));
    const around = await h.spawn("Tidy the docs");
    expect(h.waitsFor(around)).toContain("Write the plan");
    const deeper = await h.spawn("Read the plan", "private/plans");
    expect(h.waitsFor(deeper)).toContain("the folder private/plans of quizlab");
    const beside = await h.spawn("Fix the rules", "docs");
    await h.works(beside);
    // Its own git tells of `private`: the project's does not see that folder.
    writeFileSync(join(h.folder, "private/plan.md"), "A plan\n");
    await h.ends(0, inside, "The plan is written.");
    await h.sweep();
    expect(h.waitsFor(around)).toBeDefined();
    await commit(join(h.folder, "private"));
    await h.close(beside);
    await h.sweep();
    await h.works(around);
    await h.supervisor.disposeAll();
  });

  it("goes by the real path: a link to the folder is the folder", async () => {
    const h = await world();
    symlinkSync(join(h.folder, "docs"), join(h.folder, "pages"));
    const first = await h.spawn("Fix the rules", "docs");
    await h.works(first);
    const second = await h.spawn("Number the pages", "pages");
    expect(h.waitsFor(second)).toContain("Fix the rules");
    await h.supervisor.disposeAll();
  });

  it("does not start in a folder of the project that is not there", async () => {
    const h = await world();
    rmSync(join(h.folder, "private"), { recursive: true });
    const taskId = await h.spawn("Write the plan", "private");
    await vi.waitFor(() => expect(h.ops.join("\n")).toContain("has no folder private"), WAIT);
    expect(h.at(taskId)?.status).not.toBe("active");
    const next = await h.spawn("Tidy the docs");
    await h.works(next);
    await h.supervisor.disposeAll();
  });

  it("is known again after a quit: from the records and git alone", async () => {
    const h = await world();
    const first = await h.spawn("Tidy the docs");
    await h.works(first);
    const second = await h.spawn("Sort the notes");
    await h.supervisor.disposeAll();
    const tasks = new TaskService({ db: h.db, strict: true });
    const workspace = h.realWorkspace;
    if (!workspace) throw new Error("this world has a workspace");
    const again = reboot(
      { ...h, workspace },
      async () => h.crewmates[2] ?? h.crewmate,
      { tasks },
    );
    await again.watch.sweepGates(Date.now());
    expect(tasks.get(second)?.status).toBe("open");
    await again.settling.settle.settleTask(first, "discard", true);
    await vi.waitFor(() => expect(tasks.get(second)?.status).toBe("active"), WAIT);
    await again.disposeAll();
  });
});

it("stays with a retry of the task, which starts with a turn of its own to take", () => {
  const in_place = { folder: "private", gave_back: true };
  const escalation = { stamp: { from: "t1" }, previous: { shape: { kind: "unclear", in_place } } };
  expect(workShape({} as never, undefined, escalation as never).in_place).toEqual({
    folder: "private",
  });
});

it("names a folder inside the project alone", () => {
  const shape = (folder: unknown) =>
    workShapeSchema.safeParse({ kind: "unclear", in_place: { folder } }).success;
  expect(["private", "docs/plans", true].map(shape)).toEqual([true, true, true]);
  expect(["", "/etc", "..", "docs/../..", "./docs", "docs/", false].map(shape)).toEqual(
    Array.from({ length: 7 }, () => false),
  );
});
