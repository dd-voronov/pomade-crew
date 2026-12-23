// What Crew answers the engine about a project's folder, with real folders, real git and a stand-in Pomade.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { FakeAgentTabSeed } from "pomade-kit/fake-host";

import type { EngineFolders } from "../../engine/contract.ts";
import { testPomade } from "../cards.fixture.ts";
import { gitOf } from "../git.ts";
import { setAccess } from "../projectAccess.ts";
import { engineFolders } from "./folders.ts";

let workspace = "";
beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-folders-test-")));
  for (const name of ["quizlab", "bakery"]) mkdirSync(join(workspace, name));
  // The workspace is a repository itself, and QuizLab has one of its own.
  for (const folder of [workspace, join(workspace, "quizlab")]) execFileSync("git", ["init", "-q", folder]);
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const BAKERY = { id: "bakery", root: "bakery" };
const git = gitOf();
const path = (name: string): string => join(workspace, name);

async function folders(agentTabs: FakeAgentTabSeed[] = []): Promise<EngineFolders> {
  const { host } = await testPomade({ agentTabs });
  return engineFolders({ workspace, git, host: () => host });
}

describe("what the engine is told of a folder", () => {
  it("a folder inside another repository has none of its own", async () => {
    const { withoutGit } = await folders();
    expect(await withoutGit(path("bakery"))).toMatch(/\.$/);
    expect(await withoutGit(path("quizlab"))).toBeUndefined();
  });

  it("is closed until the Owner opens it, and again once they close it", async () => {
    const { closed } = await folders();
    expect(await closed(path("bakery"))).toContain("Only the captain opens it");
    await setAccess({ workspace, git }, BAKERY, "open");
    expect(await closed(path("bakery"))).toBeUndefined();
    await setAccess({ workspace, git }, BAKERY, "read-only");
    expect(await closed(path("bakery"))).toBeDefined();
  });

  it("is closed for a folder that is no project of Pomade's", async () => {
    const { closed } = await folders();
    expect(await closed(path("elsewhere"))).toBe("Pomade has no project there.");
  });

  it("is taken while an agent is on a turn there, and not by one that rests or works elsewhere", async () => {
    const tab = (state: "working" | "idle", name = "bakery"): FakeAgentTabSeed => ({ tabId: "tab-1", projectId: name, agentId: "claude", sessionId: "s-1", title: "Count the shelf", cwd: path(name), state });
    expect(await (await folders([tab("working")])).takenBy(path("bakery"))).toContain("Count the shelf");
    expect(await (await folders([tab("idle")])).takenBy(path("bakery"))).toBeUndefined();
    expect(await (await folders([tab("working", "quizlab")])).takenBy(path("bakery"))).toBeUndefined();
  });

  it("is closed and taken while Pomade is away", async () => {
    const { closed, takenBy } = engineFolders({ workspace, git, host: () => undefined });
    expect(await closed(path("bakery"))).toContain("Pomade does not answer");
    expect(await takenBy(path("bakery"))).toContain("Pomade does not answer");
  });
});
