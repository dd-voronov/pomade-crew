// Work in a project without git, end to end: refused until the Owner opens the project, then one crewmate at a time in
// its folder. And a group's shared document, on disk.

import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";

import { AS_CREW, createCrewWorld, type CrewWorld } from "./support/crew";

/** A plain terminal in the project without git. */
const BAKERY = { POMADE_TAB_ID: "tab-9", POMADE_PROJECT_ID: "bakery" };

const test = base.extend<{ crew: CrewWorld }>({
  crew: async ({}, use) => {
    const crew = await createCrewWorld();
    try {
      await mkdir(join(crew.workspace, "Projects/bakery"), { recursive: true });
      await writeFile(join(crew.workspace, "Projects/bakery/menu.md"), "Bread\n");
      crew.fake.writeFile("Projects/bakery/menu.md", "Bread\n");
      await crew.startBackend();
      await use(crew);
    } finally {
      await crew.dispose();
    }
  },
});

type Task = { key: string; title: string; status: string; crewmate?: { tabId: string } };
const start = (crew: CrewWorld, title: string): ReturnType<CrewWorld["crew"]> => crew.crew(["start", "--title", title, "--goal", "The menu is ready to print.", "--user-words", "Make it look good!"], BAKERY);
const tasksOf = async ({ tasks }: CrewWorld): Promise<Task[]> => {
  const owner = join(tasks, "project-bakery");
  const names = await readdir(owner).catch(() => []);
  return Promise.all(names.sort().map(async (name) => JSON.parse(await readFile(join(owner, name, "task.json"), "utf8")) as Task));
};
const statesOf = async (crew: CrewWorld): Promise<string[]> => (await tasksOf(crew)).map(({ title, status }) => `${title}: ${status}`);

test("a project without git takes no work until the Owner opens it, and then one crewmate after the other", async ({ crew }) => {
  const refused = await start(crew, "Draw the menu");
  expect(refused).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Bakery is read-only for the crew. It has no git repository of its own") });
  expect(refused.stdout).toContain("Ask the captain whether to open it for work that way");
  expect(await tasksOf(crew)).toEqual([]);

  // No command of an agent's opens it: only Crew's own screen has the method.
  expect((await crew.crew(["--help"], BAKERY)).stdout).not.toMatch(/access|open a project/i);
  await expect(crew.fake.callApi("groups.setAccess", { projectId: "bakery", access: "open" }, { from: "pomade-git" })).rejects.toThrow();
  expect(await crew.fake.callApi("groups.setAccess", { projectId: "bakery", access: "open" }, AS_CREW)).toMatchObject({ status: "ok", projects: [{ id: "bakery", access: "open", worksIn: "folder" }] });

  const [first, second] = [await start(crew, "Draw the menu"), await start(crew, "Print the menu")];
  expect(first).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("It works in the project's folder itself") });
  expect(second).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("Crew starts it by itself when the folder is free") });
  expect(await statesOf(crew)).toEqual(["Draw the menu: active", "Print the menu: open"]);
  expect((await crew.crew(["list"], BAKERY)).stdout).toContain("queued");
  expect(crew.fake.openedAgentTabs).toHaveLength(1);
  expect(crew.fake.openedAgentTabs[0]).toMatchObject({ projectId: "bakery" });
  await expect(access(join(crew.workspace, "Projects/bakery/.crew"))).rejects.toThrow();

  // The queue outlives the backend.
  await crew.stopBackend();
  await crew.startBackend();
  const tabId = (await tasksOf(crew))[0]?.crewmate?.tabId ?? "";
  crew.fake.updateAgentTab(tabId, { state: "idle", sessionId: "c-7" }, "first");
  const mate = { POMADE_TAB_ID: tabId, POMADE_PROJECT_ID: "bakery" };
  const { stdout } = await crew.card(["emit", "--id", "menu", "--title", "The menu is drawn", "--body", "<p>One new file.</p>", "--answering"], mate);
  const cardId = /\((card-[a-z0-9-]+)\)/.exec(stdout)?.[1];
  expect(await statesOf(crew)).toEqual(["Draw the menu: active", "Print the menu: open"]);
  expect(await crew.fake.callApi("cards.answer", { projectId: "bakery", cardId: cardId ?? stdout, revision: 1, button: "note-done", answers: [] }, AS_CREW)).toMatchObject({ status: "answered" });
  await expect.poll(() => statesOf(crew)).toEqual(["Draw the menu: done", "Print the menu: active"]);
  expect(crew.fake.openedAgentTabs).toHaveLength(2);
  expect(await readFile(join(crew.workspace, "Projects/bakery/menu.md"), "utf8")).toBe("Bread\n");
});
