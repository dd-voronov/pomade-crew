// The operation a press sets going, against steps of the test's own: its order, its waits and refusals, and a
// stop after every step, with the state on disk alone taken up by the next start.

import { readdirSync } from "node:fs";
import { join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { QUIZLAB } from "./cards.fixture.ts";
import { type Hindrance, type Landing, type LandingKind, type Landings, landings, type LandingWork } from "./landings.ts";
import { tempFolder } from "./tasks.fixture.ts";

const TASK = "project--quizlab/QUIZ-1-0a1b2c3d";
const PLACE = { owner: QUIZLAB, cardId: "card-1" };
const pressOn = (kind: LandingKind = "merge", after: Landing["after"] = "close") => ({ task: TASK, kind, place: PLACE, revision: 1, after, head: "abc1234", message: "Add the quiz timer" });

/** The steps as they change a world: each notes that it was done once, and a second time changes nothing. */
function world() {
  const state = tempFolder();
  const did: string[] = [];
  const hindered: Partial<Record<"end" | "prepare" | "merge" | "remove" | "renew" | "resume", Hindrance>> = {};
  let pressed = false;
  /** Called before each step, and after its change: a throw is where the process stops. */
  let at = (_moment: string): void => {};
  const once = (what: string): void => {
    if (!did.includes(what)) did.push(what);
  };
  const step =
    <T extends object>(name: keyof typeof hindered, facts: T) =>
    async (): Promise<({ ok: true } & T) | Hindrance> => {
      at(`before ${name}`);
      await Promise.resolve();
      const stands = hindered[name];
      if (stands) return stands;
      once(name);
      at(`after ${name}`);
      return { ok: true, ...facts };
    };
  const work: LandingWork = {
    pressed: () => pressed,
    end: step("end", {}),
    prepare: step("prepare", { head: "abc1234" }),
    merge: step("merge", { commit: "def5678" }),
    remove: step("remove", {}),
    renew: step("renew", {}),
    resume: step("resume", {}),
    settle: () => {
      once("settle");
      at("after settle");
    },
    raise: ({ why }) => {
      once(`raise: ${String(why)}`);
      at("after raise");
    },
  };
  const said: string[] = [];
  const open = (): Landings => {
    const made = landings({ state, work, changed: () => said.push("changed"), say: (words) => said.push(words), retryMs: 60_000 });
    onTestFinished(() => made.stop());
    return made;
  };
  return {
    did,
    hindered,
    said,
    open,
    take: () => {
      pressed = true;
      return { ok: true };
    },
    stopAt: (hook: (moment: string) => void) => (at = hook),
    left: () => readdirSync(join(state, "landings"), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".json")),
  };
}

const MERGE = ["end", "prepare", "merge", "remove", "settle"];
const GOES_ON = ["end", "prepare", "merge", "remove", "renew", "settle", "resume"];
const DROP = ["end", "prepare", "remove", "settle"];
const WAYS: [string, LandingKind, Landing["after"], string[]][] = [
  ["a merge that closes the task", "merge", "close", MERGE],
  ["a merge after which it goes on", "merge", "continue", GOES_ON],
  ["a drop", "discard", "close", DROP],
  ["a close", "close", "close", DROP],
];

it.each(WAYS)("%s does its steps in order and leaves no file", async (_name, kind, after, steps) => {
  const { did, open, take, left } = world();
  const made = open();
  expect(made.press(pressOn(kind, after), take)).toEqual({ ok: true });
  await made.settled();
  expect(did).toEqual(steps);
  expect(left()).toEqual([]);
  expect(made.of(TASK)).toBeUndefined();
});

const MOMENTS = WAYS.flatMap(([name, kind, after, steps]) =>
  steps.flatMap((step) => (step === "settle" ? ["after settle"] : [`before ${step}`, `after ${step}`]).map((moment) => [name, moment, kind, after, steps] as const)),
);

it.each(MOMENTS)("%s, stopped %s, ends the same after the next start", async (_name, moment, kind, after, steps) => {
  const { did, open, take, left, stopAt } = world();
  const first = open();
  stopAt((now) => {
    if (now !== moment) return;
    // Nothing the process would do after this moment happens.
    first.stop();
    stopAt(() => {});
    throw new Error("stopped");
  });
  first.press(pressOn(kind, after), take);
  await new Promise((done) => setTimeout(done, 5));
  expect(left()).toHaveLength(1);
  const second = open();
  second.tryAll();
  await second.settled();
  expect(did).toEqual(steps);
  expect(left()).toEqual([]);
});

it("starts nothing for a press its card did not take, and drops one the process stopped before the card took", async () => {
  const { did, open, left } = world();
  const made = open();
  expect(made.press(pressOn(), () => ({ ok: false }))).toEqual({ ok: false });
  expect(left()).toEqual([]);
  expect(() =>
    made.press(pressOn(), () => {
      throw new Error("the disk is full");
    }),
  ).toThrow("the disk is full");
  expect(left()).toEqual([]);
  // The note is there while the card takes the press.
  made.press(pressOn(), () => {
    expect(left()).toHaveLength(1);
    const next = open();
    next.tryAll();
    expect(next.of(TASK)).toBeUndefined();
    return { ok: false };
  });
  await made.settled();
  expect(did).toEqual([]);
});

it("makes one landing of two presses, and of a press while it runs or waits", async () => {
  const { did, hindered, open, take } = world();
  hindered.end = { ok: false, waits: true, reason: "The crewmate is still working." };
  const made = open();
  made.press(pressOn(), take);
  expect(made.press(pressOn(), take)).toBe("under-way");
  await made.settled();
  expect(made.of(TASK)).toEqual({ kind: "merge", place: PLACE, waits: "The crewmate is still working." });
  expect(made.press({ ...pressOn(), place: { owner: QUIZLAB, cardId: "card-2" } }, take)).toBe("under-way");
  made.tryAll();
  made.tryAll();
  delete hindered.end;
  await made.settled();
  made.tryAll();
  await made.settled();
  expect(did).toEqual(MERGE);
});

it.each(["end", "prepare", "merge"] as const)("raises the card and brings the crewmate back when %s is refused", async (name) => {
  const { did, hindered, open, take, left } = world();
  hindered[name] = { ok: false, waits: false, reason: "main has changes that are not committed." };
  const made = open();
  made.press(pressOn(), take);
  await made.settled();
  expect(did.slice(-2)).toEqual(["raise: main has changes that are not committed.", "resume"]);
  expect(did).not.toContain("merge");
  expect(did).not.toContain("settle");
  expect(left()).toEqual([]);
});

it.each(["after raise", "before resume", "after resume"])("a refusal, stopped %s, still brings the crewmate back once", async (moment) => {
  const { did, hindered, open, take, left, stopAt } = world();
  hindered.merge = { ok: false, waits: false, reason: "Both changed notes.md." };
  const first = open();
  stopAt((now) => {
    if (now !== moment) return;
    first.stop();
    stopAt(() => {});
    throw new Error("stopped");
  });
  first.press(pressOn(), take);
  await new Promise((done) => setTimeout(done, 5));
  expect(left()).toHaveLength(1);
  const second = open();
  second.tryAll();
  await second.settled();
  expect(did).toEqual(["end", "prepare", "raise: Both changed notes.md.", "resume"]);
  expect(left()).toEqual([]);
});

it("never takes a landing back once the work is on main: what is refused after it is waited for", async () => {
  const { did, hindered, open, take } = world();
  hindered.remove = { ok: false, waits: false, reason: "The worktree has files that are not committed." };
  const made = open();
  made.press(pressOn(), take);
  await made.settled();
  expect(did).toEqual(["end", "prepare", "merge"]);
  expect(made.of(TASK)?.waits).toBe("The worktree has files that are not committed.");
  delete hindered.remove;
  made.tryAll();
  await made.settled();
  expect(did).toEqual(MERGE);
});

it("tries again after an error of its own, and says so", async () => {
  const { did, said, open, take, stopAt } = world();
  let broken = true;
  stopAt((now) => {
    if (now === "before merge" && broken) throw new Error("the disk is full");
  });
  const made = open();
  made.press(pressOn(), take);
  await made.settled();
  expect(made.of(TASK)?.waits).toBe("Something went wrong in Crew. It tries again.");
  expect(said.join("\n")).toContain("the disk is full");
  broken = false;
  made.tryAll();
  await made.settled();
  expect(did).toEqual(MERGE);
});
