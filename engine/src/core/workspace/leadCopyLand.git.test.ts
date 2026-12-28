/** The merge into a team lead's working copy, and what a quit in the middle of it leaves (`leadCopyLand.ts`), over real git. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { gitRepo } from "../../../tests/helpers/crewHarnessGit";
import { landInLeadCopy } from "./leadCopyLand";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

const MARK = "refs/infinitary/merging/task-1";

/** The lead's copy on its branch, and a crewmate's branch that changes one file, adds one and removes one. */
function world() {
  const { dir } = gitRepo("quizlab");
  const git = (...args: string[]): string =>
    execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@localhost", ...args], { encoding: "utf8" }).trim();
  git("config", "user.name", "Test");
  git("config", "user.email", "test@localhost");
  const write = (file: string, text: string): void => writeFileSync(join(dir, file), text);
  const read = (file: string): string | undefined => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8") : undefined);
  const commit = (message: string): string => {
    git("add", "-A");
    git("commit", "-qm", message);
    return git("rev-parse", "HEAD");
  };
  git("checkout", "-qb", "fm/lead");
  write("fees.md", "One\n");
  write("old.md", "Old\n");
  write("mine.md", "Mine\n");
  const from = commit("feat: fees");
  git("checkout", "-qb", "fm/crew");
  write("fees.md", "Two\n");
  write("new.md", "New\n");
  rmSync(join(dir, "old.md"));
  const head = commit("feat: move");
  git("checkout", "-q", "fm/lead");
  const check = vi.fn();
  const land = () => landInLeadCopy({ taskId: "task-1", copy: { branch: "fm/lead", dir }, branch: "fm/crew", head, message: "feat: move the fees", check });
  /** What a quit leaves once the merge is made and marked, and nothing or some of it is written. */
  const cutOff = (): string => {
    const made = git("commit-tree", `${head}^{tree}`, "-p", from, "-p", head, "-m", "feat: move the fees");
    git("update-ref", MARK, made);
    return made;
  };
  const marks = (): string => git("for-each-ref", "refs/infinitary/merging");
  return { dir, git, write, read, commit, from, head, land, check, cutOff, marks };
}

it("is one merge commit with the crewmate's behind it, once however often it is asked", async () => {
  const { land, git, from, head, read, marks, check } = world();
  const { mode, landed } = await land();
  expect(mode).toBe("merge");
  expect(landed).toEqual({ sha: git("rev-parse", "fm/lead"), from });
  expect(git("log", "-1", "--format=%P%n%s")).toBe(`${from} ${head}\nfeat: move the fees`);
  expect([read("fees.md"), read("new.md"), read("old.md")]).toEqual(["Two\n", "New\n", undefined]);
  expect(marks()).toBe("");
  expect(check).toHaveBeenCalledOnce();
  expect(await land()).toEqual({ mode: "fast-forward" });
  expect(git("rev-parse", "fm/lead")).toBe(landed?.sha);
});

it("a last look that says no leaves everything as it was", async () => {
  const { land, git, from, check, marks } = world();
  check.mockImplementation(() => {
    throw new Error("the card changed");
  });
  await expect(land()).rejects.toThrow("the card changed");
  expect(git("rev-parse", "fm/lead")).toBe(from);
  expect(git("status", "--porcelain")).toBe("");
  expect(marks()).toBe("");
});

it.each([
  ["no file", () => {}],
  ["the changed one", ({ write }: ReturnType<typeof world>) => write("fees.md", "Two\n")],
  ["the new and the removed one", ({ write, dir }: ReturnType<typeof world>) => {
    write("new.md", "New\n");
    rmSync(join(dir, "old.md"));
  }],
])("goes on after a quit that had written %s", async (_what, written) => {
  const at = world();
  at.cutOff();
  written(at);
  await at.land();
  expect(at.git("log", "-1", "--format=%P")).toBe(`${at.from} ${at.head}`);
  expect([at.read("fees.md"), at.read("new.md"), at.read("old.md")]).toEqual(["Two\n", "New\n", undefined]);
  expect(at.git("status", "--porcelain")).toBe("");
  expect(at.marks()).toBe("");
});

it("leaves the lead's own edits beside a cut-off merge, and names them", async () => {
  const { land, cutOff, write, read, git, from } = world();
  cutOff();
  write("fees.md", "Two\n");
  write("mine.md", "Edited\n");
  await expect(land()).rejects.toThrow(/cut off, and mine\.md in your working copy is neither/);
  expect(read("mine.md")).toBe("Edited\n");
  expect(git("rev-parse", "fm/lead")).toBe(from);
});

it("a mark of a merge that was done, or never began on this branch, changes nothing", async () => {
  const { land, cutOff, git, commit, write, read, marks } = world();
  const made = cutOff();
  write("plan.md", "Plan\n");
  commit("docs: plan");
  await land();
  expect(git("merge-base", "--is-ancestor", "fm/crew", "fm/lead")).toBe("");
  expect(read("plan.md")).toBe("Plan\n");
  expect(marks()).toBe("");
  git("update-ref", MARK, made);
  await land();
  expect(read("fees.md")).toBe("Two\n");
});

it("waits for a merge of the lead's own, another branch and what is not committed", async () => {
  const { land, git, write, commit, from } = world();
  write("fees.md", "Mine\n");
  await expect(land()).rejects.toThrow(/Your working copy has uncommitted changes/);
  git("checkout", "-q", "fees.md");
  git("checkout", "-qb", "fm/side", from);
  await expect(land()).rejects.toThrow("not on fm/lead");
  write("mine.md", "Side\n");
  commit("feat: side");
  git("checkout", "-q", "fm/lead");
  write("mine.md", "Lead\n");
  commit("feat: lead");
  expect(() => git("merge", "-q", "fm/side")).toThrow();
  await expect(land()).rejects.toThrow("in the middle of a merge of your own");
});
