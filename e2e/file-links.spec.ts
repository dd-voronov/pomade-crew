// The files a card names: found by Pomade when the card goes up, opened from the card in Crew's tab, and beside the
// card on the Group Leader's screen.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, type Locator, type Page, test as base } from "@playwright/test";

import { type MateStage, withMateStage } from "./support/mateStage";
import { type CrewWindow, withCrewWindow } from "./support/window";

const test = base.extend<{ crew: CrewWindow; stage: MateStage }>({
  crew: async ({ page }, use) => withCrewWindow(page, use),
  stage: async ({ page }, use) => withMateStage(page, {}, use),
});

/** Files of the workspace, on the disk and in Pomade's index. */
async function putFiles(crew: CrewWindow, paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    await mkdir(dirname(join(crew.workspace, path)), { recursive: true });
    await writeFile(join(crew.workspace, path), "");
    crew.fake.writeFile(path, "");
  }
}

const BODY = `<p>The plan is in <code>docs/limits.md</code>, and <code>README.md</code> says how to run it. The oven is in oven.md.</p>
<p>Each folder has an index.ts. The old plan was docs/retry-plan.md, for node.js 1.2.3.</p>`;

test("a name with one file opens it, one with two asks which, and eleven or none are plain text", async ({ crew }) => {
  const eleven = Array.from({ length: 11 }, (_, at) => `Projects/quizlab/src/${at}/index.ts`);
  await putFiles(crew, ["Projects/quizlab/docs/limits.md", "Projects/quizlab/README.md", "Projects/quizlab/docs/README.md", "Projects/bakery/oven.md", ...eleven]);
  const { stdout } = await crew.card(["emit", "--id", "limits", "--title", "Read limits.md first", "--body", BODY, "--reply", "More in [the plan](docs/limits.md)."]);
  expect(stdout).toContain("Card shown: Read limits.md first");
  expect(stdout).toContain("No file is at docs/retry-plan.md, so it is plain text there and no link.");
  expect(stdout).not.toContain("node.js");

  await crew.panel.getByRole("button", { name: /limits\.md/ }).click();
  await expect.poll(() => crew.fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
  const card = crew.tab().getByRole("article", { name: /limits/ });
  const body = crew.tab().frameLocator("article iframe");
  await expect(body.getByRole("link")).toHaveText(["docs/limits.md", "README.md", "oven.md"]);

  const opened = () => crew.fake.openedTabs.filter(({ kind }) => kind === "file");
  await body.getByRole("link", { name: "docs/limits.md" }).click();
  await expect.poll(opened).toEqual([{ kind: "file", projectId: "quizlab", path: "Projects/quizlab/docs/limits.md" }]);
  await card.getByRole("heading").getByRole("link", { name: "limits.md" }).click();
  await expect.poll(opened).toHaveLength(2);
  // A name in another project opens there.
  await body.getByRole("link", { name: "oven.md" }).click({ modifiers: ["Meta"] });
  await expect.poll(opened).toHaveLength(3);
  expect(opened().at(-1)).toEqual({ kind: "file", projectId: "bakery", path: "Projects/bakery/oven.md" });
  crew.fake.setActiveProject("quizlab");

  await body.getByRole("link", { name: "README.md" }).click();
  const menu = crew.tab().getByRole("menu", { name: "README.md" });
  await expect(menu.getByRole("menuitem")).toHaveText(["README.mdProjects/quizlab", "README.mdProjects/quizlab/docs"]);
  await menu.getByRole("menuitem").nth(1).click();
  await expect.poll(opened).toHaveLength(4);
  expect(opened().at(-1)).toMatchObject({ path: "Projects/quizlab/docs/README.md" });
  await expect(menu).toHaveCount(0);

  await rm(join(crew.workspace, "Projects/quizlab/docs/limits.md"));
  await body.getByRole("link", { name: "docs/limits.md" }).click();
  await expect(card.getByRole("alert")).toHaveText("File not found: Projects/quizlab/docs/limits.md was moved or deleted.");
  expect(opened()).toHaveLength(4);
});

test("a reply under a card links its files", async ({ crew }) => {
  await putFiles(crew, ["Projects/quizlab/docs/limits.md"]);
  await crew.put(["--id", "plan", "--title", "The plan is ready", "--body", "<p>Nothing waits on you.</p>"]);
  const { stdout } = await crew.card(["reply", "--card-id", "plan", "--text", "It is in `docs/limits.md`, no more in docs/old.md."]);
  expect(stdout).toContain("No file is at docs/old.md");
  await crew.panel.getByRole("button", { name: /plan is ready/ }).click();
  await expect.poll(() => crew.fake.appTabs.some(({ icon }) => icon === undefined)).toBe(true);
  await crew.tab().getByRole("log", { name: "Conversation" }).getByRole("link", { name: "docs/limits.md" }).click();
  await expect.poll(() => crew.fake.openedTabs.filter(({ kind }) => kind === "file")).toHaveLength(1);
});

/** A file's popup, which Pomade draws over the screen. */
const beside = (page: Page, name: string): Locator => page.getByRole("region", { name: `File ${name}`, exact: true });

test("on the Group Leader's screen a file opens beside its card, and with Cmd in its project", async ({ stage }) => {
  const { page, screen, fake } = stage;
  await screen.getByRole("complementary", { name: "Waiting on you" }).getByRole("button", { name: /roster page/ }).click();
  const card = screen.getByRole("article", { name: /roster page/ });
  const body = card.frameLocator("iframe");
  await body.getByRole("link", { name: "limits.md" }).click();
  await expect(beside(page, "limits.md")).toBeVisible();
  expect(fake.openedTabs).toEqual([]);

  await body.getByRole("link", { name: "README.md" }).click();
  await screen.getByRole("menu", { name: "README.md" }).getByRole("menuitem").nth(1).click();
  await expect(beside(page, "README.md")).toBeVisible();
  // The first one is rolled up to its line.
  await expect(beside(page, "limits.md")).toHaveCount(0);
  expect(fake.screenPopups("g-pomade").beside).toEqual([
    { kind: "file", path: "Projects/agents/docs/limits.md" },
    { kind: "file", path: "Projects/agents/docs/README.md" },
  ]);

  await body.getByRole("link", { name: "limits.md" }).click({ modifiers: ["Meta"] });
  await expect.poll(() => fake.openedTabs).toEqual([{ kind: "file", projectId: "agents", path: "Projects/agents/docs/limits.md" }]);
  await body.getByRole("link", { name: "roster-notes.pdf" }).click();
  await expect(card.getByRole("alert")).toHaveText(/^File not found: Projects\/agents\/docs\/roster-notes\.pdf/);
  await expect(beside(page, "README.md")).toBeVisible();
});
