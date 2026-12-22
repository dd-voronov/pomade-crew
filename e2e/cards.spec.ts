// Cards end to end, as an agent in a Pomade terminal has them: the built command and backend as
// processes, the fake host between them, the card files on disk.

import { access, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";
import { answerCard, cardFileText, type NewAnswer, parseCardFile, type SavedCard } from "pomade-kit/cards";

import { AGENT, AS_CREW, createCrewWorld, type CrewWorld } from "./support/crew";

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
  expect(JSON.parse(await readFile(join(crew.state, "card-agents", `project-${AGENT.projectId}`, `${cardId}.json`), "utf8"))).toEqual({
    tabId: AGENT.tabId,
    sessionId: AGENT.sessionId,
    agentId: AGENT.agentId,
    cwd: join(crew.tmp, "ws/Projects/quizlab"),
  });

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
  expect(await files(crew)).toEqual([`project-${AGENT.projectId}/${cardId}.card.json`, expect.stringMatching(new RegExp(`^project-${AGENT.projectId}/${cardId}\\.reviews\\.[0-9a-f]{8}\\.jsonl$`)), `project-${AGENT.projectId}/${cardId}.thread.jsonl`]);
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
  expect((await crew.card(["show", cardId])).stdout).toContain(`state: answered\nanswer:\n  text: ${JSON.stringify('Card "Buy flour?": the user chose "Buy flour" (buy).\nThe user\'s answers to the card\'s questions:\n- anything_else: written in: "Two bags.", changed')}\n  revision: 1\n`);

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

test("a card's picture is kept beside it, and one that is not there refuses the card", async ({ crew }) => {
  const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await mkdir(join(crew.tmp, "shots"));
  await writeFile(join(crew.tmp, "shots/shelf.png"), picture);
  const emitted = await crew.card(["emit", "--id", "shelf", "--title", "The shelf", "--body", '<p>Now:</p><img src="shots/shelf.png" alt="An empty shelf">']);
  const cardId = idOf(emitted.stdout);
  expect(emitted.stdout).toBe(`result: "Card shown: The shelf (${cardId}). Crew keeps a copy of 1 picture with it."\n`);
  const saved = await cardIn(fileOf(crew, cardId));
  const name = /crew-picture:([0-9a-f]{32}\/[a-z-]+\.png)/.exec(saved.card.body)?.[1] ?? "none";
  expect(saved.card.body).toBe(`<p>Now:</p><img src="crew-picture:${name}" alt="An empty shelf" width="1" height="1">`);
  expect(await readFile(join(crew.cards, `project-${AGENT.projectId}`, cardId, name))).toEqual(picture);
  expect(await crew.fake.callApi("cards.read", { cardId })).toMatchObject({ pictures: [{ path: `Apps/pomade-crew/cards/project-${AGENT.projectId}/${cardId}/${name}`, alt: "An empty shelf" }] });

  expect(await crew.card(["emit", "--title", "x", "--body", '<img src="shots/none.png" alt="x">'])).toMatchObject({
    exitCode: 1,
    stdout: 'error: "Card picture refused: file not found: shots/none.png"\ncode: REFUSED\n',
  });
});

test("an open card has a notice until it is answered; a new run of Pomade gets the open ones, a reconnect nothing", async ({ crew }) => {
  const cardId = idOf((await crew.card(["emit", "--id", "flour", ...NOTE])).stdout);
  const other = idOf((await crew.card(["emit", "--id", "sugar", "--title", "Sugar is low", "--body", "<p>Half a bag.</p>"])).stdout);
  const keys = (): (string | undefined)[] => crew.fake.notices.map(({ key }) => key).sort();
  await expect.poll(keys).toEqual([cardId, other].sort());
  expect(crew.fake.notices.find(({ key }) => key === cardId)).toEqual({
    title: "Quiz timer: Flour is low",
    key: cardId,
    action: { kind: "openApp", route: `card/${cardId}`, projectId: AGENT.projectId },
  });

  await answerInFile(fileOf(crew, cardId), { button: "note-done", revision: 1 });
  await expect.poll(keys).toEqual([other]);

  // The same run again: its notices are still in Pomade, which this fake one forgot, so none may come.
  await crew.restartPomade("run-1");
  const third = idOf((await crew.card(["emit", "--id", "salt", "--title", "Salt is low", "--body", "<p>A pinch.</p>"])).stdout);
  await expect.poll(keys).toEqual([third]);
  await crew.restartPomade("run-2");
  await expect.poll(keys).toEqual([other, third].sort());
});

test("answering a card writes its file, takes the answer to the agent that wrote it, and show prints it", async ({ crew }) => {
  const cardId = idOf((await crew.card(["emit", "--id", "flour", "--title", "Buy flour?", "--body", "<p>One bag left.</p>", "--actions-json", CHOICES])).stdout);
  await expect.poll(() => crew.fake.notices.map(({ key }) => key)).toEqual([cardId]);
  const answers = [{ name: "bags", values: ["2"], labels: ["Two bags"], changed: true }];
  const request = { cardId, projectId: AGENT.projectId, revision: 1, button: "buy", words: "From the mill.", answers };
  expect(await crew.fake.callApi("cards.answer", { ...request, revision: 2 }, AS_CREW)).toMatchObject({ status: "refused" });
  expect(await crew.fake.callApi("cards.answer", request, AS_CREW)).toMatchObject({ status: "answered" });
  expect(await cardIn(fileOf(crew, cardId))).toMatchObject({
    state: "answered",
    answered: { button: { id: "buy", label: "Buy flour" }, words: "From the mill.", answers, revision: 1 },
  });

  const words = [
    'Card "Buy flour?": the user chose "Buy flour" (buy).',
    "The user's answers to the card's questions:",
    '- bags: "Two bags" (2), changed',
    '- anything_else: written in: "From the mill.", changed',
  ].join("\n");
  const text = `This is the captain's answer to your card ${cardId}, revision 1. The captain gave it on the card, and Crew sends it to you.\n${words}`;
  await expect.poll(async () => ((await crew.fake.callApi("cards.read", { cardId })) as { delivery: unknown }).delivery).toMatchObject({ status: "delivered" });
  expect(crew.fake.sentAgentTexts).toEqual([{ tabId: AGENT.tabId, text }]);
  await expect.poll(() => crew.fake.notices).toEqual([]);
  expect((await crew.card(["show", cardId])).stdout).toContain(`state: answered\nanswer:\n  text: ${JSON.stringify(words)}\n  revision: 1\n`);
});

test("a put-off card comes back at its time with a notice, also when Crew did not run then", async ({ crew }) => {
  const putOff = async (id: string, wait: number): Promise<{ cardId: string; at: number }> => {
    const at = Date.now() + wait;
    const actions = JSON.stringify([
      { id: "buy", label: "Buy flour", default: true },
      { id: "later", label: "Not until later", until: { kind: "date", at: new Date(at).toISOString() } },
    ]);
    const cardId = idOf((await crew.card(["emit", "--id", id, "--title", `Buy ${id}?`, "--body", "<p>One bag left.</p>", "--actions-json", actions])).stdout);
    expect(await crew.fake.callApi("cards.answer", { cardId, revision: 1, button: "later" }, AS_CREW)).toMatchObject({ status: "answered" });
    return { cardId, at };
  };
  const stateOf = async (cardId: string): Promise<unknown> => {
    const { state, revision } = await cardIn(fileOf(crew, cardId));
    return { state, revision };
  };
  const keys = (): (string | undefined)[] => crew.fake.notices.map(({ key }) => key);

  const flour = await putOff("flour", 6000);
  await expect.poll(keys).toEqual([]);
  expect((await crew.card(["show", "flour"])).stdout).toContain(`\ncomes_back: ${JSON.stringify(new Date(flour.at).toISOString())}\n`);
  await expect.poll(() => stateOf(flour.cardId), { timeout: 15_000 }).toEqual({ state: "open", revision: 2 });
  expect(Date.now()).toBeGreaterThanOrEqual(flour.at);
  await expect.poll(keys).toEqual([flour.cardId]);
  expect(await crew.fake.callApi("cards.answer", { cardId: flour.cardId, revision: 2, button: "buy" }, AS_CREW)).toMatchObject({ status: "answered" });

  const sugar = await putOff("sugar", 4000);
  await crew.stopBackend();
  await expect.poll(() => Date.now()).toBeGreaterThan(sugar.at);
  expect(await stateOf(sugar.cardId)).toEqual({ state: "answered", revision: 1 });
  await crew.startBackend();
  await expect.poll(() => stateOf(sugar.cardId)).toEqual({ state: "open", revision: 2 });
  await expect.poll(keys).toEqual([sugar.cardId]);
});

test("a button Crew has nothing behind refuses the card", async ({ crew }) => {
  const refused = await crew.card(["emit", "--title", "Sign in?", "--body", "<p>GitHub.</p>", "--actions-json", JSON.stringify([{ id: "open", label: "Open settings", default: true, effect: { kind: "open", target: "settings" } }, { id: "wait", label: "Wait" }])]);
  expect(refused).toMatchObject({ exitCode: 1, stdout: expect.stringMatching(/^error: "Card refused: action \\"open\\" opens a page of the app, and Crew opens none.*"\ncode: REFUSED\n$/) });
  expect(await files(crew)).toEqual([]);
});

test("show takes the short id, and prints whether the card asks, its buttons in the writer's order, the default and a reply", async ({ crew }) => {
  const cardId = idOf((await crew.card(["emit", "--id", "flour", "--title", "Buy flour?", "--body", "<p>One bag left.</p>", "--asking", "--actions-json", CHOICES])).stdout);
  const shown = (await crew.card(["show", "flour"])).stdout;
  expect(shown).toContain(`id: ${cardId}\n`);
  expect(shown).toContain("\nasking: true\nactions[2]{id,label,default}:\n  buy,Buy flour,true\n  wait,Wait,false\n");
  expect(await crew.fake.callApi("cards.answer", { cardId, revision: 1, button: "buy", words: "How many?" }, AS_CREW)).toMatchObject({ status: "answered" });
  expect((await crew.card(["emit", "--id", cardId, ...NOTE, "--reply", "Two bags."])).stdout).toContain("Card shown");
  const replied = (await crew.card(["show", cardId])).stdout;
  expect(replied).toContain("\nasking: false\n");
  expect(replied).toMatch(/thread\[1\]\{number,who,text,at\}:\n {2}2,crewmate,Two bags\.,/);
});

test("show prints an answer whole that was too long to send whole", async ({ crew }) => {
  const cardId = idOf((await crew.card(["emit", "--id", "flour", ...NOTE])).stdout);
  const answer = { cardId, revision: 1, button: "note-done" };
  expect(await crew.fake.callApi("cards.answer", { ...answer, words: "w".repeat(4001) }, AS_CREW)).toMatchObject({ status: "refused", reason: expect.stringContaining("over the 4,000-character limit") });
  expect(crew.fake.sentAgentTexts).toEqual([]);
  // Each answer is within the limit of one, and together they are more than an agent's prompt takes.
  const words = "w".repeat(4000);
  const answers = ["a", "b", "c", "d", "e"].map((name) => ({ name, values: [], changed: true, written: name.repeat(3900) }));
  expect(await crew.fake.callApi("cards.answer", { ...answer, words, answers }, AS_CREW)).toMatchObject({ status: "answered" });
  await expect.poll(() => crew.fake.sentAgentTexts).toHaveLength(1);
  expect(crew.fake.sentAgentTexts[0]?.text).toContain(`Read the whole answer with pomade-crew-card show ${cardId} before you act on it.`);
  expect(answers.filter(({ written }) => crew.fake.sentAgentTexts[0]?.text.includes(written))).not.toHaveLength(answers.length);
  const { stdout } = await crew.card(["show", cardId]);
  for (const whole of [words, ...answers.map(({ written }) => written)]) expect(stdout).toContain(whole);
});

test("an answer kept for an agent reaches its session once the agent can take it", async ({ crew }) => {
  const cardId = idOf((await crew.card(["emit", "--id", "flour", ...NOTE])).stdout);
  crew.fake.updateAgentTab(AGENT.tabId, { state: "needs-you" });
  // An answer from an earlier run of the backend: what it had not sent is in its state.
  await crew.stopBackend();
  await mkdir(join(crew.state, "answers", `project-${AGENT.projectId}`), { recursive: true });
  await writeFile(join(crew.state, "answers", `project-${AGENT.projectId}`, `${cardId}.json`), JSON.stringify({ waiting: ["The captain read it."], deliveredAt: null }));
  await crew.startBackend();
  const delivery = async (): Promise<unknown> => ((await crew.fake.callApi("cards.read", { cardId })) as { delivery: unknown }).delivery;
  await expect.poll(delivery).toMatchObject({ status: "waiting", why: "needs-you" });
  expect(crew.fake.sentAgentTexts).toEqual([]);
  crew.fake.updateAgentTab(AGENT.tabId, { state: "idle" });
  await expect.poll(delivery).toMatchObject({ status: "delivered" });
  expect(crew.fake.sentAgentTexts).toEqual([{ tabId: AGENT.tabId, text: "The captain read it." }]);
});

test("Open agent focuses the agent's tab, and resumes its session when the tab is closed", async ({ crew }) => {
  const cardId = idOf((await crew.card(["emit", "--id", "flour", ...NOTE])).stdout);
  expect(await crew.fake.callApi("cards.openAgent", { cardId }, AS_CREW)).toEqual({ status: "opened", tabId: AGENT.tabId });
  expect(crew.fake.focusedAgentTabs).toEqual([AGENT.tabId]);
  crew.fake.closeAgentTab(AGENT.tabId);
  expect(await crew.fake.callApi("cards.openAgent", { cardId }, AS_CREW)).toMatchObject({ status: "opened" });
  expect(crew.fake.openedAgentTabs).toMatchObject([{ agentId: AGENT.agentId, sessionId: AGENT.sessionId, projectId: AGENT.projectId, cwd: "Projects/quizlab" }]);
});

test("the command says when it is in no Pomade terminal, when Crew does not answer and when Pomade is closed", async ({ crew }) => {
  expect(await crew.card(["list"], { POMADE_TAB_ID: undefined, POMADE_PROJECT_ID: undefined })).toMatchObject({
    exitCode: 1,
    stdout: "error: this shell is not a terminal of Pomade, so pomade-crew-card cannot tell which agent runs it\ncode: NO_CHANNEL\nhelp[1]: Run pomade-crew-card in a terminal of Pomade\n",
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
