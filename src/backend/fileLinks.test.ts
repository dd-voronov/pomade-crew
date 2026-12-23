// The files a card names, over real folders and a real worktree, with the kit's fake Pomade to search: what is kept
// with the card, where a press leads, and what the agent is told.

import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { EmitCardParams } from "pomade-kit/cards";
import { createFakeHost } from "pomade-kit/fake-host";
import { connect, HostError, type HostClient, type JsonValue } from "pomade-kit/sdk";
import { expect, it, onTestFinished } from "vitest";

import manifest from "../../app/manifest.json" with { type: "json" };
import { APP_ID } from "../app.ts";
import type { EmitAnswer, FileAnswer, ReadAnswer } from "../cards/api.ts";
import { taskRecord } from "../tasks/record.fixture.ts";
import { NOW, testStore } from "./cards.fixture.ts";
import { cardService, type CardTasks } from "./cardService.ts";
import { fileLinks, type FileLinksOptions } from "./fileLinks.ts";
import { gitWorld } from "./git.fixture.ts";

const PROJECTS = [
  { id: "quizlab", name: "QuizLab", root: "quizlab", group: "shop" },
  { id: "bakery", name: "Bakery", root: "bakery", group: "shop" },
  { id: "garden", name: "Garden", root: "garden" },
];

type Host = NonNullable<ReturnType<FileLinksOptions["host"]>>;

/** `files` are there from the start; the crewmate of `quizlab` works in a worktree. */
async function world(files: string[], { host: over, searchMs, mateOf }: { host?: (real: HostClient) => Host; searchMs?: number; mateOf?: string } = {}) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "crew-links-")));
  onTestFinished(() => rmSync(tmp, { recursive: true, force: true }));
  const { git, branch, run, repo } = gitWorld(tmp);
  const write = (path: string): void => {
    mkdirSync(dirname(join(tmp, path)), { recursive: true });
    writeFileSync(join(tmp, path), "");
  };
  files.forEach(write);
  const { worktree } = await branch("crew/timer");
  const fake = createFakeHost({ manifest, workspaceRoot: tmp, projects: PROJECTS, groups: [{ id: "shop", name: "Shop" }], files: Object.fromEntries(files.map((path) => [path, ""])), agentTabs: [{ tabId: "tab-2", projectId: "quizlab", agentId: "claude", sessionId: "c-1", cwd: worktree }] });
  const connected = await connect({ transport: fake.transport });
  if (connected.status !== "connected") throw new Error(connected.status);
  const { host } = connected;
  onTestFinished(() => host.close());
  const task = taskRecord({ worktreeDir: worktree.slice(tmp.length + 1) });
  const tasks: CardTasks = {
    mates: { groupOf: () => mateOf, writerOf: () => ({ role: "crewmate", scope: "mate-shop", meta: "" }), refusalOf: () => undefined, withMerges: (_group, body) => ({ body, listed: () => {} }), answer: () => {}, of: () => null },
    newProjects: { isPress: () => false, press: () => "", emitRefusal: () => undefined },
    ownerActed: () => {},
    ownersWords: () => undefined,
    bringBack: () => Promise.reject(new Error("bringBack")),
    ownTask: () => (mateOf === undefined ? { folder: "quiz-1", task } : undefined),
    named: () => task,
    groupOf: () => null,
    mergeCards: { offer: () => Promise.reject(new Error("offer")), shapeRefusal: () => undefined, keep: () => {} },
    landings: { kindOf: () => undefined, press: () => Promise.reject(new Error("press")), of: () => null, leftOut: () => [], pullRequestOf: () => null },
  };
  const said: string[] = [];
  const store = testStore();
  const links = fileLinks({ workspace: tmp, git, host: () => over?.(host) ?? host, say: (words) => said.push(words), ...(searchMs === undefined ? {} : { searchMs }) });
  const handlers = cardService({ store, workspace: tmp, agentTabs: () => host.agentTabs, delivery: { deliverAnswer: () => {}, of: () => null }, tasks, links, changed: () => {}, say: () => {}, now: () => NOW });
  const call = async (method: string, request: unknown): Promise<JsonValue> => (await handlers[method]?.(request as JsonValue, { from: APP_ID })) ?? null;
  const caller = { tabId: "tab-2", projectId: "quizlab" };
  return {
    tmp,
    repo,
    worktree,
    fake,
    run,
    said,
    write,
    emit: async (body: string, more: Partial<EmitCardParams> = {}) => (await call("cards.emit", { caller, cwd: worktree, params: { title: "The timer", id: "timer", body, ...more } })) as Extract<EmitAnswer, { status: "shown" }>,
    reply: async (text: string) => (await call("cards.reply", { caller, params: { card_id: "timer", text } })) as { status: string; text: string },
    links: async () => ((await call("cards.read", { cardId: "timer", caller })) as unknown as Extract<ReadAnswer, { status: "ok" }>).links,
    file: async (link = 0, at = 0) => (await call("cards.file", { cardId: "timer", caller, link, at })) as FileAnswer,
  };
}

it("stops at the nearest level with a match, and leaves a name with more than ten to be plain text", async () => {
  const many = Array.from({ length: 11 }, (_, at) => `quizlab/${at}/index.ts`);
  const { emit, links } = await world(["quizlab/docs/plan.md", "bakery/docs/plan.md", "bakery/oven.md", "garden/oven.md", "garden/beds.md", "notes.md", "bakery/a/README.md", "bakery/b/README.md", "quizlab/main.ts", "quizlab/docs/ideas/x.txt", ...many]);
  const made = await emit("<p>plan.md, oven.md, beds.md, notes.md, README.md, index.ts, e.g. node.js 1.2.3, <code>main</code>, docs/ideas</p>");
  expect(made).toMatchObject({ status: "shown" });
  expect(made).not.toHaveProperty("notThere");
  expect(await links()).toEqual([
    { name: "plan.md", paths: ["quizlab/docs/plan.md"] },
    { name: "oven.md", paths: ["bakery/oven.md"] },
    { name: "beds.md", paths: ["garden/beds.md"] },
    { name: "notes.md", paths: ["notes.md"] },
    { name: "README.md", paths: ["bakery/a/README.md", "bakery/b/README.md"] },
  ]);
});

it("looks for a first mate's names in all of its group's projects alike, then in the workspace", async () => {
  const { emit, links, said } = await world(["quizlab/docs/plan.md", "bakery/docs/plan.md", "bakery/oven.md", "garden/oven.md", "garden/beds.md", "notes.md", ...Array.from({ length: 11 }, (_, at) => `${at % 2 ? "quizlab" : "bakery"}/${at}/index.ts`)], { mateOf: "shop" });
  const made = await emit("<p>plan.md, oven.md, beds.md, notes.md, index.ts, docs/plan.md, docs/gone.md</p>");
  expect(said).toEqual([]);
  expect(made).toMatchObject({ status: "shown", notThere: ["docs/gone.md"] });
  expect(await links()).toEqual([
    { name: "plan.md", paths: ["quizlab/docs/plan.md", "bakery/docs/plan.md"] },
    { name: "oven.md", paths: ["bakery/oven.md"] },
    { name: "beds.md", paths: ["garden/beds.md"] },
    { name: "notes.md", paths: ["notes.md"] },
    { name: "docs/plan.md", paths: ["quizlab/docs/plan.md", "bakery/docs/plan.md"] },
  ]);
});

it("takes ten files of one name, and the one a whole path names", async () => {
  const ten = Array.from({ length: 10 }, (_, at) => `quizlab/${at}/index.ts`);
  const { emit, links } = await world([...ten, "quizlab/docs/a.md", "quizlab/old/quizlab/docs/a.md"]);
  await emit("<p>index.ts and <code>quizlab/docs/a.md</code></p>");
  const [index, a] = await links();
  expect(index?.paths).toHaveLength(10);
  expect(a?.paths).toEqual(["quizlab/docs/a.md"]);
});

it("opens a crewmate's file from its worktree while that is there, and from the project once it is gone", async () => {
  const { emit, links, file, worktree, repo, run, write, tmp } = await world(["quizlab/other/timer.md"]);
  write(`${worktree.slice(tmp.length + 1)}/docs/timer.md`);
  // The one in the worktree is the nearest; an absolute path there is the same file.
  await emit(`<p>timer.md</p><code>${worktree}/docs/timer.md</code>`);
  expect(await links()).toEqual([
    { name: "timer.md", paths: ["quizlab/docs/timer.md"] },
    { name: `${worktree}/docs/timer.md`, paths: ["quizlab/docs/timer.md"] },
  ]);
  expect(await file()).toEqual({ status: "ok", path: `${worktree.slice(tmp.length + 1)}/docs/timer.md`, projectId: "quizlab" });

  run(["add", "."], worktree);
  run(["commit", "-qm", "docs: the timer"], worktree);
  run(["worktree", "remove", worktree], repo);
  expect(await file()).toEqual({ status: "missing" });
  run(["merge", "-q", "crew/timer"], repo);
  expect(await file()).toEqual({ status: "ok", path: "quizlab/docs/timer.md", projectId: "quizlab" });
});

it("follows a project that moved, and says when a file is gone", async () => {
  const { emit, links, file, fake, tmp } = await world(["garden/beds.md", "notes.md"]);
  await emit("<p>beds.md and notes.md</p>");
  renameSync(join(tmp, "garden"), join(tmp, "yard"));
  expect(await file(0)).toEqual({ status: "missing" });
  fake.writeFile("yard/beds.md", "");
  fake.updateProject("garden", { root: "yard" });
  expect((await links())[0]?.paths).toEqual(["yard/beds.md"]);
  expect(await file(0)).toEqual({ status: "ok", path: "yard/beds.md", projectId: "garden" });
  expect(await file(1)).toEqual({ status: "ok", path: "notes.md", projectId: "__workspace__" });
  rmSync(join(tmp, "notes.md"));
  expect(await file(1)).toEqual({ status: "missing" });
  // The body's frame may say any number.
  for (const [link, at] of [[7, 0], [0, 3], [-1, 0]] as const) expect(await file(link, at)).toEqual({ status: "missing" });
});

it("tells the agent of the paths that are not there, never of a word, an ignored file or one outside the workspace", async () => {
  const { emit, reply, write, links } = await world(["quizlab/docs/plan.md"]);
  write("quizlab/node_modules/lib/index.js");
  const made = await emit("<p>docs/plan.md, docs/gone.md, gone.md, and/or, example.com/a.html, node_modules/lib/index.js, /etc/none/a.conf</p>");
  expect(made).toMatchObject({ status: "shown", notThere: ["docs/gone.md"] });
  const answered = await reply("It is in `docs/plan.md`, not in docs/lost.md.");
  expect(answered.status).toBe("answered");
  expect(answered.text).toContain("No file is at docs/lost.md, so it is plain text there and no link.");
  expect((await links()).map(({ name }) => name)).toEqual(["docs/plan.md"]);
});

it("keeps the links of names that stay on a revised card or in its thread, and drops the rest", async () => {
  const { emit, reply, links, fake, tmp, write } = await world(["quizlab/a.md", "quizlab/b.md", "quizlab/c.md"]);
  await emit("<p>a.md and b.md</p>");
  await reply("See c.md.");
  rmSync(join(tmp, "quizlab/b.md"));
  fake.deleteFile("quizlab/b.md");
  write("quizlab/d.md");
  fake.writeFile("quizlab/d.md", "");
  await emit("<p>b.md and d.md</p>");
  expect((await links()).map(({ name }) => name)).toEqual(["b.md", "d.md", "c.md"]);
});

it.each<[string, (real: HostClient) => Host]>([
  ["does not know the search", (real) => ({ ...real, files: { ...real.files, findByName: () => Promise.reject(new HostError("unknown-method", "files.findByName")) } })],
  ["does not answer in time", (real) => ({ ...real, files: { ...real.files, findByName: () => new Promise(() => {}) } })],
])("shows the card with plain text where Pomade %s", async (_what, host) => {
  const { emit, links } = await world(["quizlab/a.md"], { host, searchMs: 50 });
  const made = await emit("<p>a.md and docs/gone.md</p>");
  expect(made).toMatchObject({ status: "shown" });
  expect(made).not.toHaveProperty("notThere");
  expect(await links()).toEqual([]);
});
