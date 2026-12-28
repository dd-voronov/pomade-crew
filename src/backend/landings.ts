// What a press on a crewmate's card sets going: its branch lands on main, is dropped, or its task closes. Each
// is one operation of several steps, any of which may have to wait, and a stop of the backend between any two
// loses nothing: the operation is written down in the app's machine-local state, `landings/<task's folder>.json`,
// before the card takes the press, again after every step, and the file goes with the last one. A file that is
// there at a start is an operation that was cut short; it goes on from the step it names. So every step may be
// done twice, and does nothing the second time.
//
//   asked     the press is noted, and the card is about to take it
//   ended     the crewmate's session is ended
//   prepared  what comes with the branch is on it (`prepare`), and its version is known
//   merged    the work is on main                                      (a merge alone)
//   removed   the branch and the worktree are gone
//   renewed   the branch and the worktree are there again, from main   (a merge after which the task goes on)
//   settled   the outcome is on the task, and its crewmate comes back  (the same)
//   refused   it cannot be done, and nothing was; `why` says what stood in the way
//   raised    the card asks again
//
// A task has one operation at a time, whichever of its cards is pressed. A merge under a standing direction has no card:
// it is noted the same way, takes the same steps, and has nothing to raise.

import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import type { CardPlace } from "pomade-kit/cards";

import type { MergeOffer } from "../tasks/record.ts";
import type { FileVersion } from "./privateCopies/privateCopies.ts";
import { writeWhole } from "./taskFiles.ts";

export type LandingKind = "merge" | "discard" | "close";
export type LandingStep = "asked" | "ended" | "prepared" | "merged" | "removed" | "renewed" | "settled" | "refused" | "raised";

/** The standing direction a Group Leader merges under, and the group it is the Group Leader of. */
export type UnderDirection = { id: string; text: string; groupId: string };

/** What set the operation going. */
type SetGoing =
  /** The card that was pressed, at the revision the Owner saw. */
  | { place: CardPlace; revision: number; under?: undefined; offer?: undefined }
  /** A direction, and what a card of this merge would have offered. */
  | { place?: undefined; revision?: undefined; under: UnderDirection; offer: Omit<MergeOffer, "cardId"> };

export type Landing = SetGoing & {
  /** The task's folder. */
  task: string;
  kind: LandingKind;
  /** What a merge leaves of the task. */
  after: "close" | "continue";
  /** The version the card showed; of a drop, the version that is dropped. */
  head?: string;
  /** The one commit Crew added on top of `head` after the press. */
  added?: string;
  /** The files kept out of that version which the Owner lets land. */
  putBack?: FileVersion[];
  /** The branch and the worktree stay: they hold work that is not on main. */
  kept?: true;
  /** GitHub did not let Crew close the pull request of a branch that was dropped. */
  open?: true;
  /** The message of the commit on main. */
  message?: string;
  step: LandingStep;
  /** The commit on main; null when the branch had landed before and nobody knows as which. */
  commit?: string | null;
  why?: string;
  at: number;
};

/** What stands in a step's way: `waits` passes by itself and is tried again, else the operation is refused. */
export type Hindrance = { ok: false; waits: boolean; reason: string };
type Step<T = object> = Promise<({ ok: true } & T) | Hindrance>;

/** The steps, each its own function, so that one can be swapped: a merge through a pull request for `merge`. */
export type LandingWork = {
  /** Whether the card holds the press this operation was noted for; one with no card stands by its note alone. */
  pressed(landing: Landing): boolean;
  /** Ends the crewmate's session. */
  end(landing: Landing): Step;
  /** Makes the branch ready: it may add one commit of Crew's, and names the versions. */
  prepare(landing: Landing): Step<Pick<Landing, "head" | "added">>;
  merge(landing: Landing): Step<{ commit: string | null }>;
  /** Takes the branch and the worktree away, or says that they are kept. */
  remove(landing: Landing): Step<Pick<Landing, "kept" | "open">>;
  /** Makes them again, from main. */
  renew(landing: Landing): Step;
  /** Writes the outcome on the task, and tells who waits for it. */
  settle(landing: Landing): void;
  /** Puts the card up again after a refusal. */
  raise(landing: Landing): void;
  /** Brings the crewmate back, and tells it and the agent that started it why. */
  resume(landing: Landing): Step;
};

/** Where a task's operation is: on its way, or waiting for something, in a sentence for the Owner. */
export type LandingNow = { kind: LandingKind; place?: CardPlace; waits: string | null; putBack?: readonly FileVersion[] };

/** An operation as it is asked for. */
export type Asked = SetGoing & Omit<Landing, "step" | "at" | keyof SetGoing>;

export type Landings = {
  /**
   * Notes the operation and has the card take the press. A press while the task has one already, and one the
   * card does not take, start nothing.
   */
  press<Taken extends { ok: boolean }>(landing: Asked, take: () => Taken): Taken | "under-way";
  of(task: string): LandingNow | undefined;
  /** Something changed that an operation may wait for. */
  tryAll(): void;
  /** The tasks an operation of which is taking a step at this moment. */
  atWork(): string[];
  /** Resolves when nothing is being done: every operation is over or waits. */
  settled(): Promise<void>;
  stop(): void;
};

export type LandingsOptions = {
  /** The app's machine-local state. */
  state: string;
  work: LandingWork;
  /** What the card shows of its operation is not what it was. */
  changed: (place: CardPlace) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long after a try the next one is, while something waits. */
  retryMs?: number;
};

const RETRY_MS = 10_000;
const FILE_END = ".json";

type Entry = { landing: Landing; waits: string | null; running: boolean };

export function landings({ state, work, changed: cardChanged, say, now = Date.now, retryMs = RETRY_MS }: LandingsOptions): Landings {
  const folder = join(state, "landings");
  const fileOf = (task: string): string => join(folder, `${task}${FILE_END}`);
  const entries = new Map<string, Entry>();
  let stopped = false;
  /** Asked again after each wait, during which a stop may come. */
  const isStopped = (): boolean => stopped;
  let timer: NodeJS.Timeout | undefined;
  let heard: (() => void)[] = [];

  const changed = (place: CardPlace | undefined): void => {
    if (place) cardChanged(place);
  };
  const keep = (landing: Landing): void => {
    mkdirSync(dirname(fileOf(landing.task)), { recursive: true });
    writeWhole(fileOf(landing.task), `${JSON.stringify(landing)}\n`);
  };
  const forget = (task: string): void => {
    rmSync(fileOf(task), { force: true });
    entries.delete(task);
  };

  mkdirSync(folder, { recursive: true });
  for (const path of readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(FILE_END))) {
    try {
      const landing = JSON.parse(readFileSync(join(folder, path), "utf8")) as Landing;
      // The stop came before the card took the press: nobody was told that anything would happen.
      if (landing.step === "asked" && !work.pressed(landing)) forget(landing.task);
      else entries.set(landing.task, { landing, waits: null, running: false });
    } catch (error) {
      say(`the landing kept in ${path} cannot be read: ${String(error)}`);
    }
  }

  /** Does the step after the one the landing names: the landing then, or what stands in the way; undefined after the last. */
  const next = async (landing: Landing): Promise<Landing | Hindrance | undefined> => {
    const { kind, after, step } = landing;
    const then = async <T extends object>(done: Step<T>, reached: LandingStep): Promise<Landing | Hindrance> => {
      const made = await done;
      if (!made.ok) return made as Hindrance;
      const { ok: _ok, ...facts } = made;
      return { ...landing, ...facts, step: reached };
    };
    switch (step) {
      case "asked":
        return then(work.end(landing), "ended");
      case "ended":
        return then(work.prepare(landing), "prepared");
      case "prepared":
        return kind === "merge" ? then(work.merge(landing), "merged") : then(work.remove(landing), "removed");
      case "merged": {
        const removed = await then(work.remove(landing), "removed");
        // The work is on main: from here on there is nothing to go back to, so what stands in the way is waited for.
        return "waits" in removed ? { ...removed, waits: true } : removed;
      }
      case "removed":
        if (kind === "merge" && after === "continue") {
          const renewed = await then(work.renew(landing), "renewed");
          return "waits" in renewed ? { ...renewed, waits: true } : renewed;
        }
        work.settle(landing);
        return undefined;
      case "renewed":
        work.settle(landing);
        return { ...landing, step: "settled" };
      case "refused":
        work.raise(landing);
        return { ...landing, step: "raised" };
      case "settled":
      case "raised": {
        const resumed = await work.resume(landing);
        return resumed.ok ? undefined : { ...resumed, waits: true };
      }
    }
  };

  const waitFor = (entry: Entry, reason: string): void => {
    if (entry.waits === reason) return;
    entry.waits = reason;
    say(`${entry.landing.task}: the ${entry.landing.kind} waits: ${reason}`);
    changed(entry.landing.place);
  };

  const run = async (entry: Entry): Promise<void> => {
    if (entry.running) return;
    entry.running = true;
    try {
      while (!isStopped()) {
        const { landing } = entry;
        const made = await next(landing);
        if (isStopped()) return;
        if (made === undefined) {
          forget(landing.task);
          say(`${landing.task}: the ${landing.kind} is over`);
          changed(landing.place);
          return;
        }
        if ("waits" in made) {
          if (made.waits) return waitFor(entry, made.reason);
          entry.landing = { ...landing, step: "refused", why: made.reason };
        } else entry.landing = made;
        keep(entry.landing);
        if (entry.waits !== null) {
          entry.waits = null;
          changed(landing.place);
        }
      }
    } catch (error) {
      say(`${entry.landing.task}: the ${entry.landing.kind} stopped after "${entry.landing.step}": ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      waitFor(entry, "Something went wrong in Crew. It tries again.");
    } finally {
      entry.running = false;
      if (![...entries.values()].some(({ running }) => running)) for (const tell of heard.splice(0)) tell();
      wait();
    }
  };

  const wait = (): void => {
    clearTimeout(timer);
    if (!stopped && entries.size > 0) timer = setTimeout(tryAll, retryMs);
  };
  const tryAll = (): void => {
    if (!stopped) for (const entry of entries.values()) void run(entry);
  };

  return {
    press(asked, take) {
      if (entries.has(asked.task)) return "under-way";
      const landing: Landing = { ...asked, step: "asked", at: now() };
      keep(landing);
      let taken: ReturnType<typeof take>;
      try {
        taken = take();
      } catch (error) {
        forget(landing.task);
        throw error;
      }
      if (!taken.ok) {
        forget(landing.task);
        return taken;
      }
      const entry: Entry = { landing, waits: null, running: false };
      entries.set(landing.task, entry);
      void run(entry);
      return taken;
    },
    of(task) {
      const entry = entries.get(task);
      if (!entry) return undefined;
      const { kind, place, putBack } = entry.landing;
      return { kind, ...(place ? { place } : {}), waits: entry.waits, ...(putBack ? { putBack } : {}) };
    },
    tryAll,
    atWork: () => [...entries].flatMap(([task, { running }]) => (running ? [task] : [])),
    settled: () => ([...entries.values()].some(({ running }) => running) ? new Promise((done) => heard.push(done)) : Promise.resolve()),
    stop() {
      stopped = true;
      clearTimeout(timer);
      heard = [];
    },
  };
}
