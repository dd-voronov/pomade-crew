// What is inside a session: its context, what its agent was given with the source of each part, its tools and files, over
// the session's lines in a popup of the Group Leader's screen, wide and narrow.

import { expect, type Locator, type Page, test as base, type TestInfo } from "@playwright/test";
import { connect } from "pomade-kit/sdk";

import type { InsideAnswer, InsideKeptOut, InsidePart } from "../src/engine/insideApi";
import { type MateStage, withMateStage } from "./support/mateStage";
import { openOver } from "./support/popupLayer";
import { atWork, insideOf, type SessionStand, sessionStand, VIEW } from "./support/session";

type Known = Extract<InsideAnswer, { status: "ok" }>;
type Open = { stage: MateStage; page: Page; view: Locator; inside: Locator; enter: () => Promise<void> };
const test = base.extend<{ session: SessionStand; open: Open }>({
  session: async ({}, use) => use(sessionStand(atWork())),
  open: async ({ page, session }, use) =>
    withMateStage(page, { api: session.api }, async (stage) => {
      openOver(stage.fake, "g-pomade", { main: VIEW });
      const view = stage.screen.getByRole("region", { name: "Session", exact: true });
      const enter = async (): Promise<void> => view.getByRole("button", { name: "Inside", exact: true }).click();
      await use({ stage, page, view, inside: view.getByRole("region", { name: "Inside", exact: true }), enter });
    }),
});

const keptOut = (path: string, from: string): InsideKeptOut => ({ file: { path, projectId: "__workspace__", shown: path, gone: false }, from });
const NOT_GIVEN = "not given: your general instructions were off in Crew’s settings";

/** No text or button of it reaches past its edge, and the page only scrolls down. */
async function fits(inside: Locator): Promise<void> {
  const out = await inside.evaluate((box) => {
    const edge = box.getBoundingClientRect();
    return [...box.querySelectorAll("*")].filter((each) => !each.closest("table, [role=group], svg") && each.getBoundingClientRect().width > 0 && (each.getBoundingClientRect().right > edge.right + 0.5 || each.getBoundingClientRect().left < edge.left - 0.5)).map((each) => `${each.className}: ${each.textContent.slice(0, 60)}`);
  });
  expect(out).toEqual([]);
}
const shoot = (inside: Locator, info: TestInfo, name: string): Promise<unknown> => inside.page().screenshot({ path: info.outputPath(`${name}.png`) });

test("shows the context, each part under its source, the tools and the files, and goes back to the place that was read", async ({ open, session }, info) => {
  const { inside, view, enter, stage } = open;
  await enter();
  await expect(inside.getByRole("heading", { name: "Inside this crewmate" })).toBeVisible();
  await expect(inside.getByRole("region", { name: "Context" })).toContainText("20,800 of 1,000,000 tokens");
  const parts = inside.getByRole("region", { name: "Instructions" });
  await expect(parts.getByRole("button", { expanded: false }).locator("b")).toHaveText(["What a crewmate does", "Agents/Crew-agent/CLAUDE.md", "CLAUDE.md", "Knowledge/_rules/me.md", "Projects/QuizLab/CLAUDE.md", "The task’s brief", "Groups/Quiz/GROUP.md", "Your directions", "Claude Code’s notes"]);
  await expect(parts).toContainText("imported by CLAUDE.md");
  await expect(parts).toContainText("Claude Code doesn’t give out the text");
  await fits(inside);
  await shoot(inside, info, "wide");

  const me = parts.getByRole("button", { name: /me\.md/ });
  await me.click();
  await expect(parts.getByRole("heading", { name: "How to work with Nora" })).toBeVisible();
  await expect(parts.getByText("Lead with the answer")).toBeVisible();
  await parts.getByText("Small steps").scrollIntoViewIfNeeded();
  await shoot(inside, info, "wide-open");
  await parts.getByRole("button", { name: "Show as written" }).click();
  await expect(parts.locator("pre")).toContainText("## How to work with Nora");
  stage.fake.writeFile("Knowledge/_rules/me.md", "");
  await parts.getByRole("button", { name: "Open the file as it is now" }).click();
  await expect.poll(() => stage.fake.openedTabs).toEqual([{ kind: "file", projectId: "__workspace__", path: "Knowledge/_rules/me.md" }]);

  await inside.getByRole("region", { name: "Tools" }).getByRole("button", { name: /emit_card/ }).click();
  await expect(inside.getByRole("region", { name: "Tools" })).toContainText("Puts up a card for the captain.");
  const files = inside.getByRole("region", { name: "Files" });
  await files.getByRole("button", { name: "QuizLab/src/settings/theme.ts" }).scrollIntoViewIfNeeded();
  // Two digits of an estimate; what a fold took out counts nothing.
  await expect(files.getByText(/ · .*(tokens|context|yet)$/)).toHaveText([/^3 times, 1 taken out · .+ · about 12,000 tokens$/, /^\S.* · about 1,900 tokens$/, /^\S.* · size not told yet$/, /^2 times · .+ · taken out of the context$/]);
  await shoot(inside, info, "wide-end");
  stage.fake.setTheme("dark");
  await expect(stage.screen.locator("html")).toHaveAttribute("data-theme", "dark");
  await shoot(inside, info, "wide-end-dark");

  await inside.press("Escape");
  await expect(inside).toHaveCount(0);
  await expect(view).toBeVisible();
  await expect(view.getByRole("textbox")).toBeFocused();
  // It was read, and nothing was said to the agent.
  expect(session.asked.filter(({ method }) => /inside|send|interrupt/.test(method)).map(({ method }) => method)).toEqual(["sessions.inside"]);
});

test("shows a role's file and the documents of the brief, each as what it is", async ({ open, session }, info) => {
  const { inside, enter, stage } = open;
  const part = (path: string, from: string, text: string, after = ""): InsidePart => ({ kind: "file", from, before: "", after, title: path, text, file: { path, projectId: "__workspace__", shown: path, gone: false } });
  const named = "a document the task’s brief names";
  const usual = insideOf();
  session.inside = {
    ...usual,
    opening: {
      ...usual.opening,
      parts: [
        part("Projects/QuizLab/.crew/roles/crewmate.md", "the project’s own for this role, in place of its CLAUDE.md", "Run `npm test` before you report."),
        part("Projects/QuizLab/docs/scores.md", named, "# Scores\n\nA right answer is one point.", "\n\n[docs/scores.md is cut here: it has 31,000 characters.]"),
      ],
    },
  };
  await enter();
  const parts = inside.getByRole("region", { name: "Instructions" });
  await expect(parts.getByRole("button", { name: /crewmate\.md/ })).toContainText("in place of its CLAUDE.md");
  const scores = parts.getByRole("button", { name: /scores\.md/ });
  await expect(scores).toContainText(named);
  await scores.click();
  await expect(parts.getByRole("heading", { name: "Scores" })).toBeVisible();
  await expect(parts).toContainText("is cut here");
  await fits(inside);
  await shoot(inside, info, "role-and-documents");
  stage.fake.writeFile("Projects/QuizLab/docs/scores.md", "");
  await parts.getByRole("button", { name: "Open the file", exact: true }).click();
  await expect.poll(() => stage.fake.openedTabs).toEqual([{ kind: "file", projectId: "__workspace__", path: "Projects/QuizLab/docs/scores.md" }]);
});

test("is read again when asked, and what was open stays open", async ({ open, session }) => {
  const { inside, enter } = open;
  await enter();
  await inside.getByRole("button", { name: /Your directions/ }).click();
  await expect(inside.getByText("Keep cards short.")).toBeVisible();
  session.inside = { ...insideOf(), files: [] };
  await inside.getByRole("button", { name: "Refresh" }).click();
  await expect(inside.getByRole("region", { name: "Files" })).toContainText("None read with its reading tool yet");
  await expect(inside.getByText("Keep cards short.")).toBeVisible();
});

test("stands in 374 px: long lines, a very long part, a wide table", async ({ open, session, page }, info) => {
  const { stage } = open;
  const long = `# ${"Everything in one heading ".repeat(8)}\n\n${"averyveryverylongwordwithoutasinglespace".repeat(12)}\n\n| Folder | What is in it | Who writes it |\n|---|---|---|\n| Knowledge/_rules/a-long-name-of-a-folder | ${"words ".repeat(20)} | everyone |\n\n\`\`\`\n${"x".repeat(400)}\n\`\`\`\n\n${"- A rule to keep, with some words to it.\n".repeat(3000)}The last line.`;
  const usual = insideOf();
  const [role, agents, , ...others] = usual.opening.parts;
  const file: InsidePart = { kind: "file", from: "the workspace’s, for every agent in it", before: "", after: "", title: `${"a-very-long-folder/".repeat(7)}CLAUDE.md`, text: long };
  session.inside = { ...usual, opening: { ...usual.opening, parts: [role, agents, file, ...others].filter((part) => part !== undefined), keptOut: [keptOut("CLAUDE.md", "the workspace’s, for every agent in it"), keptOut(`${"a-very-long-folder/".repeat(6)}me.md`, "imported by CLAUDE.md")] } };
  const app = await connect({ transport: stage.fake.createTransport({ surface: "tab" }) });
  // eslint-disable-next-line playwright/no-conditional-in-test -- narrows the type; a refused connection is a broken harness
  if (app.status !== "connected") throw new Error(app.status);
  await stage.place.leave();
  await app.host.tabs.openApp(VIEW.page.tab);
  // The strip and the panel beside the tab take 284 px.
  await page.setViewportSize({ width: 284 + 374, height: 820 });
  const view = page.locator('iframe[data-surface="tab"]:not([data-screen]):visible').contentFrame().getByRole("region", { name: "Session", exact: true });
  const inside = view.getByRole("region", { name: "Inside", exact: true });
  await expect(view.getByRole("log")).toContainText("pnpm test:e2e settings");
  await shoot(view, info, "narrow-session");
  await view.getByRole("button", { name: "Inside", exact: true }).click();
  await expect(inside.getByRole("region", { name: "Context" })).toBeVisible();
  await fits(inside);
  await shoot(inside, info, "narrow");
  await expect(inside.getByText(`imported by CLAUDE.md · ${NOT_GIVEN}`)).toBeVisible();
  await inside.getByText(NOT_GIVEN).last().scrollIntoViewIfNeeded();
  await shoot(inside, info, "narrow-kept-out");
  await inside.getByRole("button", { name: /a-very-long-folder/ }).click();
  await fits(inside);
  await inside.getByRole("button", { name: /a-very-long-folder/ }).scrollIntoViewIfNeeded();
  await inside.getByRole("table").last().scrollIntoViewIfNeeded();
  await shoot(inside, info, "narrow-open");
  await inside.getByText("The last line.").scrollIntoViewIfNeeded();
  await inside.getByRole("region", { name: "Tools" }).scrollIntoViewIfNeeded();
  await shoot(inside, info, "narrow-tools");
  const read = inside.getByRole("region", { name: "Files" });
  await read.scrollIntoViewIfNeeded();
  // A file's name has the width to itself, its size stands under it.
  const [name, size] = await Promise.all([read.getByRole("button", { name: /SettingsPage/ }).boundingBox(), read.getByText(/about 12,000 tokens/).boundingBox()]);
  expect(size?.y).toBeGreaterThanOrEqual((name?.y ?? 0) + (name?.height ?? Infinity));
  await shoot(inside, info, "narrow-files");
  app.host.close();
});

test("a conversation that ended shows what was known last; one from before says what is missing", async ({ open, session }, info) => {
  const { inside, enter, stage, view } = open;
  session.answer = { standing: "closed", since: null };
  const usual = insideOf();
  session.inside = { ...usual, context: { ...usual.context, live: false, at: new Date(2026, 11, 20, 14, 3).getTime() } };
  await stage.publish("session.changed", { groupId: "g-pomade", lane: "t-1" });
  await expect(view).toContainText("its session reads as it ran");
  await shoot(inside, info, "closed-session");
  await enter();
  await expect(inside).toContainText("Claude Code gives no count now. This is its last");
  await shoot(inside, info, "closed");

  const none: Known = { ...insideOf(), context: null, full: { tokens: 43_210, at: Date.now() - 3_600_000 }, opening: null, told: [], own: { preset: null, notes: [] }, tools: { crew: null, commands: [], claude: [], skills: [] } };
  session.inside = none;
  await inside.getByRole("button", { name: "Refresh" }).click();
  await expect(inside).toContainText("There is no count of this conversation’s context");
  await expect(inside).toContainText("43,210 tokens");
  await expect(inside).toContainText("began before Crew kept what an agent is given");
  await shoot(inside, info, "nothing-kept");

  session.inside = { status: "missing" };
  await inside.getByRole("button", { name: "Back to session" }).click();
  await enter();
  await expect(inside).toContainText("has not begun yet");
});

test("a past conversation of the Group Leader: what it was told in messages, what was taken back, and what Crew keeps no copy of", async ({ open, session }, info) => {
  const { inside, enter, stage, view } = open;
  const usual = insideOf();
  const [role, agents] = usual.opening.parts;
  const told = usual.opening.at + 60_000;
  const state: InsidePart = { kind: "state", title: "The group as it stood", from: "Crew: tasks, cards and crewmates at that moment", before: "", text: `tasks[1]{key,title}:\n  QUIZ-3,${"A long title of a task ".repeat(12)}`, after: "" };
  session.answer = { standing: "closed", since: null, title: "", project: null };
  session.inside = {
    ...usual,
    context: { ...usual.context, live: false },
    opening: { ...usual.opening, parts: [role].flatMap((part) => (part ? [{ ...part, title: "What a Group Leader does" }] : [])) },
    told: [
      { section: "crew_instructions", at: told, replaces: 0, keptOut: [keptOut("CLAUDE.md", "the workspace’s, for every agent in it"), keptOut("Knowledge/_rules/me.md", "imported by CLAUDE.md")], without: [], parts: [agents].filter((part) => part !== undefined) },
      { section: "group_document", at: told, replaces: 1, keptOut: [], without: [], parts: [] },
      { section: "state", at: told, replaces: 4, keptOut: [], without: ["quota"], parts: [state] },
    ],
    own: { preset: null, notes: [] },
  };
  openOver(stage.fake, "g-pomade", { main: { kind: "view", key: "session:g-pomade:firstmate:c-1", title: "Pomade · Plan the week", label: "Session" } });
  await expect(view).toContainText("This conversation has ended");
  await enter();
  await expect(inside.getByRole("heading", { name: "Inside this Group Leader" })).toBeVisible();
  await expect.poll(() => session.asked).toContainEqual(expect.objectContaining({ method: "sessions.inside", params: expect.objectContaining({ lane: "firstmate", past: "c-1" }) as unknown }));
  const parts = inside.getByRole("region", { name: "Instructions" });
  await expect(parts).toContainText(`CLAUDE.mdthe workspace’s, for every agent in it · ${NOT_GIVEN}`);
  await expect(parts).toContainText(`Knowledge/_rules/me.mdimported by CLAUDE.md · ${NOT_GIVEN}`);
  await expect(parts.getByRole("button", { name: /me\.md/ })).toHaveCount(0);
  await shoot(inside, info, "first-mate-kept-out");
  await expect(parts).toContainText("GROUP.mdtaken back");
  await expect(parts).toContainText("in place of 4 earlier ones · Crew keeps no copy of: quota");
  await parts.getByRole("button", { name: /The group as it stood/ }).click();
  await parts.getByRole("heading", { name: "In messages" }).scrollIntoViewIfNeeded();
  await inside.getByRole("region", { name: "Tools" }).scrollIntoViewIfNeeded();
  await fits(inside);
  await shoot(inside, info, "first-mate-past");
});

test("says so when it can't be read", async ({ open, session }) => {
  const { inside, enter } = open;
  session.away = true;
  await enter();
  await expect(inside).toContainText("It could not be read right now");
  session.away = false;
  await inside.getByRole("button", { name: "Refresh" }).click();
  await expect(inside.getByRole("region", { name: "Context" })).toBeVisible();
  await inside.getByRole("button", { name: "Back to session" }).click();
  await expect(inside).toHaveCount(0);
});
