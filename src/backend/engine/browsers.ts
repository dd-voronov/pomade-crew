// The crewmates' web pages, which are Pomade's (`browsers.*`): each step of a crewmate's goes there and its answer comes
// back in the engine's words. Keeps a copy of what is open, which the engine reads at any moment, and the wakes until the
// engine of their group is up. A page is named by its group and task, so what Pomade says of one finds its engine.

import { existsSync } from "node:fs";
import { join } from "node:path";

import type { BrowserAnswer, BrowserFact, BrowserWake } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import { browserKey, factInWords, taskOfKey } from "../../engine/browserKeys.ts";
import type { EngineBrowserAnswer, EngineBrowserFact, EngineBrowserHandle, EngineBrowserNews, EngineBrowserOp, EngineBrowsers, EngineBrowserTask } from "../../engine/browsers.ts";
import type { Group } from "../../groups/api.ts";

type Pomade = Pick<HostClient, "browsers" | "events">;

/** Pomade answers within 55 s; after this long its answer will not come. */
const ANSWER_WITHIN_MS = 60_000;

const AWAY = "Pomade is not connected to Crew at the moment, so this task's browser can't be reached and nothing was done. Do other work first and try again in a minute.";
const LOST = "The connection to Pomade ended during this step, so nobody knows whether it was done. Never send it again unseen: once Pomade is back, look at the page first with `pomade-crew-browser`.";
const LATE = "Pomade did not answer this step in time, so nobody knows whether it was done. Never send it again unseen: look at the page first with `pomade-crew-browser`.";
const NONE = "This Pomade has no browser for Crew's agents, so no page can be opened in this task. Check what you can from your shell, and say in your report what you could not look at. A newer Pomade has one.";
const CLOSED = "Pomade does not let Crew open web pages: the installed Crew does not declare them. Check what you can from your shell, and say in your report what you could not look at.";

export type CrewBrowsers = {
  /** The pages of one group's crewmates, for its engine. */
  ofGroup: (group: () => Group) => EngineBrowsers;
  /** The connection there is now, or none. */
  connected: (pomade: Pomade | undefined) => Promise<void>;
  /** The Owner stopped one crewmate, or all of a group, or all. */
  stopped: (groupId?: string, lane?: string) => void;
  /** The group's engine ended for good. */
  gone: (groupId: string) => void;
};

export type CrewBrowsersOptions = { workspace: string; say: (words: string) => void; answerWithinMs?: number };

const refusal = (text: string): EngineBrowserAnswer => ({ text, refused: "refused" });
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function answerInWords({ reason: _, held, ...answer }: BrowserAnswer): EngineBrowserAnswer {
  return { ...answer, ...(held ? { held: held === "user" ? "captain" : held } : {}) };
}

export function crewBrowsers({ workspace, say, answerWithinMs = ANSWER_WITHIN_MS }: CrewBrowsersOptions): CrewBrowsers {
  let pomade: Pomade | undefined;
  /** Why there are no pages though Pomade is there. */
  let none: string | undefined;
  /** Rejects when the connection ends. */
  let lost: { promise: Promise<never>; now: () => void } | undefined;
  const facts = new Map<string, EngineBrowserFact>();
  /** Not told to an engine yet, by id, in the order they came. */
  const wakes = new Map<string, BrowserWake>();
  /** Told in this run; one that Pomade lists again is only said to have been heard. */
  const told = new Set<string>();
  const engines = new Map<string, EngineBrowserNews>();
  const running = new Set<string>();
  const waiting = new Set<string>();

  /** Something Pomade needs no answer to. One that fails while it is away is made good at the next connection. */
  const tell = (what: string, ask: (to: Pomade) => Promise<void>): void => {
    const to = pomade;
    if (!to || none) return;
    void ask(to).catch((error: unknown) => {
      if (to === pomade) say(`${what}: ${messageOf(error)}`);
    });
  };

  const sayTurn = (key: string): void => {
    if (facts.has(key)) tell("Pomade was not told of a crewmate's turn", (to) => to.browsers.turn(key, running.has(key)));
  };

  const setFact = (key: string, fact: EngineBrowserFact | undefined): EngineBrowserFact | undefined => {
    const before = facts.get(key);
    if (fact) facts.set(key, fact);
    else facts.delete(key);
    if (fact?.state === "open") waiting.delete(key);
    if (fact && !before && running.has(key)) sayTurn(key);
    return before;
  };

  const changed = (key: string, browser: BrowserFact | null): void => {
    const now = browser ? factInWords(browser) : undefined;
    const before = setFact(key, now);
    const of = taskOfKey(key);
    if (of) engines.get(of.groupId)?.changed(of.task, now, before);
  };

  /** Gives a wake to its engine; false while that is not up. */
  const deliver = (wake: BrowserWake): boolean => {
    const { id, key } = wake;
    if (told.has(id)) return true;
    const of = taskOfKey(key);
    if (!of) return true;
    const news = engines.get(of.groupId);
    if (!news) return false;
    // The engine takes each name once, also over a restart of Crew.
    const once = `pomade:${id}`;
    switch (wake.event) {
      case "returned": {
        const { handle, site, after, saved, kept, cancelled } = wake;
        news.returned(of.task, { site, once, ...(after === undefined ? {} : { after }), ...(saved ? { saved } : {}), ...(kept === undefined ? {} : { kept }), ...(cancelled ? { cancelled: { ...handle } } : {}) });
        break;
      }
      case "slotFree":
        waiting.delete(key);
        news.slotFree(of.task, { once });
        break;
      case "unanswered":
        news.unanswered(of.task, { site: wake.site, url: wake.url, once });
    }
    told.add(id);
    return true;
  };
  const deliverAll = (): void => {
    const heard: string[] = [];
    for (const [id, wake] of wakes)
      try {
        if (deliver(wake)) heard.push(id);
      } catch (error) {
        say(`a crewmate was not told of its page: ${messageOf(error)}`);
      }
    for (const id of heard) wakes.delete(id);
    if (heard.length > 0) tell("Pomade was not told that a wake arrived", (to) => to.browsers.heard(heard));
  };
  const woken = (wake: BrowserWake): void => {
    wakes.set(wake.id, wake);
    deliverAll();
  };

  /** Closes the pages of this group's tasks that ended, also while Pomade was away. */
  const sweep = (groupId: string): void => {
    const news = engines.get(groupId);
    if (!news) return;
    for (const key of [...facts.keys()]) {
      const of = taskOfKey(key);
      if (of?.groupId === groupId && !news.isOpen(of.task)) close(key);
    }
  };
  const close = (key: string): void => {
    running.delete(key);
    waiting.delete(key);
    tell("a page of a task that is over was not closed", (to) => to.browsers.close(key));
  };

  /** One call that a crewmate waits for: its answer, or a sentence. Never sent twice. */
  const call = async <T>(ask: (to: Pomade) => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; text: string }> => {
    const [to, ended] = [pomade, lost];
    if (!to || !ended) return { ok: false, text: AWAY };
    if (none) return { ok: false, text: none };
    let late: ReturnType<typeof setTimeout> | undefined;
    try {
      const inTime = new Promise<never>((_, reject) => (late = setTimeout(() => reject(new Error(LATE)), answerWithinMs)));
      return { ok: true, value: await Promise.race([ask(to), ended.promise, inTime]) };
    } catch (error) {
      if (error instanceof HostError) return { ok: false, text: wordsOf(error) };
      return { ok: false, text: messageOf(error) === LATE ? LATE : LOST };
    } finally {
      clearTimeout(late);
    }
  };
  const wordsOf = (error: HostError): string => {
    if (error.code === "unknown-method") return NONE;
    if (error.code === "capability-denied") return CLOSED;
    say(`a crewmate's step in the browser was refused: ${error.code}: ${error.message}`);
    return `Pomade refused this step, and nothing was done: ${error.message}`;
  };

  const keysOf = (groupId?: string, lane?: string): string[] =>
    [...facts.keys()].filter((key) => {
      const of = taskOfKey(key);
      return of !== undefined && (groupId === undefined || of.groupId === groupId) && (lane === undefined || of.task === lane);
    });
  const stop = (key: string): void => {
    if (facts.get(key)?.state === "open") tell("a crewmate's page was not stopped", (to) => to.browsers.stop(key));
  };

  const ofGroup = (group: () => Group): EngineBrowsers => {
    const { id: groupId } = group();
    const keyOf = (task: string): string => browserKey(groupId, task);
    const run = async (task: EngineBrowserTask, op: EngineBrowserOp, input: object): Promise<EngineBrowserAnswer> => {
      const key = keyOf(task.id);
      const project = group().projects.find(({ root }) => join(workspace, root) === task.project);
      const base = { key, title: task.title.trim() || task.id, saveTo: task.saveTo, ...(project ? { projectId: project.id } : {}), ...(task.uploadFrom !== undefined && existsSync(task.uploadFrom) ? { uploadFrom: task.uploadFrom } : {}) };
      // The engine's command makes the input of each operation in the shape Pomade checks.
      const asked = await call((to) => to.browsers.run({ ...base, op, input } as Parameters<Pomade["browsers"]["run"]>[0]));
      if (!asked.ok) return refusal(asked.text);
      if (asked.value.reason === "full") waiting.add(key);
      return answerInWords(asked.value);
    };
    return {
      run,
      async request(task, { savedFailed, ...ask }) {
        const asked = await call((to) => to.browsers.request({ key: keyOf(task), ...ask, ...(savedFailed ? { signInFailed: true } : {}) }));
        if (!asked.ok) return asked;
        const { value } = asked;
        return value.paused ? { ok: true, handle: value.handle, ...(value.marked === undefined ? {} : { marked: value.marked }) } : { ok: false, text: value.text };
      },
      fact: (task) => facts.get(keyOf(task)),
      async stands(task, handle: EngineBrowserHandle) {
        const key = keyOf(task);
        const asked = await call((to) => to.browsers.get(key));
        if (asked.ok) changed(key, asked.value);
        const fact = facts.get(key);
        return fact?.state === "open" && fact.session === handle.session && fact.generation === handle.generation;
      },
      waits: (task) => waiting.has(keyOf(task)),
      turn(task, isRunning) {
        const key = keyOf(task);
        if (isRunning) running.add(key);
        else running.delete(key);
        sayTurn(key);
      },
      stop: (task) => stop(keyOf(task)),
      close: (task) => close(keyOf(task)),
      attach(news) {
        engines.set(groupId, news);
        sweep(groupId);
        deliverAll();
      },
    };
  };

  return {
    ofGroup,
    async connected(given) {
      lost?.now();
      lost = undefined;
      pomade = given;
      none = undefined;
      if (!given) return;
      let end = (): void => {};
      const promise = new Promise<never>((_, reject) => (end = () => reject(new Error(LOST))));
      promise.catch(() => {});
      lost = { promise, now: end };
      try {
        // Heard only from the present connection; the events of one that ended come no more.
        await given.events.subscribe("browsers.changed", ({ key, browser }) => changed(key, browser));
        await given.events.subscribe("browsers.returned", (wake) => woken({ event: "returned", ...wake }));
        await given.events.subscribe("browsers.slotFree", (wake) => woken({ event: "slotFree", ...wake }));
        await given.events.subscribe("browsers.unanswered", (wake) => woken({ event: "unanswered", ...wake }));
        const { browsers, wakes: unheard } = await given.browsers.list();
        if (given !== pomade) return;
        const listed = new Set(browsers.map(({ key }) => key));
        for (const key of [...facts.keys()]) if (!listed.has(key)) changed(key, null);
        for (const browser of browsers) {
          const known = facts.has(browser.key);
          if (known) changed(browser.key, browser);
          else {
            // Read for the first time in this run, and no news: the record has its history.
            const now = factInWords(browser);
            setFact(browser.key, now);
            const of = taskOfKey(browser.key);
            if (of) engines.get(of.groupId)?.changed(of.task, now, now);
          }
          sayTurn(browser.key);
        }
        for (const wake of unheard) if (!wakes.has(wake.id)) wakes.set(wake.id, wake);
        for (const groupId of engines.keys()) sweep(groupId);
        deliverAll();
      } catch (error) {
        if (given !== pomade) return;
        if (error instanceof HostError && (error.code === "unknown-method" || error.code === "capability-denied")) {
          none = error.code === "unknown-method" ? NONE : CLOSED;
          say(`crewmates have no browser: ${error.message}`);
        } else say(`the crewmates' pages were not read: ${messageOf(error)}`);
      }
    },
    stopped: (groupId, lane) => keysOf(groupId, lane).forEach(stop),
    gone(groupId) {
      engines.delete(groupId);
      keysOf(groupId).forEach(stop);
    },
  };
}
