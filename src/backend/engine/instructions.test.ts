import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { givenText } from "../../engine/givenText.ts";
import { crewInstructions, importsOf } from "./instructions.ts";

let root = "";
let said: string[] = [];
const file = (path: string, text: string): string => {
  const at = join(root, path);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text);
  return at;
};
/** What the crew reads as its agents get it, one text. */
const made = () => {
  const { common, forFolder } = parts();
  return { common: () => givenText(common()), forFolder: (cwd: string) => givenText(forFolder(cwd)) };
};
const parts = () => crewInstructions({ workspace: join(root, "ws"), agentFolder: join(root, "ws/Agents/Crew-agent"), home: join(root, "home"), say: (words) => void said.push(words) });
/** The files a text is of, in its order. */
const filesOf = (text: string | undefined): string[] => [...(text ?? "").matchAll(/^Contents of (.+):$/gm)].map(([, path = ""]) => path.slice(root.length + 1));

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "crew-instructions-test-")));
  said = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("the imports of a text", () => {
  it("are the paths after an @ at a line's start or after a space", () => {
    expect(importsOf("@a.md\nsee @docs/b.md and @~/c.md, @/d.md @./e.md @../f.md")).toEqual(["a.md", "docs/b.md", "~/c.md,", "/d.md", "./e.md", "../f.md"]);
    expect(importsOf("write to nora@example.com")).toEqual([]);
    expect(importsOf("@my\\ notes.md @part.md#one @part.md#two")).toEqual(["my notes.md", "part.md"]);
  });

  it("are none in code", () => {
    expect(importsOf("`@a.md` and ``x ` @b.md`` @c.md")).toEqual(["c.md"]);
    expect(importsOf("```\n@a.md\n```\n@b.md\n~~~~ md\n@c.md\n~~~\n@d.md\n~~~~\n@e.md")).toEqual(["b.md", "e.md"]);
  });
});

describe("what the crew reads", () => {
  it("is kept apart by file, each import with the file that names it", () => {
    file("ws/Agents/Crew-agent/CLAUDE.md", "be brief\n");
    const workspace = file("ws/CLAUDE.md", "the workspace\n@rules/me.md\n@gone.md");
    const me = file("ws/rules/me.md", "about Nora\n@more.md");
    const more = file("ws/rules/more.md", "more of Nora");
    const given = parts().common() ?? [];
    expect(given.filter(({ from }) => from.kind === "file")).toEqual([
      { from: { kind: "file", path: join(root, "ws/Agents/Crew-agent/CLAUDE.md") }, text: "be brief" },
      { from: { kind: "file", path: workspace }, text: "the workspace\n@rules/me.md\n@gone.md" },
      { from: { kind: "file", path: me, importedBy: workspace }, text: "about Nora\n@more.md" },
      { from: { kind: "file", path: more, importedBy: me }, text: "more of Nora" },
    ]);
    expect(givenText(given)).toBe(given.filter(({ from }) => from.kind === "file").map(({ from, text }) => `Contents of ${from.kind === "file" ? from.path : ""}:\n\n${text}`).join("\n\n"));
  });

  it("is its own agent's instructions, the workspace's, those on the way and the project's, in this order", () => {
    file("ws/Agents/Crew-agent/CLAUDE.md", "be brief");
    file("ws/CLAUDE.md", "the workspace");
    file("ws/Projects/CLAUDE.md", "all projects");
    file("ws/Projects/quizlab/CLAUDE.md", "the project");
    file("ws/Projects/quizlab/src/CLAUDE.md", "a part of it");
    file("home/.claude/CLAUDE.md", "a person's own");
    const text = made().forFolder(join(root, "ws/Projects/quizlab"));
    expect(filesOf(text)).toEqual(["ws/Agents/Crew-agent/CLAUDE.md", "ws/CLAUDE.md", "ws/Projects/CLAUDE.md", "ws/Projects/quizlab/CLAUDE.md"]);
    expect(text).toContain("be brief");
    expect(filesOf(made().common())).toEqual(["ws/Agents/Crew-agent/CLAUDE.md", "ws/CLAUDE.md"]);
    expect(said).toEqual([]);
  });

  it("is AGENTS.md only where there is no CLAUDE.md", () => {
    file("ws/AGENTS.md", "one");
    file("ws/quizlab/AGENTS.md", "two");
    file("ws/quizlab/.claude/CLAUDE.md", "three");
    expect(filesOf(made().forFolder(join(root, "ws/quizlab")))).toEqual(["ws/AGENTS.md", "ws/quizlab/.claude/CLAUDE.md"]);
  });

  it("is nothing where nothing is written", () => {
    mkdirSync(join(root, "ws/quizlab"), { recursive: true });
    expect(made().common()).toBeUndefined();
    expect(made().forFolder(join(root, "ws/quizlab"))).toBeUndefined();
  });

  it("follows imports from the file that holds them, four times, and takes each file once", () => {
    file("ws/CLAUDE.md", "@rules/one.md @~/own.md");
    file("ws/rules/one.md", "@two.md @../CLAUDE.md");
    file("ws/rules/two.md", "@three.md");
    file("ws/rules/three.md", "@four.md @one.md");
    file("ws/rules/four.md", "@five.md");
    file("ws/rules/five.md", "too far");
    file("home/own.md", "from home");
    expect(filesOf(made().common())).toEqual(["ws/CLAUDE.md", "ws/rules/one.md", "ws/rules/two.md", "ws/rules/three.md", "ws/rules/four.md", "home/own.md"]);
    expect(said).toEqual([]);
  });

  it("says once which import is missing, and nothing of a name that is no path", () => {
    file("ws/CLAUDE.md", "ask @nora, read @gone.md");
    file("ws/pic.png", "a\0b");
    const each = made();
    each.common();
    each.common();
    expect(said).toEqual([`${join(root, "ws/CLAUDE.md")} imports gone.md, which cannot be read; the crew works without it`]);
  });

  it("reads a working copy's own files, and from the project what only its folder has", () => {
    file("ws/Projects/CLAUDE.md", "all projects");
    file("ws/Projects/quizlab/CLAUDE.md", "as on main");
    file("ws/Projects/quizlab/private/rules.md", "kept out of git");
    file("ws/Projects/shared.md", "beside the project");
    file("ws/copies/t-1/.git", `gitdir: ${join(root, "ws/Projects/quizlab/.git/worktrees/t-1")}\n`);
    file("ws/copies/t-1/CLAUDE.md", "as on the branch\n@private/rules.md\n@../shared.md");
    const text = made().forFolder(join(root, "ws/copies/t-1"));
    expect(filesOf(text)).toEqual(["ws/Projects/CLAUDE.md", "ws/copies/t-1/CLAUDE.md", "ws/Projects/quizlab/private/rules.md", "ws/Projects/shared.md"]);
    expect(text).not.toContain("as on main");
  });
});
