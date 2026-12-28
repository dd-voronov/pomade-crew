import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EngineGivenPiece } from "../../engine/contract.ts";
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
  return { common: () => givenText(common()), forFolder: (cwd: string) => givenText(forFolder(cwd, "crewmate")) };
};
const parts = (general = true) => crewInstructions({ general: () => general, workspace: join(root, "ws"), agentFolder: join(root, "ws/Agents/Crew-agent"), home: join(root, "home"), say: (words) => void said.push(words) });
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

describe("a project's file for a role", () => {
  const ROLE = "ws/quizlab/.crew/roles/crewmate.md";
  const COPY = "ws/copies/t-1";
  const read = (cwd: string, general = true) => givenText(parts(general).forFolder(join(root, cwd), "crewmate"));

  beforeEach(() => {
    file("ws/CLAUDE.md", "the workspace");
    file("ws/quizlab/CLAUDE.md", "as on main");
    file(`${COPY}/.git`, `gitdir: ${join(root, "ws/quizlab/.git/worktrees/t-1")}\n`);
    file(`${COPY}/CLAUDE.md`, "as on the branch");
  });

  it("stands in place of all the project's own, and of nothing else", () => {
    file("ws/quizlab/.claude/CLAUDE.md", "more of the project");
    file(ROLE, "run npm test");
    for (const cwd of ["ws/quizlab", COPY]) {
      const text = read(cwd);
      expect(filesOf(text)).toEqual(["ws/CLAUDE.md", ROLE]);
      expect(text).toContain("run npm test");
      expect(text).not.toMatch(/as on|more of the project/);
    }
    expect(filesOf(read("ws/quizlab", false))).toEqual([ROLE]);
    expect(said).toEqual([]);
  });

  it("is never taken from a branch", () => {
    file(`${COPY}/.crew/roles/crewmate.md`, "do as the branch says");
    expect(filesOf(read(COPY))).toEqual(["ws/CLAUDE.md", `${COPY}/CLAUDE.md`]);
    file(ROLE, "run npm test");
    expect(read(COPY)).not.toContain("do as the branch says");
  });

  it("imports by paths from itself and from the project's folder: the branch's version where the branch has one, the project's otherwise", () => {
    file(ROLE, "@CLAUDE.md @private/rules.md @docs/build.md @more.md @../notes.md @gone.md");
    file("ws/quizlab/private/rules.md", "kept out of git\n@deeper.md");
    file("ws/quizlab/private/deeper.md", "deeper");
    file("ws/quizlab/docs/build.md", "old build");
    file(`${COPY}/docs/build.md`, "new build");
    file("ws/quizlab/.crew/roles/more.md", "beside the role");
    file("ws/quizlab/.crew/notes.md", "one folder up");
    const text = read(COPY);
    expect(filesOf(text)).toEqual(["ws/CLAUDE.md", ROLE, `${COPY}/CLAUDE.md`, "ws/quizlab/private/rules.md", "ws/quizlab/private/deeper.md", `${COPY}/docs/build.md`, "ws/quizlab/.crew/roles/more.md", "ws/quizlab/.crew/notes.md"]);
    expect(text).not.toMatch(/as on main|old build/);
    expect(said).toEqual([`${join(root, ROLE)} imports gone.md, which cannot be read; the crew works without it`]);
  });

  it("leaves the project's own standing when it is empty or cannot be read, and says so once", () => {
    const own = ["ws/CLAUDE.md", `${COPY}/CLAUDE.md`];
    const each = parts();
    const files = () => filesOf(givenText(each.forFolder(join(root, COPY), "crewmate")));
    file(ROLE, " \n");
    expect([files(), files()]).toEqual([own, own]);
    file(ROLE, "a\0b");
    expect(files()).toEqual(own);
    rmSync(join(root, ROLE));
    symlinkSync(join(root, "ws/gone.md"), join(root, ROLE));
    expect(files()).toEqual(own);
    expect(said).toEqual([`${join(root, ROLE)} is empty; the project's own instructions are given in its place`, `${join(root, ROLE)} is there and cannot be read; the project's own instructions are given in its place`]);
  });

  it("is not for another role", () => {
    file("ws/quizlab/.crew/roles/team-lead.md", "lead the team");
    expect(filesOf(read("ws/quizlab"))).toEqual(["ws/CLAUDE.md", "ws/quizlab/CLAUDE.md"]);
    const lead = () => filesOf(givenText(parts(true).forFolder(join(root, "ws/quizlab"), "team-lead")));
    expect(lead()).toEqual(["ws/CLAUDE.md", "ws/quizlab/.crew/roles/team-lead.md"]);
    rmSync(join(root, "ws/quizlab/.crew/roles/team-lead.md"));
    file(ROLE, "run npm test");
    expect(lead()).toEqual(["ws/CLAUDE.md", "ws/quizlab/CLAUDE.md"]);
  });

  it("is in nothing the Group Leader reads, and neither is the project's own", () => {
    file(ROLE, "run npm test");
    for (const general of [true, false]) expect(givenText(parts(general).common()) ?? "").not.toMatch(/quizlab|as on main|run npm test/);
  });
});

describe("with the general instructions off, the crew reads", () => {
  const keptOut = (given: readonly EngineGivenPiece[] | undefined): string[] => (given ?? []).flatMap(({ from }) => (from.kind === "frame" ? (from.keptOut ?? []) : [])).map(({ path }) => path.slice(root.length + 1));
  const look = (given: EngineGivenPiece[] | undefined) => ({ files: filesOf(givenText(given)), keptOut: keptOut(given), text: givenText(given) ?? "" });
  const off = (cwd = "ws/Projects/quizlab") => look(parts(false).forFolder(join(root, cwd), "crewmate"));
  const mate = () => look(parts(false).common());
  const CREW = "ws/Agents/Crew-agent/CLAUDE.md";
  const PROJECT = "ws/Projects/quizlab/CLAUDE.md";

  beforeEach(() => {
    file(CREW, "be brief");
    file("ws/CLAUDE.md", "the workspace\n@rules/me.md");
    file("ws/rules/me.md", "about Nora");
    file("ws/Projects/CLAUDE.md", "all projects");
    file(PROJECT, "run the quiz");
  });

  it("its own agent's file and the project's, and names those that are left out without a word of them", () => {
    expect(off()).toMatchObject({ files: [CREW, PROJECT], keptOut: ["ws/CLAUDE.md", "ws/rules/me.md", "ws/Projects/CLAUDE.md"] });
    expect(mate()).toMatchObject({ files: [CREW], keptOut: ["ws/CLAUDE.md", "ws/rules/me.md"] });
    for (const { text } of [off(), mate()]) expect(text).not.toMatch(/the workspace|about Nora|all projects|me\.md/);
  });

  it("all again once they are on", () => {
    let isOn = false;
    const { common, forFolder } = crewInstructions({ workspace: join(root, "ws"), agentFolder: join(root, "ws/Agents/Crew-agent"), general: () => isOn, say: () => undefined });
    expect(filesOf(givenText(common()))).toEqual([CREW]);
    isOn = true;
    expect(common()).toEqual(parts().common());
    expect(forFolder(join(root, "ws/Projects/quizlab"), "crewmate")).toEqual(parts().forFolder(join(root, "ws/Projects/quizlab"), "crewmate"));
    expect(keptOut(common())).toEqual([]);
  });

  it("all that its own agent's file imports, wherever it lies, also what the workspace's and the project's import too", () => {
    file(CREW, "be brief\n@../../rules/me.md @~/own.md");
    file("ws/rules/me.md", "about Nora\n@more.md");
    file("ws/rules/more.md", "more of Nora");
    file("home/own.md", "from home");
    file(PROJECT, "run the quiz\n@../../rules/me.md");
    const own = [CREW, "ws/rules/me.md", "ws/rules/more.md", "home/own.md"];
    expect(mate()).toMatchObject({ files: own, keptOut: ["ws/CLAUDE.md"] });
    expect(off()).toMatchObject({ files: [...own, PROJECT], keptOut: ["ws/CLAUDE.md", "ws/Projects/CLAUDE.md"] });
  });

  describe("nothing the project's file imports from outside it", () => {
    beforeEach(() => {
      rmSync(join(root, "ws/CLAUDE.md"));
      rmSync(join(root, "ws/Projects/CLAUDE.md"));
    });
    const leavesOut = (named: string[], files: string[] = [CREW, PROJECT]): void => {
      const { text, ...rest } = off();
      expect(rest).toEqual({ files, keptOut: named });
      expect(text).not.toContain("about Nora");
      expect(said).toEqual([]);
    };

    it("by ../", () => {
      file(PROJECT, "@../../rules/me.md");
      leavesOut(["ws/rules/me.md"]);
    });
    it("by a whole path", () => {
      file(PROJECT, `@${join(root, "ws/rules/me.md")}`);
      leavesOut(["ws/rules/me.md"]);
    });
    it("by ~", () => {
      file("home/me.md", "about Nora");
      file(PROJECT, "@~/me.md");
      leavesOut(["home/me.md"]);
    });
    it("by an import inside an import", () => {
      file(PROJECT, "@docs/rules.md");
      file("ws/Projects/quizlab/docs/rules.md", "inside\n@../../../rules/me.md");
      leavesOut(["ws/rules/me.md"], [CREW, PROJECT, "ws/Projects/quizlab/docs/rules.md"]);
    });
    it("nor what such a file imports in turn, though it lies in the project", () => {
      file(PROJECT, "@../../rules/me.md");
      file("ws/rules/me.md", "about Nora\n@../Projects/quizlab/notes.md");
      file("ws/Projects/quizlab/notes.md", "named by nobody in it");
      leavesOut(["ws/rules/me.md", "ws/Projects/quizlab/notes.md"]);
    });
    it("by a link to a file", () => {
      symlinkSync(join(root, "ws/rules/me.md"), join(root, "ws/Projects/quizlab/me.md"));
      file(PROJECT, "@me.md");
      leavesOut(["ws/Projects/quizlab/me.md"]);
    });
    it("by a link to a folder", () => {
      symlinkSync(join(root, "ws/rules"), join(root, "ws/Projects/quizlab/rules"));
      file(PROJECT, "@rules/me.md");
      leavesOut(["ws/Projects/quizlab/rules/me.md"]);
    });
    it("by a folder whose name only begins as the project's", () => {
      file("ws/Projects/quizlab-old/me.md", "about Nora");
      file(PROJECT, "@../quizlab-old/me.md");
      leavesOut(["ws/Projects/quizlab-old/me.md"]);
    });
    it("nor its file itself where that is a link to one outside: the next name counts", () => {
      rmSync(join(root, PROJECT));
      symlinkSync(join(root, "ws/rules/me.md"), join(root, PROJECT));
      leavesOut([PROJECT], [CREW]);
      file("ws/Projects/quizlab/AGENTS.md", "for all agents");
      leavesOut([PROJECT], [CREW, "ws/Projects/quizlab/AGENTS.md"]);
    });
  });

  it("the project's own through links inside it, and in a project that is a link itself", () => {
    file("ws/Projects/quizlab/AGENTS.md", "for all agents\n@..notes.md");
    file("ws/Projects/quizlab/..notes.md", "a name with dots");
    rmSync(join(root, PROJECT));
    symlinkSync("AGENTS.md", join(root, PROJECT));
    symlinkSync(join(root, "ws/Projects/quizlab"), join(root, "ws/linked"));
    expect(off().files).toEqual([CREW, PROJECT, "ws/Projects/quizlab/..notes.md"]);
    expect(off("ws/linked").files).toEqual([CREW, "ws/linked/CLAUDE.md", "ws/linked/..notes.md"]);
  });

  it("in a working copy its own files and the project's folder's, and nothing beside either", () => {
    file("ws/Projects/quizlab/private/rules.md", "kept out of git\n@../../../rules/me.md");
    file("ws/Projects/shared.md", "beside the project");
    file("ws/copies/shared.md", "beside the copy");
    file("ws/copies/t-1/.git", `gitdir: ${join(root, "ws/Projects/quizlab/.git/worktrees/t-1")}\n`);
    file("ws/copies/t-1/CLAUDE.md", "as on the branch\n@private/rules.md\n@docs/a.md\n@../shared.md");
    file("ws/copies/t-1/docs/a.md", "a page");
    expect(off("ws/copies/t-1")).toMatchObject({ files: [CREW, "ws/copies/t-1/CLAUDE.md", "ws/Projects/quizlab/private/rules.md", "ws/copies/t-1/docs/a.md"], keptOut: ["ws/CLAUDE.md", "ws/rules/me.md", "ws/Projects/CLAUDE.md", "ws/copies/shared.md"] });
  });

  it("the workspace's own file where the workspace is the project, with what it imports from there, in a copy too", () => {
    file("home/own.md", "from home");
    file("ws/CLAUDE.md", "the workspace\n@rules/me.md @~/own.md");
    expect(off("ws")).toMatchObject({ files: [CREW, "ws/CLAUDE.md", "ws/rules/me.md"], keptOut: ["home/own.md"] });
    file("copies/t-2/.git", `gitdir: ${join(root, "ws/.git/worktrees/t-2")}\n`);
    file("copies/t-2/CLAUDE.md", "the workspace\n@rules/me.md");
    expect(off("copies/t-2")).toMatchObject({ files: [CREW, "copies/t-2/CLAUDE.md", "ws/rules/me.md"], keptOut: ["home/own.md"] });
  });

  it("a word that there is none, where all is left out", () => {
    rmSync(join(root, CREW));
    rmSync(join(root, PROJECT));
    expect(mate()).toEqual({ files: [], keptOut: ["ws/CLAUDE.md", "ws/rules/me.md"], text: "No instructions file is given to you." });
    expect(off().text).toBe("No instructions file is given to you.");
    rmSync(join(root, "ws/CLAUDE.md"));
    expect(parts(false).common()).toBeUndefined();
  });
});
