// The leader of a group is the Group Leader wherever the Owner reads of it, and "First Mate" is the workspace's one alone.
// Agents read of "the first mate", so only what goes to a screen, a card, a notice, a file for the Owner or Pomade is
// searched here. The engine's own texts for the Owner: `src/engine/leaderWords.test.ts`.

import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it } from "vitest";

import { TOOL_WORDS } from "./toolWords.ts";
import { catalogEntry, RUNBOOK_CATALOG } from "../process/runbooks/catalog.ts";
import { inOwnersWords } from "./leaderWords.ts";

const root = new URL("../../", import.meta.url).pathname;
const read = (file: string): string => readFileSync(root + file, "utf8");
const under = (folder: string, name: RegExp): string[] =>
  readdirSync(root + folder, { recursive: true, encoding: "utf8" })
    .map((path) => `${folder}/${path}`)
    .filter((path) => name.test(path) && !/\.test\.tsx?$/.test(path));

/** Whole files of the Owner's words. In others such words stand among those for agents, and the tests of each say them. */
const OWNERS = [
  ...under("src/ui", /\.tsx?$/),
  ...["mates/words.ts", "engine/toolWords.ts", "engine/leftOut.ts", "backend/engine/accountCards.ts", "backend/engine/cardShapes.ts", "backend/engine/atWork.ts", "backend/engine/inside.ts", "backend/engine/runbooks.ts", "backend/engine/screens.ts", "backend/openAgent.ts", "backend/provider/facts.ts", "backend/mates/conversations.ts", "backend/mates/mates.ts", "backend/switch/crewSwitch.ts"].map((path) => `src/${path}`),
];
/** What a file holds and a screen does not show. */
const STORED: Readonly<Record<string, readonly string[]>> = { "src/ui/mate/directions.ts": ["the first mate"] };

const PROCESS_WORD = /first[ -]mates?\b/;
const sayingIt = (texts: readonly string[]): string[] => texts.filter((text) => PROCESS_WORD.test(text) || /First mates?\b/.test(text));

/** The texts of a code file, but for the names in it, which have no space. */
function textsOf(file: string): string[] {
  const texts: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) texts.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return texts.filter((text) => /\s/.test(text));
}

it("calls a group's leader so on every screen", () => {
  for (const file of OWNERS) expect(sayingIt(textsOf(file)).filter((text) => !STORED[file]?.includes(text)), file).toEqual([]);
});

it("calls it so in what Pomade shows of Crew", () => {
  const titles: string[] = [];
  JSON.parse(read("app/manifest.json"), (key, value: unknown) => {
    if (key === "title" && typeof value === "string") titles.push(value);
    return value;
  });
  expect(titles).toContain("Group Leader");
  expect(sayingIt(titles)).toEqual([]);
});

it("calls it so in the user guide, which says once what agents call it", () => {
  // `first-mate` in a path, such as the page on the workspace's First Mate, is a name and no word.
  const said = under("docs/user-guide", /\.md$/).flatMap((file) => sayingIt(read(file).replace(/\bfirst-mate(?=\.md|\/|`)/g, "").split("\n")).map((line) => `${file}: ${line}`));
  expect(said).toEqual(["docs/user-guide/group-leader.md: Group Leader is called the first mate."]);
});

it("calls it so in the lists of the settings", () => {
  expect(sayingIt([...Object.values(TOOL_WORDS), ...RUNBOOK_CATALOG.map(({ id }) => inOwnersWords(catalogEntry(id)?.description ?? ""))])).toEqual([]);
});
