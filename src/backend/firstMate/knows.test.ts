import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it } from "vitest";

import { AT, FEE, fakeEngine, PLAN, SHIPPING } from "../engine/engineCards.fixture.ts";
import { groupCards } from "../engine/groupCards.ts";
import { documentPathOf, firstText, groupDocuments } from "../groupDocuments.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { mateDocumentPath, mateDocuments } from "./documents.ts";
import { crewInstructions } from "../engine/instructions.ts";
import { aboutsOf, knowledgeOf, openWorkOf, SENTENCES_FILE, workspaceFacts } from "./knows.ts";

const GROUP = { id: "g-shop", name: "Shop", projects: [{ id: "p-till", name: "Till", root: "Projects/till" }] };

function world() {
  const workspace = tempFolder();
  const put = (path: string, text: string): void => {
    mkdirSync(dirname(join(workspace, path)), { recursive: true });
    writeFileSync(join(workspace, path), text);
  };
  const said: string[] = [];
  const documents = groupDocuments(workspace);
  return { workspace, put, said, documents, abouts: aboutsOf({ workspace, documents, say: (words) => said.push(words) }) };
}

it("takes the Owner's sentence, then the group's document, then nothing", () => {
  const { put, abouts } = world();
  expect(abouts.group("g-shop")).toBeNull();
  put(documentPathOf("g-shop"), firstText(GROUP));
  expect(abouts.group("g-shop")).toBeNull();
  put(documentPathOf("g-shop"), firstText(GROUP).replace("group is for\n", "group is for\n\nBread,\ncakes and `the till`.\n\nAnd more.\n"));
  expect(abouts.group("g-shop")).toEqual({ text: "Bread, cakes and `the till`. And more.", from: "group-document" });
  expect(abouts.set("groups", "g-shop", " The bakery. ")).toBeUndefined();
  expect(abouts.group("g-shop")).toEqual({ text: "The bakery.", from: "own" });
  expect(abouts.project("p-till")).toBeNull();
  abouts.set("projects", "p-till", "The counter.");
  expect(abouts.project("p-till")).toEqual({ text: "The counter.", from: "own" });
  abouts.set("groups", "g-shop", "");
  expect(abouts.group("g-shop")).toMatchObject({ from: "group-document" });
});

it("cuts long texts, without half a character", () => {
  const { put, abouts } = world();
  put(SENTENCES_FILE, JSON.stringify({ groups: { "g-shop": "🥐".repeat(200) } }));
  const { text } = abouts.group("g-shop")!;
  expect(text.length).toBeLessThanOrEqual(300);
  expect(text.endsWith("🥐…")).toBe(true);
});

it("leaves a file it cannot read as it is, and goes on with the names", () => {
  const { workspace, put, said, abouts } = world();
  for (const text of ["{", "[]", '{"groups":3}']) {
    put(SENTENCES_FILE, text);
    expect(abouts.group("g-shop")).toBeNull();
    expect(abouts.project("p-till")).toBeNull();
    expect(abouts.set("groups", "g-shop", "New")).toContain("left as it is");
    expect(readFileSync(join(workspace, SENTENCES_FILE), "utf8")).toBe(text);
  }
  expect(said).toHaveLength(3);
});

it("keeps what else stands in the file", () => {
  const { workspace, put, abouts } = world();
  put(SENTENCES_FILE, '{"note":"mine","groups":{"g-gone":"Gone."}}');
  abouts.set("groups", "g-shop", "The bakery.");
  expect(JSON.parse(readFileSync(join(workspace, SENTENCES_FILE), "utf8"))).toEqual({ note: "mine", groups: { "g-gone": "Gone.", "g-shop": "The bakery." }, projects: {} });
});

it("opens its own files and the groups' documents, and nothing of a project", () => {
  const opened: string[] = [];
  const abouts = aboutsOf({ workspace: "/Users/me/ws", documents: { read: (id) => (opened.push(documentPathOf(id)), { path: "", text: null, version: null }) }, readFile: (path) => void opened.push(path), say: () => {} });
  const facts = workspaceFacts({ workspace: "/Users/me/ws", documents: { read: (name) => (opened.push(mateDocumentPath(name)), { path: "", text: null, version: null }) }, instructions: { ofFolder: (folder) => void opened.push(folder) }, readsInstructions: () => false, foldersIn: () => ["Projects"], say: () => {} });
  const knows = knowledgeOf({ groups: [GROUP], ungrouped: [{ id: "w", name: "Workspace", root: "" }] }, abouts, new Map(), facts([GROUP]));
  expect(knows).toEqual({ folders: ["Projects"], groups: [{ id: "g-shop", name: "Shop", projects: [{ name: "Till" }], open: [] }], ungrouped: ["Workspace"] });
  expect([...new Set(opened)].sort()).toEqual([mateDocumentPath("CAPTAIN.md"), mateDocumentPath("WORKSPACE.md"), SENTENCES_FILE, documentPathOf("g-shop")].sort());
});

it("knows its two documents to their limit, the folders' names, and the instructions with the switch on alone", () => {
  const { workspace, put, said } = world();
  let isOn = false;
  const instructions = crewInstructions({ workspace, agentFolder: join(workspace, "Agents/Crew-agent"), say: () => {}, home: workspace });
  const facts = workspaceFacts({ workspace, documents: mateDocuments(workspace), instructions, readsInstructions: () => isOn, say: (words) => said.push(words) });
  // Nothing is made for the Owner.
  expect(facts([GROUP])).toEqual({});
  put(".git/HEAD", "");
  put("Recipes/rules.md", "Weigh the flour.");
  put("notes.txt", "");
  put("Projects/till/notes.md", "The till counts cents.");
  put("Agents/Crew-agent/CLAUDE.md", "For the crew.");
  put("CLAUDE.md", "Be brief.\n@Recipes/rules.md\n@Projects/till/notes.md\n");
  put(mateDocumentPath("CAPTAIN.md"), " Nora bakes.\n");
  put(mateDocumentPath("WORKSPACE.md"), "w".repeat(7000));
  expect(facts([GROUP])).toEqual({ owner: "Nora bakes.", workspace: `${"w".repeat(6000)}…`, folders: ["Agents", "Apps", "Projects", "Recipes"] });
  isOn = true;
  const { instructions: given } = facts([GROUP]);
  expect(given).toContain("Be brief.");
  expect(given).toContain("Weigh the flour.");
  expect(given).not.toContain("For the crew.");
  // A group's project stays shut, whoever names it.
  expect(given).not.toContain("cents");
  expect(said).toEqual([]);
});

it("has the titles of what is open, the newest first, and no crew of a lead", async () => {
  const engine = fakeEngine();
  engine.open = [FEE, PLAN];
  engine.board = [SHIPPING, { ...SHIPPING, id: "t-2", key: "SHOP-10", title: "Codes", status: "open", createdAt: AT }, { ...SHIPPING, id: "t-3", key: "SHOP-11", title: "Of its crew" }, { ...SHIPPING, id: "t-4", key: "SHOP-12", title: "Done", status: "done" }];
  engine.crew.set("t-3", { id: "t-3", key: "SHOP-11", title: "", status: "active", createdAt: AT, startedAt: AT, lead: "t-2", cost: { ownUsd: 0, totalUsd: 0, limitUsd: null } });
  const cards = groupCards({ running: () => [engine.running], changed: () => {}, say: () => {} });
  const open = await openWorkOf([engine.running], await cards.all());
  expect(open.get("g-shop")).toEqual([{ is: "card", title: "Which shipping fee?" }, { is: "card", title: "The week’s plan" }, { is: "task", key: "SHOP-10", title: "Codes", began: false }, { is: "task", key: "SHOP-9", title: "Shipping", began: true }]);
  engine.board = Array.from({ length: 60 }, (_, at) => ({ ...SHIPPING, id: `t-${at}`, createdAt: at }));
  expect((await openWorkOf([engine.running], [])).get("g-shop")).toHaveLength(40);
});
