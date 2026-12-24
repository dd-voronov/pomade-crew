/**
 * Projects without git (`FolderRules`): the host says a folder has no
 * repository of its own, whether the person opened it and who works there.
 * Each case drives a real CrewSupervisor and RepoRegistry over real folders
 * and real git, and reads the record, the brief and the disk.
 */

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  SETTLE_DISCARD,
  SETTLE_MERGE,
  setup,
} from "../../../tests/helpers/crewHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import type { FolderRules } from "../workspace/folderProjects";
import { git } from "../workspace/git";
import { withoutOuterGit } from "./folderProjectWork";

// This file chains real git and is not about the utility-QoS clamp, so what
// the product spawns runs at this run's own priority (tests/helpers/unclampedQos.ts).
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();

const WAIT = { timeout: 8_000, interval: 25 };

/** Every file under a folder with its bytes and time, git's own too. */
function everything(root: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const name of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    const path = join(root, name);
    const info = statSync(path);
    found[name] = info.isFile()
      ? `${info.mtimeMs} ${readFileSync(path).toString("base64")}`
      : "folder";
  }
  return found;
}

const intent = (goal: string, readOnly = false) => ({
  goal,
  userWords: goal,
  constraints: readOnly ? [{ kind: "read-only" as const, text: "Change nothing." }] : [],
});

describe("a project without git", { timeout: 60_000 }, () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  /** A folder with recipes inside another repository, as the host tells of it. */
  async function world({ open = true } = {}) {
    const outer = join(scratchDir("folder-project-"), "workspace");
    const folder = join(outer, "bakery");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "recipe.md"), "Flour and water\n");
    await git(dirname(outer), ["init", "-q", "-b", "main", outer]);
    await git(outer, ["add", "."]);
    await git(outer, ["-c", "user.name=T", "-c", "user.email=t@l", "commit", "-qm", "start"]);
    const said = {
      closed: open ? undefined : "Ask the captain to open it.",
      taken: undefined as string | undefined,
    };
    const folders: FolderRules = {
      withoutGit: async (path) =>
        path.endsWith("bakery") ? "It is inside the repository of workspace." : undefined,
      closed: async () => said.closed,
      takenBy: async () => said.taken,
    };
    const crewmate = fakeCrewmate();
    const h = setup(crewmate, { realWorkspace: true, folders });
    const before = everything(outer);
    const { repo } = await h.repos.setup({ kind: "adopt", path: folder });
    const spawn = async (title: string, readOnly = false) => {
      const task = await h.supervisor.intake.commission({
        title,
        intent: intent(title, readOnly),
        repoId: repo.id,
      });
      await task.started;
      return task.taskId;
    };
    const at = (taskId: string) => h.tasks.get(taskId);
    const report = async (words: string, finished: boolean) => {
      h.specs.at(-1)?.onReport?.(words, undefined, { finished });
      crewmate.finishPrompt();
    };
    const sweep = () => h.supervisor.watch.sweepGates(Date.now());
    return { ...h, crewmate, outer, folder, before, repo, said, spawn, at, report, sweep };
  }

  it("is added with no repository started and nothing written, also inside another repository", async () => {
    const h = await world();
    expect(h.repo).toMatchObject({
      kind: "folder",
      path: h.folder,
      origin: null,
      delivery: "local-only",
    });
    expect(everything(h.outer)).toEqual(h.before);
    // The folder is the project, never the repository around it.
    expect(h.repos.list().map(({ path }) => path)).toEqual([h.folder]);
    await h.supervisor.disposeAll();
  });

  it("runs no git command of the app's in the folder, and has no delivery to set", async () => {
    const h = await world();
    await expect(git(h.folder, ["status"])).rejects.toThrow("project without git");
    await expect(git(h.outer, ["rev-parse", "HEAD"])).resolves.toMatch(/^[0-9a-f]{40}/);
    for (const change of [
      { origin: "https://github.com/nora/bakery" },
      { delivery: "direct-pr" as const },
      { workingBranch: "main" },
    ])
      expect(() => h.repos.configure(h.repo.id, change)).toThrow("no git repository of its own");
    expect(everything(h.outer)).toEqual(h.before);
    await h.supervisor.disposeAll();
  });

  it("is read-only until it is opened: a start is refused with whom to ask, and runs once it is open", async () => {
    const h = await world({ open: false });
    const taskId = await h.spawn("Write the bread recipe");
    expect(h.at(taskId)?.status).toBe("open");
    expect(h.crewmate.promptCalls).toEqual([]);
    expect(h.ops.join("\n")).toContain("bakery is read-only for the crew. Ask the captain");
    await h.sweep();
    expect(h.crewmate.promptCalls).toEqual([]);
    expect(everything(h.outer)).toEqual(h.before);

    h.said.closed = undefined;
    await h.supervisor.starts.dispatchQueuedTask(taskId, { requested: { by: "firstmate" } });
    await vi.waitFor(() => expect(h.crewmate.promptCalls).toHaveLength(1), WAIT);
    expect(h.at(taskId)?.status).toBe("active");
    await h.supervisor.disposeAll();
  });

  it("works in the folder itself, with no worktree, no branch and nothing to land", async () => {
    const h = await world();
    const taskId = await h.spawn("Write the bread recipe");
    await vi.waitFor(() => expect(h.crewmate.promptCalls).toHaveLength(1), WAIT);
    expect(h.at(taskId)).toMatchObject({ status: "active", worktreeDir: "", branch: "" });
    expect(h.at(taskId)?.shape?.in_place).toEqual({ folder: true, only: true });
    expect(h.sessionSpecs.at(-1)?.cwd).toBe(h.folder);
    expect(h.specs.at(-1)?.procedure).toEqual({ delivery: "none", rigor: "none" });
    const brief = h.crewmate.promptCalls[0] ?? "";
    expect(brief).toContain("has no git repository of its own");
    expect(brief).toContain("Never start a git repository there");
    expect(brief).not.toContain("Delivery:");
    expect(everything(h.outer)).toEqual(h.before);
    await h.supervisor.disposeAll();
  });

  it("has one task at a time: the next waits, between the first one's turns too, and starts once that closed on its report", async () => {
    const h = await world();
    const first = await h.spawn("Write the bread recipe");
    await vi.waitFor(() => expect(h.crewmate.promptCalls).toHaveLength(1), WAIT);
    const second = await h.spawn("Write the cake recipe");
    expect(h.at(second)?.status).toBe("open");
    expect(h.at(second)?.shape?.placement_wait?.words).toContain("Write the bread recipe");

    await h.report("Half of it is written.", false);
    await vi.waitFor(() => expect(h.supervisor.facts.crewStatus(first)[0]?.status).toBe("idle"), WAIT);
    await h.sweep();
    expect(h.at(first)?.status).toBe("active");
    expect(h.at(second)?.status).toBe("open");

    await h.supervisor.steer.steerCrewmate(first, "Write the rest");
    await vi.waitFor(() => expect(h.crewmate.promptCalls).toHaveLength(2), WAIT);
    await h.report("The bread recipe is written.", true);
    await vi.waitFor(() => expect(h.at(first)?.status).toBe("done"), WAIT);
    expect(h.at(first)?.closedReason).toBe("finished");
    await vi.waitFor(() => expect(h.at(second)?.status).toBe("active"), WAIT);
    expect(everything(h.outer)).toEqual(h.before);
    await h.supervisor.disposeAll();
  });

  it("lets one of two starts made together have the folder", async () => {
    const h = await world();
    const both = await Promise.all([h.spawn("Write the bread recipe"), h.spawn("Write the cake recipe")]);
    await vi.waitFor(() => expect(h.crewmate.promptCalls).toHaveLength(1), WAIT);
    await h.sweep();
    expect(both.map((id) => h.at(id)?.status).sort()).toEqual(["active", "open"]);
    expect(h.crewmate.promptCalls).toHaveLength(1);
    await h.supervisor.disposeAll();
  });

  it("waits while the host says somebody else works there", async () => {
    const h = await world();
    h.said.taken = 'Nora\'s agent "Count the shelf" works there.';
    const taskId = await h.spawn("Write the bread recipe");
    expect(h.at(taskId)?.status).toBe("open");
    expect(h.at(taskId)?.shape?.placement_wait?.words).toContain("Count the shelf");
    await h.sweep();
    expect(h.at(taskId)?.status).toBe("open");
    h.said.taken = undefined;
    await h.sweep();
    await vi.waitFor(() => expect(h.at(taskId)?.status).toBe("active"), WAIT);
    await h.supervisor.disposeAll();
  });

  it("answers a question from the folder too, told to change nothing", async () => {
    const h = await world();
    const taskId = await h.spawn("Which recipes are there?", true);
    await vi.waitFor(() => expect(h.crewmate.promptCalls).toHaveLength(1), WAIT);
    expect(h.at(taskId)?.shape?.deliverable).toBe("answer");
    expect(h.sessionSpecs.at(-1)?.cwd).toBe(h.folder);
    expect(h.crewmate.promptCalls[0]).toContain("You only read there");
    await h.supervisor.disposeAll();
  });

  it.each([
    ["merge", SETTLE_MERGE],
    ["discard", SETTLE_DISCARD],
  ])("a press of %s lands nothing, runs no git and leaves the files as the crewmate wrote them", async (id, effect) => {
    const h = await world();
    const taskId = await h.spawn("Write the bread recipe");
    await vi.waitFor(() => expect(h.crewmate.promptCalls).toHaveLength(1), WAIT);
    writeFileSync(join(h.folder, "bread.md"), "Flour and water\n");
    await h.report("The bread recipe is there.", false);
    await vi.waitFor(() => expect(h.supervisor.facts.crewStatus(taskId)[0]?.status).toBe("idle"), WAIT);
    const written = everything(h.outer);
    const card = h.supervisor.addFirstmateCard({
      requiredActions: [],
      taskId,
      title: "The bread recipe",
      body: "Choose what happens to it.",
      actions: [{ id, label: id, effect }],
    });
    h.supervisor.cardActions.act(card, id);
    if (id === "discard") await vi.waitFor(() => expect(h.at(taskId)?.status).toBe("dropped"), WAIT);
    else await new Promise((done) => setTimeout(done, 1_000));
    expect(h.at(taskId)?.closedReason).not.toBe("merged");
    expect(everything(h.outer)).toEqual(written);
    if (id === "discard") {
      const next = await h.spawn("Write the cake recipe");
      await vi.waitFor(() => expect(h.at(next)?.status).toBe("active"), WAIT);
    }
    await h.supervisor.disposeAll();
  });

  it("keeps the crewmate's own git from the repository around the folder", async () => {
    const h = await world();
    const { env } = withoutOuterGit(undefined, h.folder);
    const { execFileSync } = await import("node:child_process");
    const found = () =>
      execFileSync("git", ["rev-parse", "--show-toplevel"], {
        cwd: h.folder,
        env: { PATH: process.env.PATH, ...env },
        stdio: "pipe",
      });
    expect(found).toThrow("not a git repository");
    await h.supervisor.disposeAll();
  });
});

describe("a host that says nothing of folders", { timeout: 60_000 }, () => {
  it("has a plain folder get a repository, as before", async () => {
    vi.useRealTimers();
    const folder = join(scratchDir("folder-plain-"), "bakery");
    mkdirSync(folder, { recursive: true });
    const h = setup(fakeCrewmate(), { realWorkspace: true });
    const { repo } = await h.repos.setup({ kind: "adopt", path: folder });
    expect(repo.kind).toBe("project");
    expect(readdirSync(folder)).toContain(".git");
    await h.supervisor.disposeAll();
  });
});
