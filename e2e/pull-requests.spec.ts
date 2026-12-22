// A crewmate's merge card in a project that delivers through pull requests: the built backend and commands as
// processes, a real git repository, and a stand-in for `gh` over a repository on the disk as GitHub's.

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";

import { AGENT, CREWMATE_SESSION, GITHUB_PROJECT } from "./support/crew";
import { gitHubAddress, type StandInGitHub, type StandInPull } from "./support/github";
import { button, has, type Mate, mateIn, openCard, withCopies } from "./support/mate";
import { aMoment } from "./support/pace";
import { type CrewWindow, withCrewWindow } from "./support/window";

type Hub = StandInGitHub & {
  /** Git in the repository on GitHub. */
  git(...args: string[]): Promise<string>;
  pull(): StandInPull | undefined;
};
type Pulls = { isFork: boolean; hub: Hub; crew: CrewWindow; at: Mate };

const WORDS = ["--squash-subject", "Say what is wrong beside each field", "--squash-body", "The form keeps what was typed."];
const check = (status: string, conclusion: string) => ({ __typename: "CheckRun", name: "unit", workflowName: "CI", status, conclusion, startedAt: "2026-01-05T10:01:15Z", detailsUrl: "" });
/** A landing that waits asks GitHub again after 10 seconds. */
const AGAIN = { timeout: 30_000 };

/** The repository a fork is one of. */
const UPSTREAM = "liam/quizlab";

const worlds = new WeakMap<CrewWindow, Hub>();
const test = base.extend<Pulls>({
  isFork: [false, { option: true }],
  crew: async ({ page, isFork }, use) => {
    let made: StandInGitHub | undefined;
    await withCrewWindow(
      page,
      async (crew) => {
        if (!made) throw new Error("no GitHub");
        const hub = made;
        const bare = hub.read().repositories[GITHUB_PROJECT]?.bare ?? "";
        worlds.set(crew, { ...hub, git: (...args) => crew.git(`--git-dir=${bare}`, ...args), pull: () => hub.read().pulls[GITHUB_PROJECT]?.at(-1) });
        await use(crew);
      },
      async (world) => {
        made = await world.onGitHub(isFork ? { isFork, parent: { id: "R_1", name: "quizlab", owner: { id: "U_1", login: "liam" } } } : {});
        if (isFork) made.addRepository(UPSTREAM, { copyOf: GITHUB_PROJECT, viewerPermission: "READ" });
      },
    );
  },
  hub: async ({ crew }, use) => use(worlds.get(crew) as Hub),
  at: async ({ crew, isFork }, use) => {
    await use(await mateIn(crew, { remotes: ["origin", ...(isFork ? [gitHubAddress(UPSTREAM)] : [])] }));
  },
});

/** A test that waits for one try more, or two, while the computer is busy. */
test.describe.configure({ timeout: 60_000 });

const refsIn = (all: string): string[] => all.split("\n").filter((ref) => ref !== "");

/** Nothing of the crewmate's work is left here, and the main branch here is as it was. */
async function expectGone(crew: CrewWindow, at: Mate): Promise<void> {
  expect(refsIn(await crew.git("for-each-ref", "--format=%(refname)", "refs/heads", "refs/pomade-crew"))).toEqual(["refs/heads/main"]);
  expect(await crew.git("rev-parse", "main")).toBe(at.main);
  expect(await crew.git("status", "--porcelain")).toBe("");
  expect(await has(at.worktree)).toBe(false);
  await expect.poll(async () => (await readdir(join(crew.state, "landings"), { recursive: true })).filter((name) => name.endsWith(".json"))).toEqual([]);
}

test("the card opens a pull request, and Merge waits for its checks and merges it on GitHub as one commit", async ({ crew, at, hub }) => {
  hub.set({ checks: [check("IN_PROGRESS", "")] });
  await at.commit("form.txt", "words beside the field\n", "wip");
  await at.commit("form.txt", "words beside each field\n", "wip 2");
  await at.show(WORDS);
  expect(hub.pull()).toMatchObject({ number: 1, title: "Say what is wrong beside each field", body: "The form keeps what was typed.", state: "OPEN" });
  expect(await hub.git("rev-list", "--count", `main..${at.branch}`)).toBe("1");
  at.rest();
  const card = await openCard(crew);
  await expect(card.locator("footer").getByRole("button")).toHaveText(["Discard", "Merge the pull request", "Chat"]);
  await button(card, "Merge the pull request").click();
  await expect(card.getByText("Not merged yet. A check on the pull request is still running: CI / unit. It can merge when it passes.")).toBeVisible(AGAIN);
  expect(hub.pull()?.state).toBe("OPEN");
  hub.set({ checks: [check("COMPLETED", "SUCCESS")] });
  await expect(card.getByText(/^Merged on GitHub as [0-9a-f]{7}$/)).toBeVisible(AGAIN);
  await expectGone(crew, at);
  expect(refsIn(await hub.git("for-each-ref", "--format=%(refname)"))).toEqual(["refs/heads/main"]);
  expect(await hub.git("log", "--format=%s", `${at.main}..main`)).toBe("Say what is wrong beside each field");
  expect(await hub.git("show", "main:form.txt")).toBe("words beside each field");
  expect(await at.task()).toMatchObject({ status: "done", pullRequest: { number: 1 } });
  expect(crew.fake.agentTabs.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
});

test("a check that failed is refused: the card opens again, the crewmate is back with its name, and the next version goes on the same pull request", async ({ crew, at, hub }) => {
  hub.set({ checks: [check("COMPLETED", "FAILURE")] });
  await at.commit("form.txt", "words\n", "Say what is wrong");
  const id = await at.show(WORDS);
  at.rest();
  const card = await openCard(crew);
  await button(card, "Merge the pull request").click();
  await expect(card.getByText(/^Nothing was changed\. A check on the pull request did not pass: CI \/ unit\./)).toBeVisible();
  expect(await crew.saved(id)).toMatchObject({ state: "open", revision: 2 });
  await expect.poll(() => crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId).toBeDefined();
  const back = crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId ?? "";
  crew.fake.updateAgentTab(back, { state: "idle" });
  await expect.poll(() => crew.fake.sentAgentTexts.find(({ tabId }) => tabId === back)?.text).toContain("CI / unit");

  hub.set({ checks: [check("COMPLETED", "SUCCESS")] });
  await at.commit("form.txt", "better words\n", "Say it better");
  await expect.poll(async () => (await at.task()).crewmate.tabId).toBe(back);
  await at.show(WORDS);
  expect(await hub.git("rev-list", "--count", `main..${at.branch}`)).toBe("2");
  await aMoment(crew.page);
  await button(card, "Merge the pull request").click();
  await expect(card.getByText(/^Merged on GitHub as/)).toBeVisible();
  expect(hub.read().pulls[GITHUB_PROJECT]).toHaveLength(1);
  expect(await hub.git("rev-list", "--count", `${at.main}..main`)).toBe("1");
  await expectGone(crew, at);
});

test("a backend killed after GitHub merged and before it heard so finishes the landing at its next start, once", async ({ crew, at, hub }) => {
  await at.commit("form.txt", "words\n", "Say what is wrong");
  await at.show(WORDS);
  at.rest();
  hub.set({ slowMergeMs: 5_000 });
  await button(await openCard(crew), "Merge the pull request").click();
  await expect.poll(() => hub.pull()?.state).toBe("MERGED");
  await crew.killBackend();
  expect((await at.task()).status).toBe("active");
  await crew.startBackend();
  await expect.poll(async () => (await at.task()).status, AGAIN).toBe("done");
  expect(await hub.git("rev-list", "--count", `${at.main}..main`)).toBe("1");
  expect((await at.history()).filter(({ kind }) => kind === "landed")).toMatchObject([{ commit: await hub.git("rev-parse", "main"), pullRequest: 1 }]);
  await expectGone(crew, at);
});

test("Discard says that it closes the pull request, and does", async ({ crew, at, hub }) => {
  await at.commit("form.txt", "words\n", "Say what is wrong");
  await at.show(WORDS);
  at.rest();
  const card = await openCard(crew);
  await button(card, "Discard").click();
  await expect(card.getByRole("alert")).toHaveText(
    "Discard closes pull request #1 without merging and deletes the branch, here and on GitHub, and its worktree, with every commit that is not on main. Press Discard again to do it.",
  );
  expect(hub.pull()?.state).toBe("OPEN");
  await aMoment(crew.page);
  await button(card, "Discard").click();
  await expect(card.getByText("Closed pull request #1 and discarded the branch and its worktree")).toBeVisible();
  expect(hub.pull()?.state).toBe("CLOSED");
  expect(refsIn(await hub.git("for-each-ref", "--format=%(refname)"))).toEqual(["refs/heads/main"]);
  expect(await hub.git("rev-parse", "main")).toBe(at.main);
  expect((await at.task()).status).toBe("dropped");
  await expectGone(crew, at);
});

/** What the copies hold, and what they and their originals are called. */
const PRIVATE = /docs\/|supplier|miller|Knowledge|Leave out/i;

/** Every file, message and branch name GitHub has been sent. */
const allOn = async (hub: Hub): Promise<string> => {
  const names = await hub.git("log", "--all", "--name-only", "--format=%H%n%B");
  const texts = await hub.git("log", "--all", "-p", "--format=");
  return [names, texts, JSON.stringify(hub.read().pulls)].join("\n");
};

test("copies of private files never reach GitHub, in no commit and no word", async ({ crew, at, hub }) => {
  const { receipt } = await withCopies(crew, at);
  expect(receipt).toContain("- docs/plan.md, a copy of");
  expect(receipt).toContain("Pull request #1 shows this version");
  const sent = await allOn(hub);
  expect(sent).toContain("words beside the field");
  expect(sent).not.toMatch(PRIVATE);
  expect(hub.pull()).toMatchObject({ title: "Say what is wrong", body: "" });
  at.rest();
  await button(await openCard(crew), "Merge the pull request").click();
  await expect.poll(async () => (await at.task()).status).toBe("done");
  expect(await allOn(hub)).not.toMatch(PRIVATE);
  await expectGone(crew, at);
});

for (const step of ["prepared", "ended"] as const) {
  test(`a file put back is in a new version, waited for and merged once, the backend killed with its note at "${step}"`, async ({ crew, at, hub }) => {
    hub.set({ checks: [check("IN_PROGRESS", "")] });
    const { edited } = await withCopies(crew, at);
    at.rest();
    const card = await openCard(crew);
    const section = card.getByRole("region", { name: "Left out" });
    await section.getByRole("button", { name: "Show the files left out" }).click();
    await section.getByRole("button", { name: "Put back docs/plan.md" }).click();
    await button(card, "Merge the pull request").click();
    await expect(card.getByText("Not merged yet. A check on the pull request is still running: CI / unit. It can merge when it passes.")).toBeVisible(AGAIN);
    const pushed = await hub.git("rev-parse", at.branch);
    expect(await hub.git("ls-tree", "-r", "--name-only", pushed, "docs/")).toBe("docs/plan.md");
    expect(await hub.git("rev-list", "--count", `main..${pushed}`)).toBe("2");
    expect(await allOn(hub)).not.toMatch(/docs\/flour|miller|Put back|Leave out/);
    await crew.killBackend();
    const folder = join(crew.state, "landings");
    const [note = ""] = (await readdir(folder, { recursive: true })).filter((name) => name.endsWith(".json"));
    const { added, ...landing } = JSON.parse(await readFile(join(folder, note), "utf8")) as { step: string; added: string };
    expect(landing.step).toBe("prepared");
    // At "ended" the version is on GitHub and the note does not know of its commit yet.
    await writeFile(join(folder, note), JSON.stringify(step === "ended" ? { ...landing, step } : { ...landing, added }));
    await crew.startBackend();
    await expect(card.getByText(/^Not merged yet\. A check/)).toBeVisible();
    expect(await hub.git("rev-parse", at.branch)).toBe(pushed);
    hub.set({ checks: [check("COMPLETED", "SUCCESS")] });
    await expect(card.getByText(/^Merged on GitHub as/)).toBeVisible(AGAIN);
    expect(await hub.git("rev-list", "--count", `${at.main}..main`)).toBe("1");
    expect(await hub.git("show", "main:docs/plan.md")).toBe(edited.trimEnd());
    expect(hub.read().pulls[GITHUB_PROJECT]).toHaveLength(1);
    await expect(section.getByRole("status")).toHaveText("1 private file did not land · 1 landed on your word");
    await expectGone(crew, at);
  });
}

test("with gh signed out nothing is started and nothing is left; work asked for as local-only starts", async ({ crew, hub }) => {
  hub.set({ outage: "signed-out" });
  const params = ["start", "--title", "Rewrite the order form", "--goal", "Each field says what is wrong.", "--user-words", "It loses what I typed!"];
  expect(await crew.crew(params)).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("gh auth login") });
  expect(refsIn(await crew.git("for-each-ref", "--format=%(refname)", "refs/heads"))).toEqual(["refs/heads/main"]);
  expect(await crew.crew([...params, "--delivery", "local-only"])).toMatchObject({ exitCode: 0 });
});

test("a start on a main that is behind asks for the captain's answer; with the pull the crewmate's branch is at GitHub's main", async ({ crew, hub }) => {
  const params = ["start", "--title", "Rewrite the order form", "--goal", "Each field says what is wrong.", "--user-words", "It loses what I typed!"];
  const here = await crew.git("rev-parse", "main");
  const theirs = await hub.git("-c", "user.name=Liam", "-c", "user.email=liam@example.com", "commit-tree", "main^{tree}", "-p", "main", "-m", "fix: a comma");
  await hub.git("update-ref", "refs/heads/main", theirs);
  const refused = await crew.crew(params);
  expect(refused).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("1 commit behind GitHub's main. Ask the captain whether to pull first") });
  expect(refsIn(await crew.git("for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/pomade-crew"))).toEqual([`${here} refs/heads/main`]);
  expect(crew.fake.agentTabs.map(({ tabId }) => tabId)).toEqual([AGENT.tabId]);
  const started = await crew.crew([...params, "--main", "pull"]);
  expect(started).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("The local main was pulled first, 1 commit.") });
  const refs = refsIn(await crew.git("for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/pomade-crew"));
  expect(refs).toEqual([expect.stringMatching(new RegExp(`^${theirs} refs/heads/crew/rewrite-the-order-form-`)), `${theirs} refs/heads/main`]);
});

test.describe("an account that may not merge", () => {
  test.use({ isFork: true });

  test("has a note that the maintainer decides; Done closes the task and leaves the pull request", async ({ crew, at, hub }) => {
    await at.commit("form.txt", "words\n", "Say what is wrong");
    await at.show(WORDS);
    at.rest();
    const card = await openCard(crew);
    await expect(card.locator("footer").getByRole("button")).toHaveText(["Done", "Chat"]);
    const [pull] = hub.read().pulls[UPSTREAM] ?? [];
    expect(pull).toMatchObject({ number: 1, state: "OPEN", from: GITHUB_PROJECT });
    await button(card, "Done").click();
    await expect(card.getByText("Closed the task. Pull request #1 stays open for its maintainer")).toBeVisible();
    expect((await at.task()).status).toBe("done");
    expect(hub.read().pulls[UPSTREAM]).toMatchObject([{ state: "OPEN" }]);
    expect(refsIn(await hub.git("for-each-ref", "--format=%(refname)"))).toEqual([`refs/heads/${at.branch}`, "refs/heads/main"]);
    await expectGone(crew, at);
  });
});
