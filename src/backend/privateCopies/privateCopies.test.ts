import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { type BranchLook, copiesInBranch, copiesInHistory, SMALLEST } from "./privateCopies.ts";
import { putBack, takeOut } from "./takeOut.ts";

/** Lines no two notes share but for `shared`. */
const note = (about: string, lines = 30, shared = ""): string => shared + Array.from({ length: lines }, (_, at) => `Line ${at} of the note on ${about}, number ${at * 7}.\n`).join("");
const withLine = (text: string, at: number, line: string): string => text.split("\n").map((old, index) => (index === at ? line : old)).join("\n");
const PICTURE = Buffer.from(Array.from({ length: 4000 }, (_, at) => (at * 31) % 256));

/** A project with a `private/`, a workspace beside it, and a branch in a worktree of its own. */
function setUp() {
  const root = tempFolder();
  const project = join(root, "quizlab");
  const worktree = join(root, "quizlab-wt");
  const knowledge = join(root, "Knowledge");
  const crew = join(root, "Apps/pomade-crew");
  for (const folder of [project, knowledge]) mkdirSync(folder);
  const write = (path: string, content: string | Buffer): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  const gitIn = (folder: string) => (...args: string[]) => execFileSync("git", ["-C", folder, "-c", "user.name=Nora", "-c", "user.email=user@example.com", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const git = gitIn(worktree);
  const main = gitIn(project);
  main("init", "-q", "-b", "main");
  write(join(project, ".gitignore"), "/private/\n");
  write(join(project, "README.md"), note("the public readme"));
  write(join(project, "src/app.ts"), note("the app"));
  const commitMain = (): void => {
    main("add", "-A");
    main("commit", "-qm", "Main");
  };
  commitMain();
  main("worktree", "add", "-q", "-b", "work", worktree);
  const look = (more: Partial<BranchLook> = {}): BranchLook => ({
    worktree,
    base: "main",
    folders: [{ path: join(project, "private"), mayBeMissing: true }, { path: knowledge }, { path: crew, mayBeMissing: true }],
    putBack: [],
    ...more,
  });
  return {
    project,
    worktree,
    knowledge,
    crew,
    git,
    main,
    commitMain,
    look,
    hidden: (path: string, content: string | Buffer) => write(join(project, "private", path), content),
    write,
    /** Writes files on the branch and commits them. */
    commit(files: Record<string, string | Buffer>): string {
      for (const [path, content] of Object.entries(files)) write(join(worktree, path), content);
      git("add", "-A");
      git("commit", "-qm", "Work");
      return git("rev-parse", "HEAD");
    },
    async found(more?: Partial<BranchLook>) {
      const looked = await copiesInBranch(look(more));
      if (!looked.ok) throw new Error(looked.reason);
      return looked;
    },
  };
}

it("finds a copy under a new name, one with a few lines changed, a picture, and files of the other folders", async () => {
  const { project, knowledge, crew, hidden, write, commit, found } = setUp();
  hidden("notes/plan.md", note("the plan"));
  hidden("ideas.md", note("ideas"));
  hidden("photo.png", PICTURE);
  write(join(knowledge, "wiki/garden.md"), note("the garden"));
  write(join(crew, "tasks/brief.md"), note("a brief"));
  const head = commit({
    "docs/roadmap.md": note("the plan"),
    "docs/ideas.md": withLine(withLine(note("ideas"), 3, "Other words"), 9, "And others"),
    "docs/picture.png": PICTURE,
    "docs/garden.md": note("the garden"),
    "docs/task.md": note("a brief"),
    "src/quiz.ts": note("the quiz"),
  });
  const looked = await found();
  expect(looked.head).toBe(head);
  expect(looked.copies.map(({ path, original, same, change }) => [path, original, same, change])).toEqual([
    ["docs/garden.md", join(knowledge, "wiki/garden.md"), true, "new"],
    ["docs/ideas.md", join(project, "private/ideas.md"), false, "new"],
    ["docs/picture.png", join(project, "private/photo.png"), true, "new"],
    ["docs/roadmap.md", join(project, "private/notes/plan.md"), true, "new"],
    ["docs/task.md", join(crew, "tasks/brief.md"), true, "new"],
  ]);
});

it("names the most alike of several originals", async () => {
  const { project, hidden, commit, found } = setUp();
  hidden("a.md", withLine(note("the plan"), 1, "An older line"));
  hidden("b.md", note("the plan"));
  commit({ "docs/plan.md": note("the plan") });
  expect((await found()).copies).toMatchObject([{ original: join(project, "private/b.md"), same: true, similarity: 1 }]);
});

it("does not take shared boilerplate, a changed picture, or an empty or very short file for a copy", async () => {
  const { hidden, commit, found } = setUp();
  const frame = "---\nkind: note\nstatus: open\nowner: nobody\n---\n# Heading\n\n## Goal\n\n## Scope\n\n## Acceptance\n";
  hidden("ticket.md", note("a private matter", 12, frame));
  hidden("photo.png", PICTURE);
  hidden("empty.md", "");
  hidden("ignore", "*\n");
  hidden("short.txt", "x".repeat(SMALLEST - 1));
  const other = Buffer.from(PICTURE);
  other[2000] = 1;
  commit({ "docs/ticket.md": note("something public", 12, frame), "docs/photo.png": other, "docs/empty.md": "", "docs/ignore": "*\n", "docs/short.txt": "x".repeat(SMALLEST - 1) });
  expect((await found()).copies).toEqual([]);
  hidden("long-enough.txt", "x".repeat(SMALLEST));
  commit({ "docs/long-enough.txt": "x".repeat(SMALLEST) });
  expect((await found()).copies.map(({ path }) => path)).toEqual(["docs/long-enough.txt"]);
});

it("finds a file of main whose content was replaced, and a renamed one with a private content", async () => {
  const { hidden, commit, git, found } = setUp();
  hidden("plan.md", note("the plan"));
  hidden("ideas.md", note("ideas"));
  git("mv", "src/app.ts", "src/main.ts");
  commit({ "README.md": note("the plan"), "src/main.ts": note("ideas") });
  expect((await found()).copies).toMatchObject([
    { path: "README.md", change: "replaced", same: true },
    { path: "src/main.ts", change: "new", same: true },
  ]);
});

it("leaves alone what main holds already: unchanged, edited, renamed or copied", async () => {
  const { project, hidden, main, commitMain, git, commit, found, write } = setUp();
  // Public files with a twin among the private ones.
  for (const name of ["one", "two", "three", "four"]) {
    write(join(project, `docs/${name}.md`), note(name));
    hidden(`${name}.md`, note(name));
  }
  commitMain();
  git("merge", "-q", "--ff-only", main("rev-parse", "main"));
  git("mv", "docs/three.md", "docs/moved.md");
  commit({ "docs/two.md": withLine(note("two"), 4, "A line of the branch"), "docs/copy.md": note("four"), "docs/moved.md": withLine(note("three"), 4, "A line of the branch") });
  expect((await found()).copies).toEqual([]);
  // The private twin has grown apart, and the branch brings that very version.
  const grown = withLine(note("one"), 2, "A line nobody has seen");
  hidden("one.md", grown);
  commit({ "docs/one.md": grown });
  expect((await found()).copies).toMatchObject([{ path: "docs/one.md", change: "replaced", same: true }]);
});

it("counts from where the branch left main, not from main as it is now", async () => {
  const { project, hidden, commitMain, commit, found, write } = setUp();
  hidden("plan.md", note("the plan"));
  commit({ "src/quiz.ts": note("the quiz") });
  write(join(project, "docs/plan.md"), note("the plan"));
  commitMain();
  expect((await found()).copies).toEqual([]);
});

it("does not count a file the Owner put back, until its content changes or it goes to another path", async () => {
  const { hidden, commit, found } = setUp();
  hidden("plan.md", note("the plan"));
  commit({ "docs/plan.md": note("the plan") });
  const back = (await found()).copies;
  expect(back).toHaveLength(1);
  expect((await found({ putBack: back })).copies).toEqual([]);
  commit({ "docs/again.md": note("the plan") });
  expect((await found({ putBack: back })).copies.map(({ path }) => path)).toEqual(["docs/again.md"]);
  commit({ "docs/plan.md": withLine(note("the plan"), 2, "Changed") });
  expect((await found({ putBack: back })).copies.map(({ path }) => path)).toEqual(["docs/again.md", "docs/plan.md"]);
});

it("looks at the commit it is given", async () => {
  const { hidden, commit, found } = setUp();
  hidden("plan.md", note("the plan"));
  const first = commit({ "src/quiz.ts": note("the quiz") });
  commit({ "docs/plan.md": note("the plan") });
  expect(await found({ head: first })).toMatchObject({ head: first, copies: [] });
});

it("skips .git and node_modules, follows no symlink inside a folder, and takes a symlink the branch adds for no copy", async () => {
  const { project, knowledge, worktree, hidden, commit, found, write } = setUp();
  hidden("nested/.git/config.md", note("git data"));
  hidden("node_modules/pack/readme.md", note("a package"));
  hidden("kept.md", note("kept"));
  write(join(dirname(project), "elsewhere/far.md"), note("far away"));
  symlinkSync(join(dirname(project), "elsewhere"), join(knowledge, "elsewhere"));
  // A link that leads back up would never end if it were followed.
  symlinkSync(knowledge, join(knowledge, "round"));
  symlinkSync(join(project, "private/kept.md"), join(worktree, "link.md"));
  commit({ "docs/a.md": note("git data"), "docs/b.md": note("a package"), "docs/c.md": note("far away") });
  expect((await found()).copies).toEqual([]);
});

it("compares with a folder that is itself reached by a symlink", async () => {
  const { project, commit, found, write } = setUp();
  const real = join(dirname(project), "elsewhere");
  write(join(real, "plan.md"), note("the plan"));
  symlinkSync(real, join(project, "private"));
  commit({ "docs/plan.md": note("the plan") });
  expect((await found()).copies).toMatchObject([{ path: "docs/plan.md", original: join(real, "plan.md") }]);
});

it("handles names with spaces, quotes, new lines and other letters", async () => {
  const { hidden, commit, found, look, worktree } = setUp();
  const names = ['docs/a "quoted" name.md', "docs/план и été.md", "docs/two\nlines.md", " lead\tand tab.md"];
  names.forEach((_name, at) => hidden(`${at}.md`, note(`text ${at}`)));
  commit(Object.fromEntries(names.map((name, at) => [name, note(`text ${at}`)])));
  const looked = await found();
  expect(looked.copies.map(({ path }) => path).sort()).toEqual([...names].sort());
  const inHistory = await copiesInHistory(look());
  expect(inHistory.ok && inHistory.copies).toHaveLength(names.length);
  expect(await takeOut(worktree, looked)).toMatchObject({ ok: true });
  for (const name of names) expect(existsSync(join(worktree, name))).toBe(false);
});

it("says it could not look, and why: a missing folder, an unreadable folder or file, a file for a folder, git", async () => {
  const { project, knowledge, hidden, commit, look } = setUp();
  commit({ "docs/plan.md": note("the plan") });
  const lock = (path: string): void => {
    chmodSync(path, 0o000);
    onTestFinished(() => (existsSync(path) ? chmodSync(path, 0o700) : undefined));
  };
  // A project with no private/ is normal.
  expect(await copiesInBranch(look())).toMatchObject({ ok: true, copies: [] });

  hidden("deep/plan.md", note("the plan"));
  const file = join(project, "private/deep/plan.md");
  lock(file);
  expect(await copiesInBranch(look())).toEqual({ ok: false, cause: "unreadable", path: file, reason: `${file} cannot be read (EACCES).` });
  chmodSync(file, 0o600);
  lock(dirname(file));
  expect(await copiesInBranch(look())).toMatchObject({ ok: false, cause: "unreadable", path: dirname(file) });
  expect(await copiesInHistory(look())).toMatchObject({ ok: false, cause: "unreadable", path: dirname(file) });
  chmodSync(dirname(file), 0o700);

  expect(await copiesInBranch(look({ folders: [{ path: file }] }))).toMatchObject({ ok: false, cause: "unreadable", path: file });
  expect(await copiesInBranch(look({ base: "no-such-branch" }))).toMatchObject({ ok: false, cause: "git", reason: expect.stringContaining("git merge-base failed") });
  expect(await copiesInBranch(look({ worktree: join(project, "nowhere") }))).toMatchObject({ ok: false, cause: "git" });

  rmSync(knowledge, { recursive: true });
  expect(await copiesInBranch(look())).toEqual({ ok: false, cause: "missing", path: knowledge, reason: `${knowledge} is not there.` });
  symlinkSync(join(project, "nowhere"), knowledge);
  expect(await copiesInBranch(look())).toMatchObject({ ok: false, cause: "unreadable", path: knowledge });
});

it("finds a copy in any commit of the branch, also one a later commit removed or changed", async () => {
  const { project, hidden, worktree, git, commit, look, found } = setUp();
  hidden("plan.md", note("the plan"));
  hidden("ideas.md", note("ideas"));
  commit({ "docs/plan.md": note("the plan"), "docs/ideas.md": note("ideas") });
  const [plan] = (await found()).copies.filter(({ path }) => path === "docs/plan.md");
  rmSync(join(worktree, "docs/plan.md"));
  commit({ "docs/ideas.md": note("something else") });
  expect((await found()).copies).toEqual([]);
  expect(await copiesInHistory(look())).toMatchObject({
    ok: true,
    copies: expect.arrayContaining([expect.objectContaining({ path: "docs/plan.md", original: join(project, "private/plan.md"), same: true }), expect.objectContaining({ path: "docs/ideas.md" })]),
  });
  expect(await copiesInHistory(look({ putBack: plan ? [plan] : [] }))).toMatchObject({ copies: [{ path: "docs/ideas.md" }] });
  // One commit with the branch's last state sends none of it.
  const squashed = git("commit-tree", "HEAD^{tree}", "-p", "main", "-m", "All of it");
  expect(await copiesInHistory(look({ head: squashed }))).toMatchObject({ ok: true, head: squashed, copies: [] });
});

it("takes the copies out with one commit of its own: a new file goes, main's content comes back, the rest stays", async () => {
  const { project, worktree, hidden, git, commit, found } = setUp();
  hidden("plan.md", note("the plan"));
  hidden("ideas.md", note("ideas"));
  const head = commit({ "docs/plan.md": note("the plan"), "README.md": note("ideas"), "src/quiz.ts": note("the quiz") });
  // Hooks that would change the commit or refuse it, and a project that signs.
  mkdirSync(join(project, "hooks"));
  for (const hook of ["pre-commit", "commit-msg", "prepare-commit-msg", "post-commit", "post-merge", "reference-transaction"]) writeFileSync(join(project, "hooks", hook), `#!/bin/sh\ntouch "${project}/hook-ran"\nexit 1\n`, { mode: 0o755 });
  git("config", "core.hooksPath", join(project, "hooks"));
  git("config", "commit.gpgSign", "true");
  const taken = await takeOut(worktree, await found());
  expect(taken).toEqual({ ok: true, head: git("rev-parse", "work") });
  expect(git("rev-parse", "HEAD^")).toBe(head);
  expect(git("log", "-1", "--format=%an <%ae>%n%B")).toBe("Pomade Crew <pomade-crew@localhost>\nLeave out copies of private files");
  expect(git("diff", "--name-status", "main", "HEAD")).toBe("A\tsrc/quiz.ts");
  expect(readFileSync(join(worktree, "README.md"), "utf8")).toBe(note("the public readme"));
  expect(existsSync(join(worktree, "docs"))).toBe(false);
  expect(git("status", "--porcelain")).toBe("");
  expect(existsSync(join(project, "hook-ran"))).toBe(false);
  // The originals stay, and there is nothing left to take out.
  expect(readFileSync(join(project, "private/plan.md"), "utf8")).toBe(note("the plan"));
  const again = await found();
  expect(again.copies).toEqual([]);
  expect(await takeOut(worktree, again)).toEqual({ ok: true, head: again.head });
});

it("takes nothing out of a worktree with uncommitted work, on no branch, or with a commit it has not seen", async () => {
  const { worktree, hidden, git, commit, found } = setUp();
  hidden("plan.md", note("the plan"));
  const head = commit({ "docs/plan.md": note("the plan") });
  const looked = await found();
  const extra = join(worktree, "unsaved.txt");
  writeFileSync(extra, "mine");
  // A project may tell git not to show untracked files.
  git("config", "status.showUntrackedFiles", "no");
  expect(await takeOut(worktree, looked)).toMatchObject({ ok: false, cause: "busy", reason: expect.stringContaining("uncommitted work: unsaved.txt.") });
  expect(readFileSync(extra, "utf8")).toBe("mine");
  git("add", "unsaved.txt");
  expect(await takeOut(worktree, looked)).toMatchObject({ ok: false, cause: "busy" });
  expect(git("diff", "--cached", "--name-only")).toBe("unsaved.txt");
  expect(git("rev-parse", "HEAD")).toBe(head);

  git("commit", "-qm", "More");
  expect(await takeOut(worktree, looked)).toMatchObject({ ok: false, cause: "behind" });
  git("reset", "-q", "--hard", head);
  git("checkout", "-q", "--detach");
  expect(await takeOut(worktree, looked)).toMatchObject({ ok: false, cause: "busy", reason: expect.stringContaining("on no branch") });
  expect(git("rev-parse", "work")).toBe(head);
});

it("puts files back as they were, with one commit however often it is asked", async () => {
  const { worktree, hidden, git, commit, found } = setUp();
  hidden("run.sh", note("the run"));
  hidden("ideas.md", note("ideas"));
  writeFileSync(join(worktree, "run.sh"), note("the run"), { mode: 0o755 });
  const head = commit({ "README.md": note("ideas"), "src/quiz.ts": note("the quiz") });
  const looked = await found();
  const taken = await takeOut(worktree, looked);
  if (!taken.ok) throw new Error(taken.reason);
  const back = await putBack(worktree, taken.head, looked.copies);
  expect(back).toEqual({ ok: true, head: git("rev-parse", "work") });
  expect(git("diff", "--name-only", head, "HEAD")).toBe("");
  expect(git("ls-files", "-s", "run.sh")).toMatch(/^100755/);
  expect(git("rev-parse", "HEAD^")).toBe(taken.head);
  expect(git("status", "--porcelain")).toBe("");
  expect(await putBack(worktree, taken.head, looked.copies)).toEqual(back);
  expect(git("rev-list", "--count", "main..work")).toBe("3");
});

it.each([
  ["commits", 'printf mine > more.txt; "$git" add more.txt; "$git" -c user.name=Nora -c user.email=user@example.com commit -qm More', false],
  ["changes a copy", "printf mine > docs/plan.md", false],
  ["saves another file", "printf mine > more.txt", true],
])("keeps what the crewmate does while the commit is made: it %s", async (_what, script, taken) => {
  const { project, worktree, hidden, git, commit, found } = setUp();
  hidden("plan.md", note("the plan"));
  commit({ "docs/plan.md": note("the plan") });
  const looked = await found();
  // A git in front of the real one that lets the crewmate act right before Crew's commit is made.
  const real = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const bin = join(dirname(project), "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), `#!/bin/sh\ngit="${real}"\ncase " $* " in *" commit-tree "*) (unset GIT_INDEX_FILE; cd "${worktree}"; ${script}) ;; esac\nexec "$git" "$@"\n`, { mode: 0o755 });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  onTestFinished(() => void (process.env.PATH = path));
  const answer = await takeOut(worktree, looked);
  process.env.PATH = path;
  expect(answer).toMatchObject(taken ? { ok: true } : { ok: false, cause: "git" });
  if (script.includes("commit")) {
    expect(git("log", "-1", "--format=%s")).toBe("More");
    expect(git("status", "--porcelain")).toBe("");
  } else if (taken) {
    expect(git("status", "--porcelain")).toBe("?? more.txt");
    expect(git("diff", "--name-only", "main", "HEAD")).toBe("");
  } else {
    expect(git("rev-parse", "HEAD")).toBe(looked.head);
    expect(readFileSync(join(worktree, "docs/plan.md"), "utf8")).toBe("mine");
  }
});

it("leaves the branch and the files as they were when git cannot move it", async () => {
  const { worktree, hidden, git, commit, found } = setUp();
  hidden("plan.md", note("the plan"));
  const head = commit({ "docs/plan.md": note("the plan") });
  const looked = await found();
  const lock = join(git("rev-parse", "--absolute-git-dir"), "index.lock");
  writeFileSync(lock, "");
  expect(await takeOut(worktree, looked)).toMatchObject({ ok: false, cause: "git", reason: expect.stringContaining("git merge failed") });
  renameSync(lock, `${lock}-gone`);
  expect(git("rev-parse", "HEAD")).toBe(head);
  expect(git("status", "--porcelain")).toBe("");
});
