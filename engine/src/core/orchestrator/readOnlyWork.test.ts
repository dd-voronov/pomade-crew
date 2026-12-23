/**
 * Projects the host lets the crew only read (`readOnlyFolders.ts`): a task
 * that answers a question reads there, any number at once, in the folder
 * itself; a task that would change something does not start.
 */

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeCrewmate, fakeCrewTimersEachTest, setup } from "../../../tests/helpers/crewHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { git } from "../workspace/git";
import { nameReadOnlyFolders } from "../workspace/readOnlyFolders";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();

const WAIT = { timeout: 8_000, interval: 25 };

function everything(root: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const name of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    const path = join(root, name);
    if (statSync(path).isFile()) found[name] = readFileSync(path).toString("base64");
  }
  return found;
}

describe("a read-only project", { timeout: 60_000 }, () => {
  beforeEach(() => {
    vi.useRealTimers();
  });
  afterEach(() => nameReadOnlyFolders(undefined));

  async function world(withGit: boolean) {
    const folder = join(scratchDir("read-only-"), "notes");
    mkdirSync(folder);
    writeFileSync(join(folder, "rules.md"), "One rule\n");
    if (withGit) {
      await git(folder, ["init", "-q", "-b", "main"]);
      await git(folder, ["add", "."]);
      await git(folder, ["-c", "user.name=T", "-c", "user.email=t@l", "commit", "-qm", "start"]);
    }
    const crewmate = fakeCrewmate();
    const h = setup(crewmate, {
      realWorkspace: true,
      crewmates: [fakeCrewmate()],
      folders: {
        withoutGit: async () => (withGit ? undefined : "It is a plain folder."),
        closed: async () => "Ask the captain to open it.",
        takenBy: async () => undefined,
      },
    });
    const { repo } = await h.repos.setup({ kind: "adopt", path: folder });
    nameReadOnlyFolders({
      lockOf: (path) => (path === repo.path || path.startsWith(repo.path + sep) ? repo.path : undefined),
      shellLock: () => undefined,
      shellPrograms: "",
    });
    const before = everything(folder);
    const spawn = async (title: string, readOnly: boolean) => {
      const task = await h.supervisor.intake.commission({
        title,
        intent: {
          goal: title,
          userWords: title,
          constraints: readOnly
            ? [{ kind: "read-only" as const, text: "Change nothing." }]
            : [],
        },
        repoId: repo.id,
      });
      await task.started;
      return task.taskId;
    };
    return { ...h, repo, folder, before, spawn, at: (taskId: string) => h.tasks.get(taskId) };
  }

  it.each([
    ["with git", true],
    ["without git", false],
  ])("%s: questions are answered in its folder side by side, and work is not started", async (_, withGit) => {
    const h = await world(withGit);
    const [first, second] = [
      await h.spawn("Which rules are there", true),
      await h.spawn("Who wrote the rules", true),
    ];
    for (const taskId of [first, second]) {
      await vi.waitFor(() => expect(h.at(taskId)?.status).toBe("active"), WAIT);
      expect(h.at(taskId)).toMatchObject({ worktreeDir: "", branch: "" });
    }
    expect(h.sessionSpecs.map(({ cwd }) => cwd)).toEqual([h.repo.path, h.repo.path]);

    const work = await h.spawn("Write another rule", false);
    expect(h.at(work)?.status).toBe("open");
    expect(h.ops.join("\n")).toContain("notes is read-only for the crew. Ask the captain");
    expect(h.sessionSpecs).toHaveLength(2);
    expect(everything(h.folder)).toEqual(h.before);
    await h.supervisor.disposeAll();
  });
});
