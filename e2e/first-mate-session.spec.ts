// The first mate's session of a group end to end, with a stand-in for its agent: what the spec runs in its terminal is
// what an agent would. The Owner is at the screen; the backend, the commands and git are real.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, type FrameLocator, test as base } from "@playwright/test";

import { CREWMATE_SESSION, type CrewWorld, FIRST_MATE_SESSION, type Finished, SECOND_SESSION } from "./support/crew";
import { mateTabOf } from "./support/firstMate";
import { LANDS } from "./support/pace";
import { screenPlace } from "./support/screenPlace";
import { type CrewWindow, DECISION, MERGE, withCrewWindow } from "./support/window";

const GROUP = { id: "g-study", name: "Study" };
/** Longer than news for a first mate is gathered. */
const WAKE_MS = 10_000;

type MateWorld = CrewWindow & {
  /** What the first mate said last, as the Agents app reads it. */
  says(text: string): void;
  /** The transcripts the Agents app knows, by their session. */
  transcripts: Map<string, string>;
};

const test = base.extend<{ crew: MateWorld }>({
  crew: async ({ page }, use) => {
    let said: { text: string; at: string } | null = null;
    const transcripts = new Map<string, string>();
    const apps = {
      "pomade-agents": {
        "sessions.lastMessage": () => ({ message: said }),
        "sessions.get": (params: unknown) => {
          const transcript = transcripts.get((params as { id: string }).id);
          return { session: transcript === undefined ? null : { summary: { provider: "claude-code", transcript } } };
        },
      },
    };
    await withCrewWindow(page, (crew) => use(Object.assign(crew, { transcripts, says: (text: string) => void (said = { text, at: new Date().toISOString() }) })), undefined, { group: GROUP, bakery: true, apps });
  },
});

const screenOf = async (crew: CrewWindow): Promise<FrameLocator> => (await screenPlace(crew.page, crew.fake)).open(GROUP.id);
async function tell(screen: FrameLocator, text: string): Promise<void> {
  await screen.getByRole("textbox", { name: "Message the first mate" }).fill(text);
  await screen.getByRole("button", { name: "Send" }).click();
}

const mateTab = (crew: CrewWorld): string => crew.fake.agentTabs.filter(({ groupId }) => groupId === GROUP.id).at(-1)?.tabId ?? "";
const promptOf = (crew: CrewWorld): string => {
  const opened = crew.fake.openedAgentTabs.find((each) => "prompt" in each && "groupId" in each && each.groupId === GROUP.id);
  return opened && "prompt" in opened ? opened.prompt : "";
};
const textsTo = (crew: CrewWorld, tabId: string): string[] => crew.fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text);
/** The terminal of the first mate, which is in no project. */
const env = (tabId: string): Record<string, string> => ({ POMADE_TAB_ID: tabId, POMADE_PROJECT_ID: "__workspace__" });

async function does(ran: Promise<Finished>): Promise<string> {
  const done = await ran;
  expect(done, done.stdout).toMatchObject({ exitCode: 0 });
  return done.stdout;
}

/** The Owner's first message, and the session it starts, at work on it. */
async function begin(crew: CrewWorld, screen: FrameLocator, text: string): Promise<string> {
  await tell(screen, text);
  const tabId = await mateTabOf(crew, GROUP.id);
  crew.fake.updateAgentTab(tabId, { sessionId: FIRST_MATE_SESSION, state: "working" }, "first");
  return tabId;
}

type Task = { key: string; status: string; worktreeDir: string; crewmate: { tabId: string } };
async function taskIn(crew: CrewWorld, project: string): Promise<Task> {
  const folder = join(crew.tasks, `project-${project}`);
  const [name = ""] = await readdir(folder);
  return JSON.parse(await readFile(join(folder, name, "task.json"), "utf8")) as Task;
}

test("one request that touches two projects is split, delivered and reported back as cards", async ({ crew }) => {
  test.slow();
  const screen = await screenOf(crew);
  await expect(screen.getByText("starts with your first message")).toBeVisible();
  const request = "Show the price list in the quiz, and have the bakery export it.";
  const mate = await begin(crew, screen, request);
  await expect(screen.getByText(request)).toBeVisible();
  const prompt = promptOf(crew);
  expect(prompt).toMatch(/^You are the first mate of the group "Study" in Crew\./);
  const message = /\[captain\] (message:[0-9a-f]+)\n/.exec(prompt)?.[1] ?? "";
  const instructions = /follow them: (.+)\.\n/.exec(prompt)?.[1] ?? "";
  expect(await readFile(instructions, "utf8")).toContain("How this works in Crew.");

  // Split: a task in each project, and none without one named.
  const brief = ["--goal", "It is done as asked.", "--user-words", request];
  expect(await crew.crew(["start", "--title", "Export the price list", ...brief], env(mate))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Name the project of this work") });
  await does(crew.crew(["start", "--project", "bakery", "--title", "Export the price list", ...brief], env(mate)));
  await does(crew.crew(["start", "--project", "quizlab", "--title", "Show the price list", ...brief], env(mate)));
  crew.says("Two crewmates started, one in each project.");
  crew.fake.updateAgentTab(mate, { state: "idle" });
  await expect(screen.getByText("Two crewmates started, one in each project.")).toBeVisible();

  // Each does its part and reports; the two reports are one wake.
  const sessions = { bakery: CREWMATE_SESSION, quizlab: SECOND_SESSION };
  for (const [project, sessionId] of Object.entries(sessions)) {
    const { crewmate, worktreeDir } = await taskIn(crew, project);
    crew.fake.updateAgentTab(crewmate.tabId, { sessionId, state: "working" }, "first");
    await expect.poll(async () => (await taskIn(crew, project)).crewmate).toMatchObject({ sessionId });
    const worktree = join(crew.workspace, worktreeDir);
    await writeFile(join(worktree, "prices.txt"), "rye 4\n");
    await crew.git("-C", worktree, "add", ".");
    await crew.git("-C", worktree, "commit", "-qm", "feat: the price list");
    // A crewmate changes no task, by any of the commands.
    expect(await crew.crew(["start", "--title", "More", ...brief], { POMADE_TAB_ID: crewmate.tabId, POMADE_PROJECT_ID: project })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Tasks are the first mate's") });
  }
  for (const project of Object.keys(sessions)) {
    const { crewmate } = await taskIn(crew, project);
    await does(crew.task(["report", "--text", `The price list of ${project} is ready.`], crewmate.tabId));
    crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  }
  await expect.poll(() => textsTo(crew, mate), { timeout: WAKE_MS }).toHaveLength(1);
  const [woken = ""] = textsTo(crew, mate);
  for (const project of Object.keys(sessions)) expect(woken).toContain(`The price list of ${project} is ready.`);
  expect(woken).toContain("delivery: changes");
  expect(woken).not.toContain("project_scopes");

  // Their merge cards are the Owner's turn, and wake nobody.
  for (const project of Object.keys(sessions)) {
    const { crewmate } = await taskIn(crew, project);
    crew.fake.updateAgentTab(crewmate.tabId, { state: "working" });
    const { stdout } = await crew.card(["emit", "--title", `The price list in ${project}`, ...MERGE.slice(MERGE.indexOf("--body"))], { POMADE_TAB_ID: crewmate.tabId, POMADE_PROJECT_ID: project });
    expect(stdout).toContain("Card shown");
    crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  }

  // Reported back: its own card beside those of the crew, answered like any other.
  expect(textsTo(crew, mate)).toHaveLength(1);
  crew.fake.updateAgentTab(mate, { state: "working" });
  await does(crew.card(["emit", "--id", "result", "--title", "Both parts are ready", "--body", "<p>Merge the bakery first.</p>", "--actions-json", '[{"id":"tell","label":"Tell me when it is in","default":true},{"id":"fine","label":"Fine"}]'], env(mate)));
  crew.fake.updateAgentTab(mate, { state: "idle" });
  const waiting = screen.getByRole("complementary", { name: "Waiting on you" });
  for (const name of [/The price list in bakery/, /The price list in quizlab/, /Both parts are ready/]) await expect(waiting.getByRole("button", { name })).toBeVisible();
  await expect.poll(() => crew.fake.groupRowCounts).toEqual({ [GROUP.id]: 3 });
  await waiting.getByRole("button", { name: /Both parts are ready/ }).click();
  const card = screen.getByRole("article", { name: "Both parts are ready" });
  await expect(screen.getByText("First mate · Study")).toBeVisible();
  await card.getByRole("button", { name: "Tell me when it is in" }).click();
  await expect.poll(() => textsTo(crew, mate).at(-1)).toMatch(/\[captain\] answer\n\n[\s\S]*Tell me when it is in/);

  // Delivered: the Owner merges on the crewmate's card, and the first mate reads it with its next turn.
  const merge = screen.getByRole("article", { name: "The price list in bakery" });
  await waiting.getByRole("button", { name: /The price list in bakery/ }).click();
  await merge.getByRole("button", { name: "Merge the branch", exact: true }).click();
  await expect.poll(async () => (await taskIn(crew, "bakery")).status, LANDS).toBe("done");
  expect(textsTo(crew, mate)).toHaveLength(2);

  // Words of the Owner's close a task only where Crew finds them.
  const { key } = await taskIn(crew, "quizlab");
  const settle = ["settle", "--task-id", key, "--mode", "done", "--captain-words", "Leave it.", "--closing-sentence", "The Owner left it."];
  expect(await crew.crew(settle, env(mate))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("counts only with") });
  expect(await crew.crew([...settle, "--from", "message:0000"], env(mate))).toMatchObject({ exitCode: 1 });
  await tell(screen, "Is it in?");
  await expect.poll(() => textsTo(crew, mate)).toHaveLength(3);
  expect(textsTo(crew, mate).at(-1)).toMatch(/captain_resolutions[\s\S]*The price list in bakery[\s\S]*Is it in\?$/);
  expect(await does(crew.crew(["direction", "add", "--scope", "group", "--text", "Export prices from the bakery.", "--from", message], env(mate)))).not.toContain("not heard from the captain");
  await does(crew.crew([...settle, "--from", message], env(mate)));
  expect((await taskIn(crew, "quizlab")).status).toBe("done");
});

test("after a restart nothing goes to the first mate until the Owner writes, and the same conversation goes on", async ({ crew }) => {
  test.slow();
  const first = await begin(crew, await screenOf(crew), "Hello");
  await does(crew.crew(["start", "--project", "quizlab", "--title", "Add a timer", "--goal", "It ticks."], env(first)));
  crew.fake.updateAgentTab(first, { state: "idle" });
  const { crewmate } = await taskIn(crew, "quizlab");
  crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  await expect.poll(async () => (await taskIn(crew, "quizlab")).crewmate).toMatchObject({ sessionId: CREWMATE_SESSION });

  await crew.restartWindow("run-2");
  const tabId = mateTab(crew);
  crew.fake.updateAgentTab(tabId, { state: "idle" });
  const again = crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId ?? "";
  crew.fake.updateAgentTab(again, { state: "working" });
  await does(crew.task(["report", "--text", "The timer ticks."], again));
  crew.fake.updateAgentTab(again, { state: "idle" });
  const screen = await screenOf(crew);
  await expect(screen.getByText("reads the news of its crew with your next message")).toBeVisible();
  // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come: longer than news is gathered
  await crew.page.waitForTimeout(4000);
  expect(crew.fake.sentAgentTexts).toEqual([]);

  await tell(screen, "What is new?");
  await expect.poll(() => textsTo(crew, tabId)).toHaveLength(1);
  expect(textsTo(crew, tabId)[0]).toMatch(/The timer ticks\.[\s\S]*What is new\?$/);
  expect(crew.fake.openedAgentTabs).toEqual([]);
});

test("a first mate that Pomade's quit cut off is said to be, and Continue all sends it on with its crew, once", async ({ crew }) => {
  test.slow();
  const first = await begin(crew, await screenOf(crew), "Hello");
  await does(crew.crew(["start", "--project", "quizlab", "--title", "Add a timer", "--goal", "It ticks."], env(first)));
  const { crewmate } = await taskIn(crew, "quizlab");
  crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  await expect.poll(async () => (await taskIn(crew, "quizlab")).crewmate).toMatchObject({ sessionId: CREWMATE_SESSION });
  crew.fake.updateAgentTab(first, { state: "working" });
  await expect((await screenOf(crew)).getByText("working", { exact: true })).toBeVisible();

  await crew.restartWindow("run-2");
  const tabId = mateTab(crew);
  // Pomade brings a group's session back by itself.
  crew.fake.updateAgentTab(tabId, { state: "idle" });
  const screen = await screenOf(crew);
  await expect(screen.getByText("cut off when Pomade quit", { exact: true })).toBeVisible();
  const bar = screen.getByRole("region", { name: "Cut off" });
  await expect(bar).toContainText("1 crewmate and the first mate were cut off when Pomade quit.");
  // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come, and nothing shows that it did not
  await crew.page.waitForTimeout(1500);
  expect(crew.fake.sentAgentTexts).toEqual([]);

  await bar.getByRole("button", { name: "Continue all" }).dblclick();
  await expect(bar).toBeHidden({ timeout: 15_000 });
  expect(textsTo(crew, tabId)).toEqual([expect.stringMatching(/in the middle of your last turn[\s\S]*Carry on from where you stopped\.$/)]);
  crew.fake.updateAgentTab(tabId, { state: "working" });
  await expect(screen.getByText("working", { exact: true })).toBeVisible();
  crew.fake.updateAgentTab(tabId, { state: "idle" });
  await expect(screen.getByText("idle", { exact: true })).toBeVisible();
  expect(textsTo(crew, tabId)).toHaveLength(1);
});

test("the Owner's words to a crewmate wait for the first mate's next turn, and its card changes GROUP.md on their yes alone", async ({ crew }) => {
  test.slow();
  const screen = await screenOf(crew);
  const mate = await begin(crew, screen, "Hello");
  await does(crew.crew(["start", "--project", "quizlab", "--title", "Add a timer", "--goal", "It ticks."], env(mate)));
  const { key, crewmate } = await taskIn(crew, "quizlab");
  crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");

  // Its own card, one of an agent of the Owner's own, and a change that does not fit the document.
  const file = join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "GROUP.md");
  const before = await readFile(file, "utf8");
  const proposal = (inForce: string): string[] => [
    "emit", "--title", "Say how prices are written?", "--body",
    `<figure data-inf-wording><blockquote data-inf-before>${inForce}</blockquote><blockquote data-inf-after>## Agreed for all of them\n\nPrices are whole cents.</blockquote></figure>`,
    "--actions-json", '[{"id":"change-group-document","label":"Change GROUP.md","default":true},{"id":"leave","label":"Leave it"}]',
  ];
  expect(await crew.crew(["direction", "add", "--scope", "group", "--text", "x", "--from", "message:0000"], env(mate))).toMatchObject({ exitCode: 1 });
  expect(await crew.card(proposal("## Agreed for some"), env(mate))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("nowhere") });
  await does(crew.card(proposal("## Agreed for all of them"), env(mate)));
  await crew.put(DECISION);
  const waiting = screen.getByRole("complementary", { name: "Waiting on you" });
  await expect(waiting.getByRole("button", { name: /Say how prices/ })).toBeVisible();
  await expect(waiting.getByRole("button", { name: /flour supplier/ })).toBeHidden();
  await expect.poll(() => crew.fake.groupRowCounts).toEqual({ [GROUP.id]: 1 });
  expect(await readFile(file, "utf8")).toBe(before);

  // The Owner, in a terminal of their own.
  crew.fake.updateAgentTab(mate, { state: "idle" });
  await does(crew.crew(["send", key, "Make it red."], { POMADE_TAB_ID: "term-1" }));
  await expect.poll(() => textsTo(crew, crewmate.tabId).at(-1)).toContain("Make it red.");
  // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come: longer than news is gathered
  await crew.page.waitForTimeout(4000);
  expect(textsTo(crew, mate)).toEqual([]);

  // What cannot be typed to it yet is kept, and says so.
  crew.fake.setAgentDraft(mate, true);
  await waiting.getByRole("button", { name: /Say how prices/ }).click();
  await screen.getByRole("article", { name: "Say how prices are written?" }).getByRole("button", { name: "Change GROUP.md" }).click();
  await expect.poll(() => readFile(file, "utf8")).toBe(before.replace("## Agreed for all of them", "## Agreed for all of them\n\nPrices are whole cents."));
  await tell(screen, "Go on");
  await expect(screen.getByText("Not delivered yet. The first mate's input box holds text you have not sent.")).toBeVisible();
  crew.fake.setAgentDraft(mate, false);
  await expect.poll(() => textsTo(crew, mate), { timeout: 15_000 }).toHaveLength(1);
  const [sent = ""] = textsTo(crew, mate);
  for (const words of ["Make it red.", "Crew put the wording the card shows into the group's document.", "Go on"]) expect(sent).toContain(words);
});

test("Start fresh goes on from the summary of the conversation before it, which stays to read, and the crew's reports reach the new one", async ({ crew }, info) => {
  test.slow();
  const screen = await screenOf(crew);
  const agreed = "We release only on Thursdays.";
  const old = await begin(crew, screen, agreed);
  await does(crew.crew(["start", "--project", "quizlab", "--title", "Add a timer", "--goal", "It ticks."], env(old)));
  const { crewmate } = await taskIn(crew, "quizlab");
  crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  await expect.poll(async () => (await taskIn(crew, "quizlab")).crewmate).toMatchObject({ sessionId: CREWMATE_SESSION });
  crew.fake.updateAgentTab(old, { state: "idle" });
  const file = join(crew.tmp, "m-1.jsonl");
  const said = (type: string, time: string, content: string) => JSON.stringify({ type, timestamp: `2026-12-20T09:${time}:00.000Z`, message: { role: type, content: [{ type: "text", text: content }] } });
  await writeFile(file, `${said("user", "00", promptOf(crew))}\n${said("assistant", "01", "Noted: Thursdays only.")}\n`);
  crew.transcripts.set(FIRST_MATE_SESSION, file);

  const actions = screen.getByRole("button", { name: "First mate actions" });
  const item = (name: RegExp) => screen.getByRole("menuitem", { name });
  await actions.click();
  await expect(screen.getByRole("menuitem")).toHaveText(["Past conversations", "Start freshA new conversation from a summary. The crew keeps working."]);
  await crew.page.screenshot({ path: info.outputPath("menu.png") });
  await item(/^Past conversations/).click();
  const popup = screen.getByRole("region", { name: "Past conversations: Study" });
  await expect(popup.getByText("No past conversations yet.")).toBeVisible();
  await crew.page.keyboard.press("Escape");
  await actions.click();
  await item(/^Start fresh/).click();
  await expect.poll(() => textsTo(crew, old)).toEqual(["/compact"]);
  crew.fake.updateAgentTab(old, { state: "working" });
  await expect(screen.getByText("writing a summary for a new conversation")).toBeVisible();
  await crew.page.screenshot({ path: info.outputPath("writing.png") });

  // The hooks of the old conversation's agent; the same ones of another session in the folder change nothing.
  expect((await crew.fold("before", old, {})).stdout).toContain("1. The captain's live asks");
  expect(await crew.fold("before", crewmate.tabId, {})).toMatchObject({ exitCode: 0, stdout: "" });
  expect((await crew.fold("after", old, {})).stdout).toContain("GROUP.md");
  await does(crew.fold("done", old, { compact_summary: `<summary>4. The captain's rulings: "${agreed}"</summary>` }));
  const fresh = await mateTabOf(crew, GROUP.id, old);
  crew.fake.updateAgentTab(old, { state: "idle" });
  const opened = crew.fake.openedAgentTabs.at(-1);
  expect(opened && "prompt" in opened ? opened.prompt : "").toMatch(/^You are the first mate[\s\S]*\[fm-op\] summary\n[\s\S]*We release only on Thursdays\.[\s\S]*project_scopes/);
  crew.fake.updateAgentTab(fresh, { sessionId: "m-2", state: "working" }, "first");
  crew.says("I wrote a summary and started a new conversation from it.");
  crew.fake.updateAgentTab(fresh, { state: "idle" });
  await expect(screen.getByText("I wrote a summary and started a new conversation from it.")).toBeVisible();
  await expect.poll(() => crew.fake.agentTabs.some(({ tabId }) => tabId === old)).toBe(false);

  // The crew went on, and its report reaches the new one.
  await does(crew.task(["report", "--text", "The timer ticks."], crewmate.tabId));
  crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  await expect.poll(() => textsTo(crew, fresh), { timeout: WAKE_MS }).toHaveLength(1);
  expect(textsTo(crew, fresh)[0]).toContain("The timer ticks.");
  expect(textsTo(crew, old)).toHaveLength(1);

  await actions.click();
  await item(/^Past conversations/).click();
  const line = popup.getByRole("button", { name: new RegExp(agreed) });
  await expect(line).toBeVisible();
  await crew.page.screenshot({ path: info.outputPath("past.png") });
  const [path = ""] = await readdir(join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "conversations"));
  const kept = await readFile(join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "conversations", path), "utf8");
  expect(kept).toMatch(/\*\*You\*\*[^\n]*\n\nWe release only on Thursdays\.\n\n\*\*First mate\*\*[^\n]*\n\nNoted: Thursdays only\./);
  // The stand-in for Pomade knows the files it is told of.
  crew.fake.writeFile(`Apps/pomade-crew/groups/${GROUP.id}/conversations/${path}`, kept);
  await line.click();
  await expect(crew.page.getByText("Noted: Thursdays only.")).toBeVisible();
  await crew.page.screenshot({ path: info.outputPath("past-open.png") });
});

test("a comment on the first mate's own card reaches it as the Owner's words, and the card stays open", async ({ crew }) => {
  test.slow();
  const screen = await screenOf(crew);
  const mate = await begin(crew, screen, "Hello");
  await does(crew.card(["emit", "--id", "plan", ...DECISION.slice(DECISION.indexOf("--title"))], env(mate)));
  crew.fake.updateAgentTab(mate, { state: "idle" });
  await screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: /flour supplier/ }).click();
  const card = screen.getByRole("article", { name: /flour supplier/ });
  await card.getByRole("textbox", { name: "Anything to add?" }).fill("Is the old mill still open?");
  await card.getByRole("button", { name: "Chat" }).click();
  await expect.poll(() => textsTo(crew, mate).at(-1)).toMatch(/\[captain\][\s\S]*Is the old mill still open\?/);
  await expect(card.getByRole("log", { name: "Conversation" })).toContainText("Is the old mill still open?");
  crew.fake.updateAgentTab(mate, { state: "working" });
  await does(crew.card(["reply", "--card-id", "plan", "--answers-message", "1", "--text", "Until January."], env(mate)));
  await expect(card.getByRole("log", { name: "Conversation" }).locator("[data-who]").last()).toHaveText(/^mateUntil January\./);
  await expect(card.getByRole("button", { name: "Go with these" })).toBeVisible();
});
