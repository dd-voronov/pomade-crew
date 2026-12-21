// Cards end to end, as an agent in a Pomade terminal has them: the built command and backend as
// processes, the fake host between them, the card files on disk.

import { access, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";
import { answerCard, cardFileText, type NewAnswer, parseCardFile, type SavedCard } from "pomade-kit/cards";

import { AGENT, createCrewWorld, type CrewWorld } from "./support/crew";

const test = base.extend<{ crew: CrewWorld }>({
  crew: async ({}, use) => {
    const crew = await createCrewWorld();
    try {
      await crew.startBackend();
      await use(crew);
    } finally {
      await crew.dispose();
    }
  },
});

const CHOICES = JSON.stringify([
  { id: "buy", label: "Buy flour", default: true },
  { id: "wait", label: "Wait" },
]);
const NOTE = ["--title", "Flour is low", "--body", "<p>One bag left on the shelf.</p>"];

const idOf = (stdout: string): string => /\((card-[a-z0-9-]+)\)/.exec(stdout)?.[1] ?? `no id in: ${stdout}`;
const files = async (crew: CrewWorld): Promise<string[]> => (await readdir(crew.cards, { recursive: true })).filter((path) => path.includes(".")).sort();
const fileOf = (crew: CrewWorld, cardId: string): string => join(crew.cards, `project-${AGENT.projectId}`, `${cardId}.card.json`);
async function cardIn(path: string): Promise<SavedCard> {
  const read = parseCardFile(await readFile(path, "utf8"));
  if (read.status !== "ok") throw new Error(`${path}: ${read.status}`);
  return read.saved;
}

/** The card's file answered by another hand, as the kit writes an answer. */
async function answerInFile(path: string, answer: Omit<NewAnswer, "at">): Promise<void> {
  const answered = answerCard(await cardIn(path), { ...answer, at: Date.now() });
  if (!answered.ok) throw new Error(answered.message);
  await writeFile(`${path}.tmp`, cardFileText(answered.saved));
  await rename(`${path}.tmp`, path);
}

test("emit writes the card's file and index entry and prints its id; show, list and search answer", async ({ crew }) => {
  const emitted = await crew.card(["emit", "--id", "flour", ...NOTE]);
  const cardId = idOf(emitted.stdout);
  expect(emitted).toMatchObject({ exitCode: 0, stdout: `result: "Card shown: Flour is low (${cardId})"\n`, stderr: "" });
  expect(cardId).toMatch(/^card-[0-9a-f]{8}-flour$/);

  const saved = await cardIn(fileOf(crew, cardId));
  expect(saved).toMatchObject({ owner: { kind: "project", id: AGENT.projectId }, session: AGENT.sessionId, revision: 1, state: "open", card: { title: "Flour is low", meta: AGENT.title } });
  expect(JSON.parse(await readFile(join(crew.state, "card-agents", `project-${AGENT.projectId}`, `${cardId}.json`), "utf8"))).toEqual({ tabId: AGENT.tabId, sessionId: AGENT.sessionId });

  const shown = await crew.card(["show", cardId]);
  expect(shown.exitCode).toBe(0);
  expect(shown.stdout).toContain(`id: ${cardId}\ntitle: Flour is low\nstate: open\n`);
  expect(shown.stdout).toContain("body: <p>One bag left on the shelf.</p>");
  expect((await crew.card(["list"])).stdout).toContain(`count: 1\ncards[1]{id,title,kind,state,answer,changed}:\n  ${cardId},Flour is low,note,open,`);
  expect((await crew.card(["search", "shelf", "bag"])).stdout).toContain(`  ${cardId},Flour is low,`);
  expect(await crew.card(["search", "zebra"])).toMatchObject({ exitCode: 0, stdout: 'count: 0\ncards: "0 matching cards"\n' });
  // Another project's list does not have it; every project's does.
  expect((await crew.card(["list"], { POMADE_TAB_ID: "tab-2", POMADE_PROJECT_ID: "bakery" })).stdout).toBe('count: 0\ncards: "0 cards"\n');
  expect((await crew.card(["list", "--all"], { POMADE_TAB_ID: "tab-2", POMADE_PROJECT_ID: "bakery" })).stdout).toContain(cardId);

  expect((await crew.card(["show", cardId], { POMADE_TAB_ID: "tab-2", POMADE_PROJECT_ID: "bakery" })).stdout).toContain("title: Flour is low");
  expect(await crew.card(["show", "card-none"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("code: NOT_FOUND") });

  const change = { cards: [{ cardId, owner: { kind: "project", id: AGENT.projectId } }] };
  expect(crew.fake.published).toContainEqual({ name: "cards.changed", payload: change });
});

test("a refused card writes nothing and exits 1 with the kit's words; a malformed call exits 2 with the flags", async ({ crew }) => {
  const refused = await crew.card(["emit", ...NOTE, "--actions-json", '[{"id":"buy","label":"Buy flour"}]']);
  expect(refused.exitCode).toBe(1);
  expect(refused.stdout).toMatch(/^error: "Card refused: a decision gives 2 or 3 actions, and this one gives 1 \(buy\);.*"\ncode: REFUSED\n$/);

  const unknown = await crew.card(["emit", ...NOTE, "--colour", "red"]);
  expect(unknown.exitCode).toBe(2);
  expect(unknown.stdout).toContain('error: "Unknown flag: --colour"\ncode: VALIDATION_ERROR\nhelp[');
  expect(unknown.stdout).toContain('"--title string (required)"');
  expect(await crew.card(["emit", ...NOTE, "--actions-json", '[{"label":"Buy flour"}]'])).toMatchObject({
    exitCode: 2,
    stdout: expect.stringMatching(/^error: "emit_card refused: actions\[0\]\.id is missing"\ncode: VALIDATION_ERROR\nhelp\[/),
  });
  expect(await files(crew)).toEqual([]);
  expect((await crew.card(["list"])).stdout).toBe('count: 0\ncards: "0 cards"\n');
});

test("a body and the actions come from files, and the same id revises the card", async ({ crew }) => {
  await writeFile(join(crew.tmp, "body.html"), "<h3>Question</h3><p>Buy two bags – or wait?</p>");
  await writeFile(join(crew.tmp, "actions.json"), CHOICES);
  const cardId = idOf((await crew.card(["emit", "--id", "flour", ...NOTE])).stdout);
  const revised = await crew.card(["emit", "--id", "flour", "--title", "Buy flour?", "--body-file", "body.html", "--actions-json", "@actions.json"]);
  expect(revised).toMatchObject({ exitCode: 0, stdout: `result: "Card shown: Buy flour? (${cardId})"\n` });
  expect(await cardIn(fileOf(crew, cardId))).toMatchObject({ revision: 2, card: { title: "Buy flour?", body: "<h3>Question</h3><p>Buy two bags – or wait?</p>" } });
  expect(await files(crew)).toEqual([`project-${AGENT.projectId}/${cardId}.card.json`, `project-${AGENT.projectId}/${cardId}.thread.jsonl`]);
  expect(await crew.card(["emit", "--title", "x", "--body-file", "nope.html"])).toMatchObject({ exitCode: 1, stdout: 'error: "Card body file refused: file not found."\ncode: REFUSED\n' });
});

test("a merge card takes its risk and gets the app's buttons", async ({ crew }) => {
  const risk = Object.fromEntries(["blast", "behavior", "undo", "evidence", "sensitivity", "novelty", "deps"].map((name) => [name, { level: "low", why: "One label." }]));
  const body = "<h3>Why</h3><p>It was wrong.</p><h3>What changed</h3><p>A label.</p><h3>Before</h3><p>Old.</p><h3>After</h3><p data-inf-no-picture>Only a log line changed.</p>";
  const merge = ["emit", "--title", "Merge the label fix", "--body", body, "--actions-json", '[{"id":"merge","effect":{"kind":"merge","after":"close"}}]', "--required-actions-json", "[]"];
  expect((await crew.card(merge)).stdout).toContain("code: REFUSED");
  const made = await crew.card([...merge, "--risk", JSON.stringify(risk)]);
  expect(made.stdout).toContain("Card shown: Merge the label fix");
  const { card } = await cardIn(fileOf(crew, idOf(made.stdout)));
  expect(card.actions.map(({ id }) => id)).toEqual(["not-now", "merge"]);
  expect(card.risk).toBeDefined();
});

test("an answer in the file, a broken file and a deleted index all reach the agent", async ({ crew }) => {
  const cardId = idOf((await crew.card(["emit", "--id", "flour", "--title", "Buy flour?", "--body", "<p>One bag left.</p>", "--actions-json", CHOICES])).stdout);
  const path = fileOf(crew, cardId);
  await answerInFile(path, { button: "buy", revision: 1, words: "Two bags." });
  await expect.poll(async () => (await crew.card(["list", "--state", "answered"])).stdout).toContain(`${cardId},Buy flour?,decision,answered,Buy flour,`);
  expect((await crew.card(["show", cardId])).stdout).toContain("state: answered\nanswer:\n  button: buy\n  label: Buy flour\n  words: Two bags.\n  revision: 1\n");

  await writeFile(join(crew.cards, `project-${AGENT.projectId}`, "card-shelf-half.card.json"), "{");
  await expect.poll(async () => (await crew.card(["list"])).stdout).toContain("card-shelf-half,");

  await crew.stopBackend();
  await access(join(crew.state, "card-index.sqlite"));
  await rm(join(crew.state, "card-index.sqlite"));
  await crew.startBackend();
  const listed = (await crew.card(["list"])).stdout;
  expect(listed).toContain("count: 2\n");
  expect(listed).toContain(`${cardId},Buy flour?,decision,answered,Buy flour,`);
  expect(listed).toMatch(/card-shelf-half,.*,broken,/);
});

test("the command says when it is in no Pomade terminal, when Crew does not answer and when Pomade is closed", async ({ crew }) => {
  expect(await crew.card(["list"], { POMADE_TAB_ID: undefined, POMADE_PROJECT_ID: undefined })).toMatchObject({
    exitCode: 1,
    stdout: "error: this shell is not a terminal of Pomade, so pomade-crew-card cannot tell whose card it is\ncode: NO_CHANNEL\nhelp[1]: Run pomade-crew-card in a terminal of Pomade\n",
  });
  expect(await crew.card(["emit", ...NOTE], { POMADE_SOCKET: join(crew.tmp, "none.sock") })).toMatchObject({
    exitCode: 1,
    stdout: "error: pomade-crew-card could not reach Crew: Pomade is not open\ncode: NO_CHANNEL\n",
  });
  await crew.stopBackend();
  expect(await crew.card(["emit", ...NOTE])).toMatchObject({
    exitCode: 1,
    stdout: "error: pomade-crew-card could not reach Crew: its background part is not running\ncode: NO_CHANNEL\n",
  });
  // Help needs nobody.
  expect(await crew.card(["emit", "--help"], { POMADE_TAB_ID: undefined })).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("--actions") });
});
