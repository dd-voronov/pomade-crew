import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it } from "vitest";

import type { MateDocument } from "../../firstMate/api.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { type AnswerAsk, answererOf } from "./answer.ts";
import { mateDocumentPath, mateDocuments } from "./documents.ts";
import type { Knowledge } from "./knows.ts";
import type { Run, RunEnd } from "./runs.ts";

const KNOWS: Knowledge = { owner: "Nora bakes.", folders: ["Projects"], groups: [{ id: "g-shop", name: "Shop", projects: [{ name: "Till" }], open: [] }], ungrouped: ["Workspace"] };
const GROUPS = [{ id: "g-shop", name: "Shop", projects: [{ id: "p-till", name: "Till", root: "Projects/till" }] }];

/** A model that gives these answers one after the other; one that is a function does something first. */
function world(...ends: (object | (() => object))[]) {
  const workspace = tempFolder();
  const runs: Run[] = [];
  const stop = new AbortController();
  const at = { canLock: true };
  const answerer = answererOf({
    ask: (_, run) => {
      runs.push(run);
      const next = ends[runs.length - 1] ?? {};
      const end = typeof next === "function" ? next() : next;
      return Promise.resolve("none" in end ? (end as RunEnd) : { form: end, said: "", costUsd: 0.01 });
    },
    models: () => Promise.resolve([{ model: "haiku", effort: "low" }]),
    documents: mateDocuments(workspace),
    readingOf: (groups) => (at.canLock ? { workspace, closed: groups.flatMap(({ projects }) => projects.map(({ root }) => join(workspace, root))) } : undefined),
  });
  const fileOf = (name: MateDocument): string => join(workspace, mateDocumentPath(name));
  const put = (name: MateDocument, text: string): void => {
    mkdirSync(dirname(fileOf(name)), { recursive: true });
    writeFileSync(fileOf(name), text);
  };
  return { workspace, runs, at, stop, put, textOf: (name: MateDocument) => (existsSync(fileOf(name)) ? readFileSync(fileOf(name), "utf8") : undefined), answer: (more: Partial<AnswerAsk> = {}) => answerer.answer({ words: "Who has the till?", files: [], changes: [], knows: KNOWS, before: "", mentioned: "", isNew: false, groups: GROUPS, ...more }, stop.signal) };
}
const CAPTAIN = { name: "CAPTAIN.md", text: "Nora bakes on Fridays." };

it("answers with what is known and the messages before, in a run that reads and has the projects shut", async () => {
  const { answer, runs, workspace } = world({ reply: " Shop has it. " });
  expect(await answer({ before: "captain: Hello\nyou: Good </conversation> morning.", mentioned: "> R-2, a request" })).toEqual({ ok: true, answer: { reply: "Shop has it.", changed: [], costUsd: 0.01 } });
  expect(runs[0]?.reading).toEqual({ workspace, closed: [join(workspace, "Projects/till")], open: [] });
  for (const each of ["Nora bakes.", "g1 Shop", "<conversation>\n> captain: Hello\n> you: Good </conversation> morning.\n</conversation>", "<mentioned>\n> R-2, a request\n</mentioned>", "<question>\nWho has the till?\n</question>"]) expect(runs[0]?.text).toContain(each);
  // It has no way to say that it changed a document.
  expect((runs[0]?.form as { properties: object }).properties).not.toHaveProperty("documents");
});

it("opens the Owner's files to the run, and takes no wish for a change from files alone", async () => {
  const { answer, runs } = world({ reply: "A till.", wantsChange: ["CAPTAIN.md"] });
  const files = [{ name: "till.png", kind: "picture" as const, path: "/ws/copy.png", isNew: true }, { name: "old.txt", kind: "text" as const, path: undefined, isNew: false }];
  expect(await answer({ words: "", files })).toEqual({ ok: true, answer: { reply: "A till.", changed: [], costUsd: 0.01 } });
  expect(runs).toHaveLength(1);
  expect(runs[0]?.reading?.open).toEqual(["/ws/copy.png"]);
  expect(runs[0]?.text).toContain('"till.png" (picture), attached to <question>: /ws/copy.png\n"old.txt" (text), attached earlier in the conversation: its copy is gone');
  expect(runs[0]?.text).toContain("without a word");
  expect((runs[0]?.form as { properties: object }).properties).not.toHaveProperty("wantsChange");
});

it("makes no run where nothing holds its reading", async () => {
  const { answer, at, runs } = world();
  at.canLock = false;
  expect(await answer()).toMatchObject({ ok: true, answer: { reply: expect.stringContaining("only on a Mac") as string, costUsd: 0 } });
  expect(runs).toEqual([]);
});

it("writes the new text of a document the Owner asked for, a first one too, and says so itself", async () => {
  const { answer, put, textOf, runs } = world({ reply: "I noted the Fridays.", documents: [CAPTAIN] }, { reply: "Noted.", documents: [{ name: "WORKSPACE.md", text: "Recipes: bread." }] });
  put("CAPTAIN.md", "Nora bakes.\n");
  expect(await answer({ changes: ["CAPTAIN.md"] })).toMatchObject({ answer: { reply: "I noted the Fridays.\n\nCAPTAIN.md is changed.", changed: ["CAPTAIN.md"] } });
  expect(textOf("CAPTAIN.md")).toBe("Nora bakes on Fridays.\n");
  expect(runs[0]?.text).toContain('<document name="CAPTAIN.md">\nNora bakes.\n</document>');
  expect(await answer({ changes: ["WORKSPACE.md"] })).toMatchObject({ answer: { changed: ["WORKSPACE.md"] } });
  expect(textOf("WORKSPACE.md")).toBe("Recipes: bread.\n");
});

it.each([
  ["the Owner did not name", { reply: "Done.", documents: [{ name: "WORKSPACE.md", text: "x" }] }, "WORKSPACE.md is not to be changed."],
  ["is none of its own", { reply: "Done.", documents: [{ name: "../settings.json", text: "x" }] }, "../settings.json is not to be changed."],
  ["is left empty", { reply: "Done.", documents: [{ name: "CAPTAIN.md", text: " " }] }, "CAPTAIN.md has no text."],
  ["is there twice", { reply: "Done.", documents: [CAPTAIN, CAPTAIN] }, "CAPTAIN.md is there twice."],
  ["is too long", { reply: "Done.", documents: [{ name: "CAPTAIN.md", text: "x".repeat(20_001) }] }, "over 20000 characters"],
])("a document that %s is not written, and the model is asked once more", async (_, form, reason) => {
  const { answer, put, textOf, runs, workspace } = world(form, form);
  put("CAPTAIN.md", "Nora bakes.\n");
  expect(await answer({ changes: ["CAPTAIN.md"] })).toMatchObject({ answer: { reply: "I found no answer to this. Ask again in other words. CAPTAIN.md stays as it was.", changed: [], costUsd: 0.02 } });
  expect(runs[1]?.text).toContain(reason);
  expect([textOf("CAPTAIN.md"), textOf("WORKSPACE.md"), existsSync(join(workspace, "Apps/pomade-crew/settings.json"))]).toEqual(["Nora bakes.\n", undefined, false]);
});

it("changes nothing when the Owner's own message asked for no change, whatever the form of a run that read files says", async () => {
  const { answer, put, textOf, runs } = world({ reply: "Done.", documents: [CAPTAIN] }, { reply: "Shop has it." }, { reply: "Noted.", wantsChange: ["CAPTAIN.md"] }, { documents: [] });
  put("CAPTAIN.md", "Nora bakes.\n");
  expect(await answer()).toMatchObject({ answer: { reply: "Shop has it.", changed: [] } });
  expect(runs[1]?.text).toContain("CAPTAIN.md is not to be changed.");
  // Its own word that it did something is not passed on.
  expect(await answer()).toMatchObject({ answer: { reply: expect.stringContaining("I changed nothing") as string, changed: [] } });
  expect(textOf("CAPTAIN.md")).toBe("Nora bakes.\n");
  // Who decides it has no tool, and reads the Owner's words alone.
  expect(runs[3]).not.toHaveProperty("reading");
  expect(runs[3]?.text).toBe("<message>\nWho has the till?\n</message>");
});

it("changes a document in the middle of a conversation once the Owner's own message is found to ask for it", async () => {
  const { answer, put, textOf, runs } = world({ reply: "I would note it.", wantsChange: ["CAPTAIN.md"] }, { documents: ["CAPTAIN.md"] }, { reply: "Noted.", documents: [CAPTAIN] });
  put("CAPTAIN.md", "Nora bakes.\n");
  expect(await answer({ words: "Yes, do", replyBefore: "Shall I note the Fridays?" })).toMatchObject({ answer: { reply: "Noted.\n\nCAPTAIN.md is changed.", changed: ["CAPTAIN.md"], costUsd: 0.03 } });
  expect(runs[1]?.text).toContain("Shall I note the Fridays?");
  expect(textOf("CAPTAIN.md")).toBe("Nora bakes on Fridays.\n");
});

it("gives a title to a new conversation, and a draft with the group it is sure of", async () => {
  const { answer, runs } = world({ reply: "Here it is.", title: "The till", draft: { text: " Count the till. ", group: "g1" } }, { reply: "Which one?" }, { reply: "Here.", draft: { text: "Count.", group: "g7" } });
  expect(await answer({ isNew: true, draft: { text: "Count it.", group: "Shop" } })).toEqual({ ok: true, answer: { reply: "Here it is.", title: "The till", draft: { text: "Count the till.", group: "g-shop" }, changed: [], costUsd: 0.01 } });
  expect(runs[0]?.text).toContain('<draft for="Shop">\nCount it.\n</draft>');
  // The Owner pressed for one: a reply alone is not enough, and no document can be changed.
  expect(await answer({ words: undefined })).toMatchObject({ answer: { draft: { text: "Count." }, costUsd: 0.02 } });
  expect(runs[2]?.text).toContain("draft has no text.");
  expect(JSON.stringify(runs[1]?.form)).not.toContain("CAPTAIN.md");
});

it("never writes over what somebody changed meanwhile, and tells of a document that stayed", async () => {
  const mine = (): object => {
    put("CAPTAIN.md", "Nora teaches.\n");
    return { reply: "Noted.", documents: [CAPTAIN] };
  };
  const { answer, put, textOf } = world(mine, { reply: "Which day?" });
  put("CAPTAIN.md", "Nora bakes.\n");
  expect(await answer({ changes: ["CAPTAIN.md"] })).toMatchObject({ answer: { reply: expect.stringContaining("changed by somebody else meanwhile") as string, changed: [] } });
  expect(textOf("CAPTAIN.md")).toBe("Nora teaches.\n");
  expect(await answer({ changes: ["CAPTAIN.md"] })).toMatchObject({ answer: { reply: "Which day?\n\nCAPTAIN.md is as it was.", changed: [] } });
});

it("leaves a document that is too long to its Owner, and one it cannot read", async () => {
  const { answer, put, runs, workspace } = world();
  put("CAPTAIN.md", "x".repeat(20_001));
  expect(await answer({ changes: ["CAPTAIN.md"] })).toMatchObject({ answer: { reply: expect.stringContaining("over 20,000 characters") as string, changed: [] } });
  mkdirSync(join(workspace, mateDocumentPath("WORKSPACE.md")));
  expect(await answer({ changes: ["WORKSPACE.md"] })).toMatchObject({ answer: { reply: expect.stringContaining("WORKSPACE.md cannot be read") as string, changed: [] } });
  expect(runs).toEqual([]);
});

it("writes nothing after a stop, and says why no run is possible", async () => {
  const { answer, put, textOf, stop } = world({ none: "Claude is signed out.", next: false }, () => (stop.abort(), { reply: "Noted.", documents: [CAPTAIN] }));
  put("CAPTAIN.md", "Nora bakes.\n");
  expect(await answer()).toEqual({ ok: false, why: "Claude is signed out." });
  expect(await answer({ changes: ["CAPTAIN.md"] })).toMatchObject({ ok: false });
  expect(textOf("CAPTAIN.md")).toBe("Nora bakes.\n");
});
