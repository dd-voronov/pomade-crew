import type { TaskBrowserFact } from "@shared/taskBrowser";
import { describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { EMIT_CARD_TOOL } from "../pi/cardTool";
import type { CrewmateSpec } from "../orchestrator/crewSession";
import { bindTool } from "../session/tools";
import { HomeBrowsers, type PlacedBrowsers } from "../placed/placedBrowsers";
import type { BrowserAnswer } from "./crewmateCommands";
import { type BrowserPagesNews, type HostBrowserPages, HostPages } from "./hostPages";
import type { PrivateSites } from "./privateSites";

/**
 * Tasks' browsers whose pages the host keeps: a crewmate's steps go to it as
 * they came, its cards pause and name the host's browser, and what the host
 * says of a page is the task's history and its crewmate's wakes.
 */
const HANDLE = { session: "run-1", generation: 1 };
const OPEN: Extract<TaskBrowserFact, { state: "open" }> = {
  state: "open",
  site: "quiz.example",
  url: "https://quiz.example/login",
  title: "Quiz",
  ...HANDLE,
};

function hosted() {
  const shown: { fact: TaskBrowserFact | undefined; stands: boolean } = {
    fact: OPEN,
    stands: true,
  };
  let news: BrowserPagesNews | undefined;
  const run = vi.fn(async (): Promise<BrowserAnswer> => ({ text: "done" }));
  const request = vi.fn(
    async (): ReturnType<HostBrowserPages["request"]> => ({ ok: true, handle: HANDLE }),
  );
  const pages = {
    run,
    request,
    fact: () => shown.fact,
    stands: vi.fn(async () => shown.stands),
    waits: () => false,
    turn: vi.fn(),
    stop: vi.fn(),
    close: vi.fn(),
    attach: (given: BrowserPagesNews) => {
      news = given;
    },
  } satisfies HostBrowserPages;
  const notes: string[] = [];
  const task = {
    id: "t1",
    title: "Fix the quiz",
    project: "/projects/quiz",
    saveTo: "/data/t1/evidence",
    uploadFrom: "/copies/t1",
  };
  const back = vi.fn();
  const options = {
    pages,
    task: (id: string) => (id === "t1" ? task : undefined),
    isOpen: (id: string) => id === "t1",
    note: (_task: string, text: string) => void notes.push(text),
    onChange: vi.fn(),
    onReturned: back,
    onUnanswered: vi.fn(),
    onSlotFree: vi.fn(),
  };
  const browsers = new HostPages(options);
  return { browsers, pages, shown, notes, task, back, options, news: () => news as BrowserPagesNews };
}

describe("a crewmate's steps on a page the host keeps", () => {
  it("go to the host as they came, with the task they are of", async () => {
    const { browsers, pages, task } = hosted();
    const browser = browsers.forTask("t1");
    expect(await browser.navigate({ url: "http://localhost:5173/" })).toEqual({ text: "done" });
    await browser.act({ action: "click", ref: "g1:e1" });
    await browser.pages();
    expect(pages.run.mock.calls).toEqual([
      [task, "navigate", { url: "http://localhost:5173/" }],
      [task, "act", { action: "click", ref: "g1:e1" }],
      [task, "pages", {}],
    ]);
  });

  it("are refused in words for a start command and for a task that is gone", async () => {
    const { browsers, pages } = hosted();
    const start = { command: "pnpm dev", withinSeconds: 30 };
    const saved = await browsers.forTask("t1").navigate({ url: "http://localhost:5173/", start });
    expect(saved).toMatchObject({ refused: "invalid" });
    expect(await browsers.forTask("t2").inspect({})).toMatchObject({ refused: "invalid" });
    expect(pages.run).not.toHaveBeenCalled();
  });

  it("leave a line on the task when a page with the captain's account is photographed", async () => {
    const { browsers, pages, notes } = hosted();
    pages.run.mockResolvedValueOnce({
      text: "Saved.",
      picture: { path: "/data/t1/evidence/a.png", width: 1, height: 1, what: "the visible page" },
      page: { title: "", url: "", refs: "g1", errors: 0, did: "", signedIn: true },
    });
    await browsers.forTask("t1").capture({ reason: "the score is on the card" });
    expect(notes).toEqual([
      "photographed its browser's page, which may show your account: the score is on the card",
    ]);
  });
});

describe("what the host says of a page", () => {
  it("is the task's history, each step once", () => {
    const { news, notes } = hosted();
    const waiting = { ...OPEN, control: "waiting" as const };
    const held = { ...OPEN, control: "captain" as const };
    const steps: (TaskBrowserFact | undefined)[] = [
      undefined,
      OPEN,
      { ...OPEN, did: "read the page" },
      waiting,
      held,
      { ...held, title: "Home" },
      OPEN,
      { state: "stopped", site: OPEN.site, url: OPEN.url, stopped: "captain", at: 1, ...HANDLE },
      { ...OPEN, generation: 2 },
      undefined,
    ];
    for (const [at, now] of steps.entries())
      if (at > 0) news().changed("t1", now, steps[at - 1]);
    news().changed("t1", OPEN, OPEN);
    expect(notes).toEqual([
      "opened its browser at quiz.example",
      "asked you to take over its browser at quiz.example",
      "you took control of its browser",
      "you stopped its browser",
      "opened its browser at quiz.example",
    ]);
  });

  it("wakes through the same calls as a browser of this computer", () => {
    const { news, back, options } = hosted();
    news().returned("t1", { site: "quiz.example", once: "w1" });
    news().slotFree("t1", { once: "w2" });
    news().unanswered("t1", { site: "localhost:1", url: "http://localhost:1/", once: "w3" });
    expect(back).toHaveBeenCalledWith("t1", { site: "quiz.example", once: "w1" });
    expect(options.onSlotFree).toHaveBeenCalledWith("t1", { once: "w2" });
    expect(options.onUnanswered).toHaveBeenCalledTimes(1);
  });
});

describe("the captain's steps", () => {
  it("find the browser the card named, or that it is gone", async () => {
    const { browsers, shown } = hosted();
    expect(await browsers.takeControl("t1", HANDLE)).toEqual({ ok: true });
    shown.stands = false;
    expect(await browsers.takeControl("t1", HANDLE)).toMatchObject({ ok: false });
    expect(await browsers.grantSavedSignIn("t1", HANDLE)).toMatchObject({ ok: false });
  });

  it("stop and close it at the host, and leave the pages when the app quits", () => {
    const { browsers, pages } = hosted();
    browsers.closeAll();
    expect(pages.stop).not.toHaveBeenCalled();
    expect(pages.close).not.toHaveBeenCalled();
    browsers.stopByCaptain("t1");
    browsers.closeTask("t1");
    expect(pages.stop).toHaveBeenCalledWith("t1");
    expect(pages.close).toHaveBeenCalledWith("t1");
  });
});

describe("a crewmate's cards", () => {
  fakeCrewTimersEachTest();

  async function onACard() {
    const host = hosted();
    const crewmate = fakeCrewmate();
    const browsers = new HomeBrowsers(
      host.browsers,
      { holds: () => false } as unknown as PlacedBrowsers,
      {} as PrivateSites,
    );
    const h = setup(crewmate, { browsers });
    const { taskId } = await h.supervisor.intake.commission({
      title: "Fix the quiz",
      intent: intentOf("fix the quiz"),
    });
    await tick();
    const emitCard = bindTool(EMIT_CARD_TOOL, h.specs.at(-1) as CrewmateSpec);
    const handoff = (more: object) =>
      emitCard.run({
        title: "Sign in to quiz.example",
        body: "<p>I need your account.</p>",
        browser_handoff: {
          site: "quiz.example",
          reason: "The quiz needs your account",
          after: "check the score",
          ...more,
        },
        actions: [
          { id: "leave", label: "Leave waiting" },
          {
            id: "open",
            label: "Open browser and sign in",
            default: true,
            effect: { kind: "open", target: "browser" },
          },
        ],
      });
    const card = () => h.cardStore.listOpen().find((each) => each.taskId === taskId);
    return { ...host, h, taskId, handoff, card };
  }

  it("pause the host's browser and offer the sign-in it keeps", async () => {
    const { pages, taskId, shown, handoff, card } = await onACard();
    shown.fact = { ...OPEN, offer: { site: "quiz.example", savedAt: 0 } };
    await handoff({});
    expect(pages.request).toHaveBeenCalledWith(taskId, {
      site: "quiz.example",
      reason: "The quiz needs your account",
      after: "check the score",
    });
    expect(card()?.attachment).toMatchObject({ kind: "browser", ...HANDLE, handoff: true });
    expect(card()?.actions).toContainEqual(
      expect.objectContaining({ effect: { kind: "open", target: "browser", savedSignIn: true } }),
    );
  });

  it("say that no kept sign-in was marked once the host has answered the request", async () => {
    const { pages, handoff, taskId } = await onACard();
    pages.request.mockResolvedValueOnce({ ok: true, handle: HANDLE, marked: false });
    expect((await handoff({ saved_failed: true })).text).toContain("saved_failed marked nothing");
    expect(pages.request).toHaveBeenLastCalledWith(
      taskId,
      expect.objectContaining({ savedFailed: true }),
    );
    pages.request.mockResolvedValueOnce({ ok: true, handle: HANDLE, marked: true });
    expect((await handoff({ saved_failed: true })).text).not.toContain("marked nothing");
  });
});
