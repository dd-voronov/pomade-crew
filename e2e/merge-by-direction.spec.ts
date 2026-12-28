// What a Group Leader does with no press of the Owner's, on words of theirs that Crew has on record: it merges finished work
// under a standing direction, and changes a setting. The backend, the commands and git are real.

import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";

import { AS_CREW } from "./support/crew";
import { openBakery } from "./support/bakery";
import { crewmateWith, does, groupLeaderIn, GROUP, taskIn } from "./support/groupLeader";
import { aMoment } from "./support/pace";
import { type CrewWindow, withCrewWindow } from "./support/window";

const APPS = { "pomade-agents": { "sessions.lastMessage": () => ({ message: null }) } };
const test = base.extend<{ crew: CrewWindow }>({
  crew: async ({ page }, use) => withCrewWindow(page, use, undefined, { group: GROUP, bakery: true, apps: APPS }),
});
const withoutGit = base.extend<{ crew: CrewWindow }>({
  crew: async ({ page }, use) => withCrewWindow(page, use, openBakery, { group: GROUP, apps: APPS }),
});

const DOCS = "Docs only merges without asking.";
const LOW = Object.fromEntries(["blast", "behavior", "undo", "evidence", "sensitivity", "novelty", "deps"].map((name) => [name, { level: "low", why: "One line of a guide." }]));
const idIn = (stdout: string): string => /d:d-[0-9a-f]{8}/.exec(stdout)?.[0] ?? "";
const land = (key: string, direction: string): string[] => ["settle", "--task-id", key, "--mode", "land", "--direction", direction];

test("a docs change lands under an approved direction with no merge card, and is on the result card; under a new one it does not", async ({ crew }) => {
  test.slow();
  const mate = await groupLeaderIn(crew);
  const task = await crewmateWith(crew, mate, "guide.md");
  const inProject = { POMADE_TAB_ID: task.crewmate.tabId, POMADE_PROJECT_ID: "quizlab" };
  await does(crew.task(["report", "--text", "The guide says how long a question stays.", "--finished"], task.crewmate.tabId));
  crew.fake.updateAgentTab(task.crewmate.tabId, { state: "idle" });
  await expect.poll(mate.texts, { timeout: 15_000 }).toContainEqual(expect.stringContaining("The guide says how long a question stays."));
  const main = await crew.git("rev-parse", "main");

  // New, it is no permission; nor is it once somebody takes the mark off in the file.
  const suggested = idIn(await does(crew.crew(["direction", "add", "--scope", "group", "--text", DOCS, "--why", "Nobody reads them closely."], mate.env)));
  expect(await crew.crew(land(task.key, suggested), mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("the captain has not approved it") });
  await does(crew.crew(["direction", "remove", "--id", suggested], mate.env));
  await appendFile(join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "DIRECTIONS.md"), `- ${DOCS}\n`);
  expect(await does(crew.crew(["direction", "list"], mate.env))).toContain("approved in the file alone");
  expect(await crew.crew(land(task.key, suggested), mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("approved in the file alone") });
  expect(await crew.git("rev-parse", "main")).toBe(main);

  // The Owner says it, and nobody but the Group Leader may act on it.
  const said = await mate.hears("Docs alone may go in without asking me.");
  const approved = idIn((await does(crew.crew(["direction", "replace", "--id", suggested, "--text", "Docs alone merge without asking.", "--from", said], mate.env))).split(" with ")[1] ?? "");
  expect(await crew.crew(land(task.key, approved), inProject)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Tasks are the first mate's") });
  expect(await crew.crew(land(task.key, approved))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Only a group's first mate merges") });
  expect(await does(crew.crew(land(task.key, approved), mate.env))).toContain("Docs alone merge without asking.");
  expect(await crew.git("show", "main:guide.md")).toBe("A question stays for 30 seconds.");
  const done = await taskIn(crew, "quizlab");
  expect(done.status).toBe("done");
  expect(done.history).toContainEqual(expect.objectContaining({ kind: "landed", under: { id: approved.slice(2), text: "Docs alone merge without asking." } }));
  expect(await does(crew.crew(["show", task.key], mate.env))).toContain("the first mate merged it with no card");
  // No merge card was there, at any time.
  expect((await crew.card(["list", "--all"], inProject)).stdout).not.toContain(task.key);

  await does(crew.card(["emit", "--id", "result", "--title", "The guide is up to date", "--body", "<p>It says how long a question stays.</p>"], mate.env));
  const row = mate.screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: /The guide is up to date/ });
  await expect(row).toBeVisible();
  await aMoment(crew.page);
  await row.click();
  const card = mate.screen.getByRole("article", { name: "The guide is up to date" });
  const body = card.frameLocator("iframe");
  await expect(body.getByRole("heading", { name: "Merged without asking" })).toBeVisible();
  await expect(body.getByRole("listitem").filter({ hasText: task.key })).toContainText("Docs alone merge without asking.");
});

test("“low on everything” takes no change with a rating missing", async ({ crew }) => {
  test.slow();
  const mate = await groupLeaderIn(crew);
  const { key, crewmate } = await crewmateWith(crew, mate, "guide.md");
  const id = idIn(await does(crew.crew(["direction", "add", "--scope", "quizlab", "--text", "Merge without asking when low on everything.", "--why", "Small things."], mate.env)));
  // The Owner's Keep in the list.
  expect(await crew.fake.callApi("directions.keep", { groupId: GROUP.id, id: id.slice(2) }, AS_CREW)).toEqual({ status: "done" });
  const report = async (risk: object): Promise<void> => {
    crew.fake.updateAgentTab(crewmate.tabId, { state: "working" });
    await does(crew.task(["report", "--text", "The guide says how long a question stays.", "--finished", "--risk", JSON.stringify(risk)], crewmate.tabId));
    crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  };
  const { evidence: _evidence, ...most } = LOW;
  await report(most);
  await expect.poll(mate.texts, { timeout: 15_000 }).toContainEqual(expect.stringContaining("not given: Evidence"));
  const main = await crew.git("rev-parse", "main");
  expect(await crew.crew(land(key, id), mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("needs a rating the crewmate did not give: Evidence") });
  expect(await crew.git("rev-parse", "main")).toBe(main);
  await report(LOW);
  await does(crew.crew(land(key, id), mate.env));
  expect(await crew.git("show", "main:guide.md")).toContain("30 seconds");
});

withoutGit("asked in chat to open a folder without git, the Group Leader opens it", async ({ crew }) => {
  const mate = await groupLeaderIn(crew);
  const start = ["start", "--project", "bakery", "--title", "Draw the menu", "--goal", "It is ready to print."];
  expect(await crew.crew(start, mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Bakery is read-only for the crew") });
  const open = ["settings", "project", "--project", "bakery", "--access", "open"];
  expect(await crew.crew(open, mate.env)).toMatchObject({ exitCode: 2, stdout: expect.stringContaining("needs --from") });
  expect(await crew.crew([...open, "--from", "message:0000"], mate.env)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("There is no message") });
  expect(await crew.fake.callApi("groups.access", { projectId: "bakery" })).toMatchObject({ projects: [{ access: "read-only" }] });

  const said = await mate.hears("Open the bakery for work.");
  expect(await does(crew.crew([...open, "--from", said], mate.env))).toContain("Bakery is changed: open for work");
  expect(await does(crew.crew(["settings"], mate.env))).toMatch(/bakery,Bakery,open,folder/);
  expect(await does(crew.crew(start, mate.env))).toContain("It works in the project's folder itself");

  // The settings of a project with git are its own file's.
  await does(crew.crew(["settings", "project", "--project", "quizlab", "--rigor", "reviewed", "--from", said], mate.env));
  expect(JSON.parse(await readFile(join(crew.repo, ".crew/settings.json"), "utf8"))).toMatchObject({ rigor: "reviewed" });
});
