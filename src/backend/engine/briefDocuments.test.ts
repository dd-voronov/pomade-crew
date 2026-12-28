import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EngineDocumentPlaces } from "../../engine/contract.ts";
import { givenPaths, givenText } from "../../engine/givenText.ts";
import { briefDocuments, DOCUMENTS_MAX } from "./briefDocuments.ts";
import { DOCUMENT_MAX } from "./groupTexts.ts";

let root = "";
let places: EngineDocumentPlaces;
let carried: string[] = [];
const file = (path: string, text: string): string => {
  const at = join(root, path);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text);
  return at;
};
const documents = briefDocuments({ instructions: () => carried.map((path) => ({ from: { kind: "file", path }, text: "" })) });
const check = (named: string[], mayCome = false, at = places) => documents.check(named, at, mayCome);
const brief = (named: string[], nameOnly?: boolean) => documents.brief(named, places, nameOnly);

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "crew-documents-test-")));
  carried = [];
  for (const folder of ["quizlab", "shop", "copy"]) mkdirSync(join(root, folder));
  places = { project: join(root, "quizlab"), copy: join(root, "copy"), projects: [join(root, "quizlab"), join(root, "shop")] };
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("the documents a brief names", () => {
  it("are kept by their paths in the project, each once, however they are written", () => {
    file("quizlab/docs/a.md", "a");
    expect(check(["docs/a.md", "./docs/a.md", "@docs/a.md#one", join(root, "quizlab/docs/a.md"), join(root, "copy/docs/a.md"), " "])).toEqual({ documents: ["docs/a.md"], notYet: [] });
    expect(check([])).toEqual({ documents: [], notYet: [] });
    expect(check(["None"])).toEqual({ documents: [], notYet: [] });
  });

  it("may have a # in their names", () => {
    file("quizlab/docs/C#.md", "c");
    expect(check(["docs/C#.md", "docs/C#.md#two"])).toEqual({ documents: ["docs/C#.md"], notYet: [] });
  });

  it("may lie in another project of the group, by the whole path", () => {
    const other = file("shop/rules.md", "r");
    expect(check([other])).toEqual({ documents: [other], notYet: [] });
    expect(check(["../shop/rules.md"])).toEqual({ documents: [other], notYet: [] });
    expect(check([other], false, { project: null, projects: places.projects })).toEqual({ documents: [other], notYet: [] });
    expect(check(["rules.md"], false, { project: null, projects: places.projects })).toEqual({ refused: expect.stringContaining("This task has no project") });
  });

  it("are refused outside the group's projects, through a link too, and as a folder", () => {
    const outside = file("elsewhere/keys.md", "k");
    symlinkSync(outside, join(root, "quizlab/link.md"));
    mkdirSync(join(root, "quizlab/docs"));
    for (const [named, why] of [
      [outside, "lies in no project of this group"],
      ["../elsewhere/keys.md", "lies in no project of this group"],
      ["link.md", "is a link to a file outside"],
      ["docs", "is a folder"],
    ] as const)
      for (const mayCome of [true, false]) expect(check([named], mayCome)).toEqual({ refused: expect.stringContaining(`${named} ${why}`) });
  });

  it("must be there for work that starts now, and may come for work that waits", () => {
    expect(check(["docs/spec.md"])).toEqual({ refused: expect.stringMatching(/^docs\/spec\.md is not there: [^.]*in it\.$/) });
    expect(check(["docs/spec.md"], true)).toEqual({ documents: ["docs/spec.md"], notYet: ["docs/spec.md"] });
  });

  it("stand in the brief whole, from the working copy before the project's folder", () => {
    file("quizlab/docs/a.md", "as on main");
    const branch = file("copy/docs/a.md", "as on the branch\n");
    const kept = file("quizlab/private/b.md", "kept out of git");
    const pieces = brief(["docs/a.md", "private/b.md"]);
    expect(givenPaths(pieces)).toEqual([branch, kept]);
    expect(pieces.filter(({ from }) => from.kind === "file").every(({ from }) => from.kind === "file" && from.inBrief)).toBe(true);
    const text = givenText(pieces);
    expect(text).toContain(`Contents of ${branch}:\n\nas on the branch\n\nContents of ${kept}:\n\nkept out of git`);
    expect(text).not.toContain("as on main");
  });

  it("say when there are none", () => {
    expect(givenText(brief([]))).toMatch(/^Documents for this task: none\./);
  });

  it("are cut at a line's end when they are long, with the line the rest begins at", () => {
    const lines = Array.from({ length: 5000 }, (_, at) => `line ${at + 1}`);
    const path = file("quizlab/long.md", lines.join("\n"));
    const text = givenText(brief(["long.md"]));
    const last = Number(/line (\d+)\n\n\[/.exec(text)?.[1]);
    expect(text.length).toBeLessThan(DOCUMENT_MAX + 1000);
    expect(text).toContain(`${path} is cut here`);
    expect(text).toContain(`The rest begins at line ${(last + 1).toLocaleString("en-US")}:`);
  });

  it("are only named past what one brief holds", () => {
    const named = Array.from({ length: 6 }, (_, at) => `${at}.md`);
    for (const each of named) file(`quizlab/${each}`, "x".repeat(DOCUMENT_MAX));
    const pieces = brief(named);
    expect(givenPaths(pieces)).toEqual(named.slice(0, 4).map((each) => join(root, "quizlab", each)));
    const text = givenText(pieces);
    expect(text.length).toBeLessThan(DOCUMENTS_MAX + 2000);
    for (const each of named.slice(4)) expect(text).toContain(`- ${join(root, "quizlab", each)}: 24,000 characters, not here`);
  });

  it("are said to be missing, carried already or no text, and the start goes on", () => {
    carried = [file("quizlab/CLAUDE.md", "the project")];
    const picture = file("quizlab/pic.png", "a\0b");
    file("quizlab/empty.md", "\n");
    const text = givenText(brief(["gone.md", "CLAUDE.md", "pic.png", "empty.md", "/elsewhere/keys.md"]));
    expect(text).toContain("- gone.md: not there now.");
    expect(text).toContain(`- ${carried[0]}: it is among your instructions already.`);
    expect(text).toContain(`- ${picture}: open it when your work needs it.`);
    expect(text).toContain("empty.md: it is empty.");
    expect(text).toContain("- /elsewhere/keys.md: not handed over");
    expect(text).not.toContain("the project");
  });

  it("are carried already only when who reads them has read them", () => {
    const rules = file("quizlab/rules.md", "ask first");
    const byRole = briefDocuments({ instructions: (_, role) => (role === "crewmate" ? [{ from: { kind: "file", path: rules }, text: "" }] : []) });
    expect(givenText(byRole.brief(["rules.md"], places))).toContain("it is among your instructions already.");
    expect(givenText(byRole.brief(["rules.md"], { ...places, role: "team-lead" }))).toContain("ask first");
  });

  it("are only named, for a part of a program", () => {
    const path = file("quizlab/plan.md", "the plan");
    const pieces = brief(["plan.md"], true);
    expect(givenPaths(pieces)).toEqual([]);
    expect(givenText(pieces)).toContain(`- ${path}: open it when your work needs it.`);
  });
});
