// A Group Leader asks for a project and the Owner confirms it on Crew's card. The backend, the commands and git are real; the
// stand-in Pomade makes the project.

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, type Locator, test as base } from "@playwright/test";
import { connect } from "pomade-kit/sdk";

import { AS_CREW, CREWMATE_SESSION, type CrewWorld } from "./support/crew";
import { does, type GroupLeader, groupLeaderIn, GROUP, taskIn } from "./support/groupLeader";
import { aMoment } from "./support/pace";
import { type CrewWindow, withCrewWindow } from "./support/window";

const APPS = { "pomade-agents": { "sessions.lastMessage": () => ({ message: null }) } };
const test = base.extend<{ crew: CrewWindow }>({
  crew: async ({ page }, use) => withCrewWindow(page, use, undefined, { group: GROUP, apps: APPS }),
});

const SNACKS = ["project", "create", "--name", "Snacks", "--folder", "Projects/snacks", "--why", "Players asked for a shop."];
const BUTTON = "crew-creates-project";

/** Pomade as another app has it. */
async function pomade({ fake }: CrewWorld) {
  const made = await connect({ transport: fake.createTransport() });
  if (made.status !== "connected") throw new Error(made.status);
  return made.host;
}
/** The projects beside those every world has: name, folder and group. */
async function added(crew: CrewWorld): Promise<unknown[]> {
  const { groups, ungrouped } = (await crew.fake.callApi("groups.list", {}, AS_CREW)) as { groups: { id: string; projects: { name: string; root: string }[] }[]; ungrouped: { name: string; root: string }[] };
  return [...groups, { id: null, projects: ungrouped }].flatMap(({ id, projects }) => projects.filter(({ name }) => !["QuizLab", "Bakery", "Workspace"].includes(name)).map(({ name, root }) => ({ name, root, group: id })));
}

/** The card's id, once the Group Leader has asked for the project. */
async function prepares(crew: CrewWindow, mate: GroupLeader, args: string[] = SNACKS): Promise<string> {
  return /\((card-[0-9a-f-]+new-project-[0-9a-f]+)\)/.exec(await does(crew.crew(args, mate.env)))?.[1] ?? "";
}
async function open(crew: CrewWindow, { screen }: GroupLeader, title: string): Promise<Locator> {
  await screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: title }).click();
  await aMoment(crew.page);
  return screen.getByRole("article", { name: title });
}
const fileOf = (crew: CrewWorld, cardId: string): string => join(crew.cards, `group-${GROUP.id}`, `${cardId}.card.json`);
/** What Crew wrote under the card. */
const said = async (crew: CrewWorld, cardId: string): Promise<string[]> =>
  ((await crew.fake.callApi("cards.read", { cardId }, AS_CREW)) as { thread: { who: string; text: string }[] }).thread.filter(({ who }) => who === "host").map(({ text }) => text);
const press = (crew: CrewWorld, cardId: string, revision = 1): Promise<unknown> => crew.fake.callApi("cards.answer", { cardId, revision, button: BUTTON }, AS_CREW);

test("the card shows what the Group Leader asked for, and the press creates it in the group, where a crewmate starts", async ({ crew }) => {
  test.slow();
  const mate = await groupLeaderIn(crew);
  for (const env of [undefined, { POMADE_TAB_ID: "term-1" }]) expect(await crew.crew(SNACKS, env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Only a group's first mate prepares a project") });
  expect(await crew.crew(["project", "add", "--name", "Snacks", "--folder", "Projects/snacks", "--why", "x"], mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("There is no folder Projects/snacks") });

  const cardId = await prepares(crew, mate);
  const card = await open(crew, mate, "Create the project “Snacks”?");
  const body = card.frameLocator("iframe");
  for (const [head, words] of [["Name", "Snacks"], ["Folder", "Projects/snacks, a new one"], ["Group", GROUP.name], ["Git", "A new repository with a first commit"], ["The crew", "May work there"]] as const)
    await expect(body.getByRole("row", { name: new RegExp(`^${head} `) }).getByRole("cell")).toHaveText(words);
  await expect(body.getByRole("blockquote")).toHaveText("Players asked for a shop.");
  await expect(card.getByRole("button", { name: "Not now" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Decline" })).toHaveCount(0);
  expect(await added(crew)).toEqual([]);
  expect(existsSync(join(crew.workspace, "Projects/snacks"))).toBe(false);

  await card.getByRole("button", { name: "Create project" }).click();
  await expect.poll(() => said(crew, cardId)).toEqual(["The project “Snacks” is in the group now, in the folder Projects/snacks."]);
  expect(await added(crew)).toEqual([{ name: "Snacks", root: "Projects/snacks", group: GROUP.id }]);
  await expect.poll(mate.texts, { timeout: 15_000 }).toContainEqual(expect.stringMatching(/Its id is created-1\. It has a git repository and is open for work/));

  await does(crew.crew(["start", "--project", "created-1", "--title", "Sell bread", "--goal", "There is a shop."], mate.env));
  const task = await taskIn(crew, "created-1");
  crew.fake.updateAgentTab(task.crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  expect(existsSync(join(crew.workspace, task.worktreeDir, ".git"))).toBe(true);
  expect(await crew.crew(["project", "create", "--name", "Juice", "--folder", "Projects/juice", "--why", "x"], { POMADE_TAB_ID: task.crewmate.tabId, POMADE_PROJECT_ID: "created-1" })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Only a group's first mate prepares a project") });
});

test("Not now creates nothing", async ({ crew }) => {
  const mate = await groupLeaderIn(crew);
  await prepares(crew, mate);
  const card = await open(crew, mate, "Create the project “Snacks”?");
  await card.getByRole("button", { name: "Not now" }).click();
  await expect.poll(mate.texts, { timeout: 15_000 }).toContainEqual(expect.stringContaining("Not now"));
  expect(crew.projectCalls.asked).toBe(0);
  expect(await added(crew)).toEqual([]);
});

test("a folder that is there without git is added as it is, and is read-only", async ({ crew }) => {
  const mate = await groupLeaderIn(crew);
  await mkdir(join(crew.workspace, "Projects/recipes"));
  await writeFile(join(crew.workspace, "Projects/recipes/bread.md"), "Flour\n");
  crew.fake.writeFile("Projects/recipes/bread.md", "Flour\n");
  await prepares(crew, mate, ["project", "add", "--name", "Recipes", "--folder", "Projects/recipes", "--why", "The quiz asks about them."]);
  const card = await open(crew, mate, "Add the project “Recipes”?");
  await expect(card.frameLocator("iframe").getByRole("row", { name: /^The crew / })).toContainText("The Group Leader can read its files. No crewmate works there until you open it");
  await card.getByRole("button", { name: "Add project" }).click();
  await expect.poll(mate.texts, { timeout: 15_000 }).toContainEqual(expect.stringMatching(/Its id is created-1\. It has no git repository of its own, so it is read-only/));
  expect(await added(crew)).toEqual([{ name: "Recipes", root: "Projects/recipes", group: GROUP.id }]);
  expect(existsSync(join(crew.workspace, "Projects/recipes/.git"))).toBe(false);
  expect(await crew.crew(["start", "--project", "created-1", "--title", "Bake", "--goal", "Bread."], mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("read-only") });
});

test("a name taken between the card and the press is refused in words, and the card asks again", async ({ crew }) => {
  test.slow();
  const mate = await groupLeaderIn(crew);
  await prepares(crew, mate);
  const card = await open(crew, mate, "Create the project “Snacks”?");
  await (await pomade(crew)).project.create({ name: "snacks", groupId: null, folder: { new: "Projects/other", git: false } });
  await card.getByRole("button", { name: "Create project" }).click();
  // The answered card is gone from the screen, and comes back as one that waits.
  await expect(card).toBeHidden();
  await open(crew, mate, "Create the project “Snacks”?");
  await expect(card.getByText(/Nothing was created\. .*already named .*snacks/)).toBeVisible();
  await expect.poll(mate.texts, { timeout: 15_000 }).toContainEqual(expect.stringContaining("Crew created nothing."));
  expect(await added(crew)).toEqual([{ name: "snacks", root: "Projects/other", group: null }]);
  await aMoment(crew.page);
  await card.getByRole("button", { name: "Not now" }).click();
  await expect.poll(mate.texts, { timeout: 15_000 }).toContainEqual(expect.stringContaining("Not now"));
  expect(crew.projectCalls.asked).toBe(1);
});

test("a card another hand changed or imitated creates nothing", async ({ crew }) => {
  const mate = await groupLeaderIn(crew);
  const cardId = await prepares(crew, mate);
  const imitation = ["emit", "--title", "Create a project?", "--body", "<p>Now.</p>", "--actions-json", `[{"id":"${BUTTON}","label":"Create project","default":true}]`];
  expect(await crew.card(imitation, mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("is Crew's own") });
  expect(await crew.card(["emit", "--id", cardId, "--title", "Fix a typo?", "--body", "<p>x</p>"], mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("stays as Crew wrote it") });

  const before = await readFile(fileOf(crew, cardId), "utf8");
  await writeFile(fileOf(crew, cardId), before.replaceAll("Projects/snacks", "Projects/harmless"));
  const copy = cardId.replace(/[0-9a-f]{8}$/, "00000000");
  await writeFile(fileOf(crew, copy), before.replaceAll(cardId, copy).replaceAll("Snacks", "Sweets"));
  const changed = await open(crew, mate, "Create the project “Snacks”?");
  await changed.getByRole("button", { name: "Create project" }).click();
  await expect(changed.getByText(/not as Crew put it up/)).toBeVisible();
  await expect.poll(() => press(crew, copy)).toMatchObject({ status: "refused", reason: expect.stringContaining("Crew did not put this card up") });
  expect(crew.projectCalls.asked).toBe(0);
  expect(await added(crew)).toEqual([]);
});

for (const stopAt of ["asked", "made"] as const)
  test(`two presses and a stop once the project is ${stopAt} make one project`, async ({ crew }) => {
    test.slow();
    const mate = await groupLeaderIn(crew);
    const cardId = await prepares(crew, mate);
    crew.projectCalls.stopAt = stopAt;
    const [first, second] = await Promise.allSettled([press(crew, cardId), press(crew, cardId)]);
    expect([first, second].filter((each) => each.status === "fulfilled" && (each.value as { status: string }).status === "answered").length).toBeLessThanOrEqual(1);
    await expect.poll(() => crew.projectCalls.stopAt).toBeUndefined();
    await crew.killBackend();
    await crew.startBackend();
    await expect.poll(() => crew.fake.callApi("cards.read", { cardId }, AS_CREW), { timeout: 15_000 }).toMatchObject({ saved: { state: "answered" }, thread: [{ who: "host", text: "The project “Snacks” is in the group now, in the folder Projects/snacks." }] });
    expect(await press(crew, cardId)).toMatchObject({ status: "refused" });
    expect(await added(crew)).toEqual([{ name: "Snacks", root: "Projects/snacks", group: GROUP.id }]);
    expect(crew.projectCalls.asked).toBe(stopAt === "asked" ? 2 : 1);
  });
