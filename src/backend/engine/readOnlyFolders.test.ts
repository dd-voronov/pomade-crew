// The lock on projects the crew only reads, tried with real folders and macOS's own sandbox.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import type { EngineNote } from "../../engine/contract.ts";
import { gitWorld } from "../git.fixture.ts";
import { setAccess } from "../projectAccess.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { folderChanges } from "./folderChanges.ts";
import { projectChoices } from "./projectChoices.ts";
import { readOnlyLock, sandboxProfile } from "./readOnlyFolders.ts";

/** What each shell command of a crewmate goes through. */
const CREW_SHELL = fileURLToPath(new URL("../../../engine/resources/axi-bin/pomade-crew-shell", import.meta.url));

async function world() {
  const root = realpathSync(tempFolder());
  const at = gitWorld(root);
  const { repo, git } = at;
  mkdirSync(join(root, "notes/open"), { recursive: true });
  writeFileSync(join(root, "notes/rules.md"), "One rule\n");
  const [quiz, notes, inner] = [{ id: "p-quiz", name: "QuizLab", root: "quizlab" }, { id: "p-notes", name: "Notes", root: "notes" }, { id: "p-inner", name: "Inner", root: "notes/open" }];
  const group = { id: "g-quiz", name: "Quiz", projects: [quiz, notes] };
  const { worktree } = await at.branch("fm/task-timer", "timer.md");
  const said: string[] = [];
  const state = join(root, "engine-data/read-only");
  const lock = readOnlyLock({ workspace: root, engineFolder: join(root, "engine-data"), state, projects: () => group.projects, git, say: (words) => said.push(words) });
  await lock.refresh();
  const choose = async (project: typeof quiz, access: "open" | "read-only"): Promise<void> => {
    await setAccess({ workspace: root, git }, project, access);
    await lock.refresh();
  };
  /** Runs a command as a crewmate in `cwd` does. */
  const shell = (command: string, cwd = worktree) => {
    const { status, stderr, stdout } = spawnSync("/bin/sh", [CREW_SHELL, command], { cwd, encoding: "utf8", env: { PATH: process.env.PATH ?? "", HOME: at.home, INFINITARY_SHELL_LOCK: lock.shellLock(cwd) ?? "" } });
    return { status, stderr, stdout };
  };
  return { ...at, root, repo, group, quiz, notes, inner, worktree, lock, choose, shell, said, state };
}

const onMac = process.platform === "darwin" ? describe : describe.skip;

test("no agent's file tools write a file with a choice of the Owner's, there or not", async () => {
  const { root, group, git, state } = await world();
  const settings = join(root, "Apps/pomade-crew/groups/g-quiz/settings.json");
  const lock = readOnlyLock({ workspace: root, engineFolder: join(root, "engine-data"), state, closed: [settings], projects: () => group.projects, git, say: () => {} });
  await lock.refresh();
  expect(lock.lockOf(settings)).toBe(settings);
  expect(lock.lockOf(join(root, "Apps/pomade-crew/groups/g-quiz/GROUP.md"))).toBeUndefined();
});

onMac("the shell lock", () => {
  test("a command reads there and changes nothing: not by a link, a program it starts, a rename or a removal", async () => {
    const { root, shell, worktree } = await world();
    const rules = join(root, "notes/rules.md");
    expect(shell(`cat "${rules}"`).stdout).toBe("One rule\n");
    symlinkSync(join(root, "notes"), join(worktree, "link"));
    for (const command of [
      `echo more >> "${rules}"`,
      `echo more > link/new.md`,
      `rm "${rules}"`,
      `mv "${rules}" "${root}/taken.md"`,
      `mv "${root}/notes" "${root}/elsewhere"`,
      `chmod 600 "${rules}"`,
      `touch "${rules}"`,
      `"${process.execPath}" -e 'require("child_process").execFileSync("/bin/sh", ["-c", "echo more >> ${rules}"])'`,
    ])
      expect(shell(command).status, command).not.toBe(0);
    expect(readFileSync(rules, "utf8")).toBe("One rule\n");
    expect(existsSync(join(root, "notes/new.md"))).toBe(false);
  });

  test("its own worktree, commits and temporary files work as before", async () => {
    const { shell, run, worktree } = await world();
    expect(shell(`echo Tock > sound.md && git -c user.name=Nora -c user.email=nora@example.com commit -q --allow-empty -m "feat: a sound" && mktemp`).status).toBe(0);
    expect(run(["log", "-1", "--format=%s"], worktree)).toBe("feat: a sound");
  });

  test("the crew can't write the choices or the profile itself", async () => {
    const { root, shell, lock, worktree, notes, choose } = await world();
    await choose(notes, "read-only");
    const profile = lock.shellLock(worktree) ?? "";
    expect(shell(`: > "${profile}"`).status).not.toBe(0);
    expect(shell(`rm -rf "${join(root, "Apps/pomade-crew/access")}"`).status).not.toBe(0);
    expect(readFileSync(profile, "utf8")).toContain("(deny file-write*");
    expect(lock.lockOf(profile)).toBeDefined();
  });

  test("a choice holds from the next command on", async () => {
    const { root, shell, choose, notes } = await world();
    const write = `echo x > "${join(root, "notes/new.md")}"`;
    expect(shell(write).status).not.toBe(0);
    await choose(notes, "open");
    expect(shell(write).status).toBe(0);
    await choose(notes, "read-only");
    expect(shell(write).status).not.toBe(0);
  });

  test("a read-only project that holds the whole workspace leaves the crew its working copies", async () => {
    const { root, shell, group, lock, state } = await world();
    group.projects.push({ id: "p-all", name: "Workspace", root: "." });
    await lock.refresh();
    const copy = join(root, "engine-data/copy");
    mkdirSync(copy);
    expect(shell("echo x > new.md", copy).status).toBe(0);
    expect(shell(`echo x > "${root}/new.md"`, copy).status).not.toBe(0);
    expect(shell(`echo > "${state}/no-project.sb"`, copy).status).not.toBe(0);
    expect([lock.lockOf(join(copy, "new.md")), lock.lockOf(join(root, "new.md"))]).toEqual([undefined, root]);
  });

  test("with no profile where one is named, no command runs", async () => {
    const { shell, state } = await world();
    renameSync(state, `${state}-gone`);
    const { status, stderr } = shell("echo ran");
    expect([status, stderr]).toEqual([126, expect.stringContaining("LOCK_UNAVAILABLE")]);
  });

  test("a git project can be read-only too, its repository included", async () => {
    const { shell, choose, quiz, run, root } = await world();
    await choose(quiz, "read-only");
    const before = run(["rev-parse", "main"]);
    expect(shell(`git -c user.name=N -c user.email=n@example.com commit --allow-empty -m no`, join(root, "quizlab")).status).not.toBe(0);
    expect(shell("git log -1 --format=%s", join(root, "quizlab")).status).toBe(0);
    expect(run(["rev-parse", "main"])).toBe(before);
  });
});

test("file tools are refused inside, by a link and for a file that is not there yet; an open project inside stays open", async () => {
  const { root, lock, group, inner, worktree, choose } = await world();
  expect(lock.lockOf(join(root, "notes/deep/new.md"))).toBe(join(root, "notes"));
  symlinkSync(join(root, "notes"), join(worktree, "link"));
  expect(lock.lockOf(join(worktree, "link/new.md"))).toBe(join(root, "notes"));
  expect(lock.lockOf(join(worktree, "new.md"))).toBeUndefined();
  expect(lock.lockOf(join(root, "notes-2/new.md"))).toBeUndefined();
  group.projects.push(inner);
  await choose(inner, "open");
  expect(lock.lockOf(join(root, "notes/open/new.md"))).toBeUndefined();
  expect(lock.lockOf(join(root, "notes/rules.md"))).toBe(join(root, "notes"));
});

test("a group with nothing to lock has no sandbox, so browsers start there", async () => {
  const { lock, choose, notes, worktree } = await world();
  await choose(notes, "open");
  expect(readFileSync(lock.shellLock(worktree) ?? "", "utf8")).toBe("");
  expect(lock.isUnlockedIn(worktree)).toBe(false);
});

test("a project that is opened is told, once, and none at the start or when one is locked", async () => {
  const { root, git, group, quiz, notes, state } = await world();
  let opened = 0;
  const lock = readOnlyLock({ workspace: root, engineFolder: join(root, "engine-data"), state, projects: () => group.projects, git, opened: () => void (opened += 1), say: () => {} });
  const choose = async (project: typeof quiz, access: "open" | "read-only"): Promise<number> => {
    await setAccess({ workspace: root, git }, project, access);
    await lock.refresh();
    return opened;
  };
  await lock.refresh();
  expect(await choose(quiz, "read-only")).toBe(0);
  expect(await choose(notes, "open")).toBe(1);
  await lock.refresh();
  expect(await choose(quiz, "open")).toBe(2);
});

test("a path with a quote or a bracket is one path in the profile", () => {
  const text = sandboxProfile([{ path: '/w/a "b") (allow', open: [] }], []);
  expect(text).toContain('(subpath "/w/a \\"b\\") (allow")');
  if (process.platform === "darwin") expect(() => execFileSync("/usr/bin/sandbox-exec", ["-p", text, "/usr/bin/true"])).not.toThrow();
});

describe("where the lock can't be on", () => {
  async function unlocked(mostFiles?: number) {
    const at = await world();
    const { handlers } = projectChoices({ workspace: at.root, git: at.git, engineOf: () => ({ group: at.group, lock: at.lock }) });
    const answer = await handlers["work.choose"]?.({ groupId: "g-quiz", projectId: "p-quiz", runsBrowsers: true }, { from: "pomade-crew" } as never);
    const cards: EngineNote[] = [];
    const changes = folderChanges({ folders: at.lock.folders, isUnlockedIn: at.lock.isUnlockedIn, nameOf: (path) => (path.endsWith("notes") ? "Notes" : "QuizLab"), tell: (note) => void cards.push(note), say: (words) => at.said.push(words), ...(mostFiles === undefined ? {} : { mostFiles }) });
    const begins = async (project = at.repo): Promise<void> => {
      changes.heard({ turns: [{ lane: "ab12cd34", project }], background: false });
      await new Promise((done) => setTimeout(done, 150));
    };
    const ends = async (background = false): Promise<void> => {
      changes.heard({ turns: [], background });
      await changes.settled();
    };
    return { ...at, answer, cards, changes, begins, ends };
  }

  test("the choice takes the shell lock off for that project alone, and file tools stay locked", async () => {
    const { answer, lock, worktree, root } = await unlocked();
    expect(answer).toEqual({ projects: [expect.objectContaining({ projectId: "p-quiz", access: "open", runsBrowsers: true, compared: true }), expect.objectContaining({ projectId: "p-notes", access: "read-only", runsBrowsers: false, compared: false })] });
    expect(readFileSync(lock.shellLock(worktree) ?? "", "utf8")).toBe("");
    expect(readFileSync(lock.shellLock(root) ?? "", "utf8")).toContain("(deny file-write*");
    expect(lock.lockOf(join(root, "notes/rules.md"))).toBe(join(root, "notes"));
  });

  test("a change made in a turn is found and told, with its files", async () => {
    const { begins, ends, cards, shell, root } = await unlocked();
    await begins();
    expect(shell(`echo more >> "${root}/notes/rules.md"; mkdir "${root}/notes/deep"; echo x > "${root}/notes/deep/new.md"`).status).toBe(0);
    await ends();
    expect(cards).toEqual([expect.objectContaining({ title: "Files changed in Notes, which is read-only", task: "ab12cd34" })]);
    expect(cards[0]?.paragraphs.slice(1).sort()).toEqual(["Added: deep/", "Added: deep/new.md", "Changed: rules.md"]);
    // Told once: the next turn starts from what is there now.
    await begins();
    await ends();
    expect(cards).toHaveLength(1);
  });

  test("a command that goes on after the turn is waited for", async () => {
    const { begins, ends, cards, root } = await unlocked();
    await begins();
    await ends(true);
    writeFileSync(join(root, "notes/late.md"), "Late\n");
    expect(cards).toEqual([]);
    await ends();
    expect(cards[0]?.paragraphs).toContain("Added: late.md");
  });

  test("nothing is said of reading, also in a git project, nor where the lock is on", async () => {
    const { begins, ends, cards, choose, quiz, repo, root, shell, git, notes } = await unlocked();
    await begins();
    shell(`cat "${root}/notes/rules.md"`);
    await ends();
    await setAccess({ workspace: root, git }, notes, "open");
    await choose(quiz, "read-only");
    await begins(join(root, "quizlab"));
    execFileSync("git", ["-C", repo, "status"]);
    await ends();
    expect(cards).toEqual([]);
  });

  test("a folder with more files than are compared says so", async () => {
    const { begins, ends, said, cards, root } = await unlocked(1);
    await begins();
    writeFileSync(join(root, "notes/zz.md"), "New\n");
    await ends();
    expect(cards).toEqual([]);
    expect(said.join()).toContain("changes in it are not all found");
  });
});
