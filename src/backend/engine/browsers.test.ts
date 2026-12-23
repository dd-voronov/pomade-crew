// The crewmates' pages over the kit's fake host: steps, the wakes over a restart of Crew and of Pomade, and what a
// crewmate reads when there is no Pomade or no browser in it.

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createFakeHost, type FakeBrowserOptions } from "pomade-kit/fake-host";
import { connect } from "pomade-kit/sdk";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { browserKey, taskOfKey } from "../../engine/browserKeys.ts";
import type { EngineBrowserNews, EngineBrowsers } from "../../engine/browsers.ts";
import type { Group } from "../../groups/api.ts";
import { crewBrowsers } from "./browsers.ts";

let workspace = "";
beforeEach(() => void (workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-browsers-")))));
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const QUIZ: Group = { id: "-g_quiz", name: "Quiz", projects: [{ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab" }] };
const PAGE = "http://localhost:5173/";
const KEY = browserKey(QUIZ.id, "t1");

function world(browsers: FakeBrowserOptions | false = {}, answerWithinMs?: number, declared: object = manifest) {
  const fake = createFakeHost({ manifest: declared as typeof manifest, workspaceRoot: workspace, projects: [{ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", group: QUIZ.id }], groups: [{ id: QUIZ.id, name: QUIZ.name }], browsers });
  const said: string[] = [];
  const crew = () => crewBrowsers({ workspace, say: (words) => void said.push(words), ...(answerWithinMs === undefined ? {} : { answerWithinMs }) });
  const backend = async (pages: ReturnType<typeof crew>) => {
    const connected = await connect({ transport: fake.createTransport({ surface: "backend" }) });
    if (connected.status !== "connected") throw new Error(connected.status);
    onTestFinished(() => connected.host.close());
    await pages.connected(connected.host);
    return connected.host;
  };
  return { fake, said, crew, backend };
}

/** What an engine hears, in order. */
function hears(open: (task: string) => boolean = () => true) {
  const heard: [string, string, unknown][] = [];
  const news: EngineBrowserNews = {
    changed: () => {},
    returned: (task, back) => void heard.push(["returned", task, back]),
    slotFree: (task, free) => void heard.push(["slotFree", task, free]),
    unanswered: (task, page) => void heard.push(["unanswered", task, page]),
    isOpen: open,
  };
  return { heard, news };
}

const steps = (pages: EngineBrowsers, id = "t1") => {
  const task = { id, title: "Fix the quiz", project: join(workspace, "Projects/QuizLab"), saveTo: join(workspace, "Apps/pomade-crew/engine/g/.pomade/data/crewmates", id, "evidence") };
  return (op: Parameters<EngineBrowsers["run"]>[1], input: object = {}) => pages.run(task, op, input);
};
const ASK = { site: "localhost:5173", reason: "The quiz needs your account", after: "check the score" };

it("names a page by its group and task, whatever the group's id starts with", () => {
  expect(taskOfKey(KEY)).toEqual({ groupId: QUIZ.id, task: "t1" });
  expect(KEY).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
  expect(taskOfKey("draft:1")).toBeUndefined();
});

it("opens a page in the task's project, clicks, takes a picture into its folder and reads who has it", async () => {
  const { fake, crew, backend } = world();
  const all = crew();
  await backend(all);
  const pages = all.ofGroup(() => QUIZ);
  const step = steps(pages);
  expect((await step("navigate", { url: PAGE })).page?.url).toBe(PAGE);
  expect(fake.browsers.headerOf(KEY)).toEqual({ project: "QuizLab", title: "Fix the quiz" });
  const read = await step("inspect");
  const ref = /\[(g\d+:e\d+)\]/.exec(read.text)?.[1];
  expect((await step("act", { action: "click", ref })).page?.url).toBe(`${PAGE}more`);
  const { picture } = await step("capture", { name: "quiz" });
  expect(picture?.path).toBe(join(workspace, "Apps/pomade-crew/engine/g/.pomade/data/crewmates/t1/evidence/quiz.png"));
  expect(pages.fact("t1")).toMatchObject({ state: "open", site: "localhost:5173", generation: expect.any(Number) as number });
  await fake.browsers.takeControl(KEY);
  await vi.waitFor(() => expect(pages.fact("t1")).toMatchObject({ control: "captain" }));
  expect(await step("inspect")).toMatchObject({ refused: "refused", held: "captain" });
});

it("wakes a crewmate once when the Owner gives its page back, also when the engine or Crew was away", async () => {
  const { fake, crew, backend } = world();
  const all = crew();
  const host = await backend(all);
  const pages = all.ofGroup(() => QUIZ);
  await steps(pages)("navigate", { url: PAGE });
  const asked = await pages.request("t1", ASK);
  expect(asked).toMatchObject({ ok: true });
  expect(pages.fact("t1")).toMatchObject({ control: "waiting", request: { reason: ASK.reason } });
  await fake.browsers.takeControl(KEY);
  fake.browsers.returnControl(KEY);
  await vi.waitFor(() => expect(fake.browsers.wakes).toHaveLength(1));
  // No engine has taken it, so Pomade keeps it.
  host.close();
  const next = crew();
  await backend(next);
  expect(fake.browsers.wakes).toHaveLength(1);
  const { heard, news } = hears();
  next.ofGroup(() => QUIZ).attach(news);
  expect(heard).toEqual([["returned", "t1", { site: "localhost:5173", after: ASK.after, once: expect.stringMatching(/^pomade:/) as string }]]);
  await vi.waitFor(() => expect(fake.browsers.wakes).toHaveLength(0));
  await next.connected(undefined);
  await backend(next);
  expect(heard).toHaveLength(1);
});

it("brings the Owner's return over a restart of Pomade, with the page as stopped", async () => {
  const { fake, crew, backend } = world();
  const all = crew();
  const host = await backend(all);
  const pages = all.ofGroup(() => QUIZ);
  await steps(pages)("navigate", { url: PAGE });
  await pages.request("t1", ASK);
  await fake.browsers.takeControl(KEY);
  host.close();
  await all.connected(undefined);
  fake.browsers.returnControl(KEY);
  fake.browsers.restartPomade();
  const { heard, news } = hears();
  pages.attach(news);
  await backend(all);
  expect(heard.map(([what, task]) => [what, task])).toEqual([["returned", "t1"]]);
  expect(pages.fact("t1")).toMatchObject({ state: "stopped", quit: true });
});

it("tells of a freed place and of a page that nothing answers at", async () => {
  const { fake, crew, backend } = world({ places: 1 });
  const all = crew();
  await backend(all);
  const pages = all.ofGroup(() => QUIZ);
  const { heard, news } = hears();
  pages.attach(news);
  await steps(pages)("navigate", { url: PAGE });
  expect(await steps(pages, "t2")("navigate", { url: PAGE })).toMatchObject({ refused: "refused" });
  expect(pages.waits("t2")).toBe(true);
  fake.browsers.silence("localhost:5173", true);
  fake.browsers.watch(KEY, true);
  await vi.waitFor(() => expect(heard.map(([what, task]) => [what, task])).toEqual([["unanswered", "t1"]]));
  pages.stop("t1");
  await vi.waitFor(() => expect(heard.at(-1)?.slice(0, 2)).toEqual(["slotFree", "t2"]));
  expect(pages.waits("t2")).toBe(false);
  expect(pages.fact("t1")).toMatchObject({ state: "stopped" });
});

it("stops the pages of one the Owner stopped, and closes those of tasks that ended while Pomade was away", async () => {
  const { fake, crew, backend } = world();
  const all = crew();
  const host = await backend(all);
  const pages = all.ofGroup(() => QUIZ);
  for (const task of ["t1", "t2", "t3"]) await steps(pages, task)("navigate", { url: PAGE });
  all.stopped(QUIZ.id, "t1");
  await vi.waitFor(() => expect(fake.browsers.facts.map(({ state }) => state)).toEqual(["stopped", "open", "open"]));
  const open = new Set(["t1", "t2", "t3"]);
  pages.attach(hears((task) => open.has(task)).news);
  host.close();
  await all.connected(undefined);
  open.delete("t2");
  await backend(all);
  await vi.waitFor(() => expect(fake.browsers.facts.map(({ key }) => taskOfKey(key)?.task)).toEqual(["t1", "t3"]));
  all.gone(QUIZ.id);
  await vi.waitFor(() => expect(fake.browsers.facts.every(({ state }) => state === "stopped")).toBe(true));
});

it("says a crewmate's turn to Pomade, again at each connection, and only for one with a page", async () => {
  const { fake, crew, backend } = world();
  const all = crew();
  const host = await backend(all);
  const pages = all.ofGroup(() => QUIZ);
  pages.turn("t1", true);
  pages.turn("t2", true);
  await steps(pages)("navigate", { url: PAGE });
  await vi.waitFor(() => expect(fake.browsers.turns).toEqual([KEY]));
  host.close();
  await all.connected(undefined);
  fake.browsers.restartPomade();
  expect(fake.browsers.turns).toEqual([]);
  await backend(all);
  await vi.waitFor(() => expect(fake.browsers.turns).toEqual([KEY]));
});

it("answers in a sentence and never hangs when Pomade is away, goes away or says nothing", async () => {
  const { fake, crew, backend } = world({}, 60);
  const all = crew();
  const pages = all.ofGroup(() => QUIZ);
  const step = steps(pages);
  expect(await step("navigate", { url: PAGE })).toMatchObject({ refused: "refused", text: expect.stringContaining("not connected") as string });
  expect(await pages.request("t1", ASK)).toMatchObject({ ok: false });
  const host = await backend(all);
  await step("navigate", { url: PAGE });
  const go = fake.browsers.holdSteps(KEY);
  expect((await step("inspect")).text).toContain("did not answer this step in time");
  const cut = step("inspect");
  await all.connected(undefined);
  host.close();
  expect((await cut).text).toContain("Never send it again unseen");
  go();
});

it("tells a crewmate that there is no browser: a Pomade without one, and a Crew that declares none", async () => {
  const old = world(false);
  const all = old.crew();
  await old.backend(all);
  expect((await steps(all.ofGroup(() => QUIZ))("navigate", { url: PAGE })).text).toContain("no browser for Crew's agents");
  const { browsers: _, ...without } = manifest;
  const undeclared = world({}, undefined, without);
  const none = undeclared.crew();
  await undeclared.backend(none);
  expect((await steps(none.ofGroup(() => QUIZ))("navigate", { url: PAGE })).text).toContain("does not let Crew");
});

it("knows whether the browser a card names is still the one, by Pomade's word", async () => {
  const { fake, crew, backend } = world();
  const all = crew();
  await backend(all);
  const pages = all.ofGroup(() => QUIZ);
  await steps(pages)("navigate", { url: PAGE });
  const asked = await pages.request("t1", ASK);
  if (!asked.ok) throw new Error(asked.text);
  expect(await pages.stands("t1", asked.handle)).toBe(true);
  expect(await pages.stands("t1", { ...asked.handle, generation: asked.handle.generation + 1 })).toBe(false);
  fake.browsers.stopPage(KEY);
  expect(await pages.stands("t1", asked.handle)).toBe(false);
});
