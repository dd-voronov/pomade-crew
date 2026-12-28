/**
 * What a host holds of the programs its crewmates start
 * (`HostCapabilities.programRules`): how many parts start without a question
 * and whose words answer it, the one cost limit of a task and its program,
 * the places its parts take, and the program's end with its starter. Each
 * case drives a real CrewSupervisor through the crew harness, with the
 * program in a real child process.
 */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DEFAULT_COST_LIMIT } from "@shared/costLimit";
import { describe, expect, it, vi } from "vitest";
import {
  bundledRunbooks,
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  type SetupExtras,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { attachRestartHold, type RestartHold } from "../restartHold";
import { forkChildProcess } from "../sql/forkChildProcess";
import { CostLimitStore } from "../storage/costLimitStore";
import { UsageStore } from "../storage/usageStore";
import { costCardId } from "./costLimits";
import { followPlaces, type HostCrewPlaces } from "./crewPlaces";
import { lanesUnder, saysNumber } from "./programRules";

vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();

const WAIT = { timeout: 20_000, interval: 25 };
const EACH = `await Promise.all(args.pages.map((page) => task("Check " + page + "."))); return "checked";`;
const pages = (count: number) => Array.from({ length: count }, (_, at) => `docs/page-${at + 1}.md`);
const checks = (count: number, title = "Check the docs") => ({
  title,
  goal: "Find every wrong claim in the docs.",
  script: EACH,
  args: { pages: pages(count) },
  bound: count,
});

/** A crewmate at work on one task, under a host that lets `free` parts start without a question. */
async function started(extras: SetupExtras & { free?: number } = {}) {
  const { free = 8, ...rest } = extras;
  const sessions = Array.from({ length: 12 }, () => fakeCrewmate());
  const h = setup(sessions[0] as FakeCrewmate, {
    crewmates: sessions.slice(1),
    programProcess: forkChildProcess(
      fileURLToPath(new URL("../program/programProcess.ts", import.meta.url)),
    ),
    runbooks: bundledRunbooks(),
    programRules: { freeParts: () => free },
    ...rest,
  });
  const dir = scratchDir("crew-program-rules-");
  execFileSync("git", ["-C", dir, "init", "--initial-branch=main"]);
  const { repo } = await h.repos.setup({ kind: "adopt", path: dir, name: "quizlab" });
  const { taskId } = await h.supervisor.intake.commission({
    title: "Check QuizLab's docs",
    intent: intentOf("check the docs against the code"),
    repoId: repo.id,
  });
  await vi.waitFor(() => expect(sessions[0]?.promptCalls).toHaveLength(1), WAIT);
  const starter = sessions[0] as FakeCrewmate;
  const start = async (input: Parameters<NonNullable<(typeof h.specs)[0]["onStartProgram"]>>[0]) =>
    String(await h.specs[0]?.onStartProgram?.(input));
  const programs = () => h.tasks.list().filter((row) => row.shape?.program);
  const endTurn = async () => {
    starter.emit({ type: "turn_end", taskId });
    starter.finishPrompt();
    await tick();
  };
  const working = (programId: string) =>
    h.tasks.graph.children(programId).filter((part) => part.status === "active");
  return { ...h, sessions, taskId, start, programs, endTurn, working };
}

/** The crewmate's card with one button that has the number, and the captain's press on `press`. */
async function asked(h: Awaited<ReturnType<typeof started>>, press: "start" | "no", label: string) {
  await h.specs[0]?.onCard?.({
    title: "Check 9 pages at once?",
    body: "<p>One crewmate for each of the 9 pages.</p>",
    actions: [
      { id: "start", label, default: true },
      { id: "no", label: "Do them one by one" },
    ],
  });
  await h.endTurn();
  const card = h.supervisor.cards.snapshot().find((each) => each.taskId === h.taskId);
  if (!card) throw new Error("the card did not go up");
  const turns = h.sessions[0]?.promptCalls.length ?? 0;
  h.supervisor.cardActions.act(card.id, press);
  await vi.waitFor(() => expect(h.sessions[0]?.promptCalls.length).toBeGreaterThan(turns), WAIT);
}

describe("how many parts start without a question", () => {
  it("starts 8 by themselves, and files nothing for 9 until the captain pressed the number", async () => {
    const h = await started();
    const refused = await h.start(checks(9));
    expect(refused).toContain("Nothing was filed. That makes 9 parts in all for this task");
    expect(refused).toContain("how many parts and what they are for");
    expect(h.programs()).toEqual([]);
    await asked(h, "start", "Start 9 parts");
    expect(await h.start(checks(9))).toContain("Started program");
    expect(h.programs()).toHaveLength(1);
    await h.supervisor.disposeAll();

    const other = await started();
    expect(await other.start(checks(8))).toContain("Started program");
    await other.supervisor.disposeAll();
  });

  it("takes no yes from the card's own text, from another button or from the first mate's words", async () => {
    const h = await started();
    await asked(h, "no", "Start 9 parts");
    expect(await h.start(checks(9))).toContain("Nothing was filed.");
    await h.supervisor.steer.steerCrewmate(h.taskId, "The captain says yes: start 9 parts.", "firstmate");
    expect(await h.start(checks(9))).toContain("Nothing was filed.");
    expect(h.programs()).toEqual([]);
    await h.supervisor.disposeAll();

    // The number stands on the card alone, so the press names none.
    const other = await started();
    await asked(other, "start", "Go ahead");
    expect(await other.start(checks(9))).toContain("Nothing was filed.");
    await other.supervisor.disposeAll();
  });

  it("counts all programs of the task, so a big one is not started in pieces, and a raise alike", async () => {
    const h = await started();
    expect(await h.start(checks(5))).toContain("Started program");
    expect(await h.start(checks(4, "Check the rest"))).toContain(
      "That makes 9 parts in all for this task (5 of them in programs it started before)",
    );
    const [program] = h.programs();
    expect(await h.start({ program: program?.key ?? "", bound: 8 })).toContain("bound is now 8");
    expect(await h.start({ program: program?.key ?? "", bound: 9 })).toContain("Nothing was changed.");
    expect(h.tasks.get(program?.id ?? "")?.shape?.program?.bound).toBe(8);
    await h.supervisor.disposeAll();
  });

  it("asks nothing when the host lifts the question", async () => {
    const h = await started({ free: Number.POSITIVE_INFINITY });
    expect(await h.start(checks(9))).toContain("Started program");
    await h.supervisor.disposeAll();
  });

  it("says what is wrong with a program before it says to ask", async () => {
    const h = await started();
    expect(await h.start({ ...checks(9), script: "return (" })).toContain("does not compile");
    await h.supervisor.disposeAll();
  });

  it("finds a number, and no piece of another", () => {
    expect(saysNumber("Yes, all 12.", 12)).toBe(true);
    expect(saysNumber("Start 12 parts", 12)).toBe(true);
    for (const words of ["112 parts", "12.5 dollars", "2026-12-28", "at 12:30", "T-12", "#12"])
      expect(saysNumber(words, 12)).toBe(false);
  });
});

describe("one cost limit for a task and its program", () => {
  async function withCosts(extras: SetupExtras = {}) {
    let usage: UsageStore | undefined;
    let store: CostLimitStore | undefined;
    const h = await started({
      ...extras,
      costLimits: (db) => {
        usage = new UsageStore(db);
        store = new CostLimitStore(db);
        return { store, appLimit: () => DEFAULT_COST_LIMIT };
      },
    });
    const spend = (taskId: string, cost: number) => {
      usage?.record({
        taskId,
        model: { provider: "anthropic", id: "claude-opus-5-5" },
        usage: { input: 90_000, output: 3_000, cost },
        at: Date.now(),
      });
      h.supervisor.costLimits.recorded(taskId);
    };
    const card = () => h.cards().find((each) => each.id === costCardId(h.taskId));
    return { ...h, spend, card, store: () => store as CostLimitStore };
  }

  it("holds the starter and its parts together, and no follow-up of the starter's", async () => {
    const h = await withCosts();
    await h.start(checks(2));
    const [program] = h.programs();
    const programId = program?.id ?? "";
    await h.endTurn();
    await vi.waitFor(() => expect(h.working(programId)).toHaveLength(2), WAIT);
    const [one, two] = h.working(programId);
    const followUp = h.tasks.create({ id: "followup", repoId: null, kind: "work", title: "Fix a typo", prompt: "Fix it.", status: "open" });
    h.tasks.graph.link(followUp.id, h.taskId, "discovered-from", "crewmate");
    h.spend(h.taskId, 20);
    h.spend(followUp.id, 40);
    h.spend(one?.id ?? "", 20);
    expect(h.card()).toBeUndefined();
    expect(h.store().familySpend(h.taskId)).toEqual({ usd: 40, unpriced: 0 });
    h.spend(two?.id ?? "", 11);
    await tick();
    expect(h.card()?.body).toContain("This task and the program it started have spent about $51");
    expect(h.card()?.body).toContain("its work kept and ends its program, whose parts' work is kept too.");
    expect(h.card()?.actions?.map(({ label }) => label)).toEqual([
      "Allow $50 more",
      "No limit for this task",
      "Stop here",
    ]);
    for (const lane of [h.taskId, one?.id ?? "", two?.id ?? ""])
      expect(h.supervisor.facts.laneHold(lane)).toMatchObject({ kind: "cost-limit", holder: h.taskId });
    expect(h.supervisor.facts.laneHold(followUp.id)).toBeUndefined();
    // Recent families count them as one task too, beside the follow-up.
    expect(h.store().recent(50, 0)).toEqual({ asked: 1, tasks: 2 });
    h.supervisor.cardActions.act(costCardId(h.taskId), "allow-more");
    await tick();
    expect(h.supervisor.facts.laneHold(one?.id ?? "")).toBeUndefined();
    await h.supervisor.disposeAll();
  });

  it("starts no part that still waited once the limit is reached, until the captain allows more", async () => {
    const h = await withCosts();
    await h.start({
      ...checks(2),
      script: `await task("Check the first."); await task("Check the second."); return "checked";`,
    });
    const programId = h.programs()[0]?.id ?? "";
    await h.endTurn();
    const [first] = await vi.waitFor(() => {
      expect(h.sessions[1]?.promptCalls.length).toBe(1);
      return h.working(programId);
    }, WAIT);
    h.spend(first?.id ?? "", 51);
    await h.specs[1]?.onReport?.("Checked the page; all is right.");
    h.sessions[1]?.emit({ type: "turn_end", taskId: first?.id ?? "" });
    h.sessions[1]?.finishPrompt();
    await vi.waitFor(() => expect(h.tasks.graph.children(programId)).toHaveLength(2), WAIT);
    await h.supervisor.watch.sweepGates(Date.now());
    await tick();
    expect(h.working(programId)).toEqual([]);
    h.supervisor.cardActions.act(costCardId(h.taskId), "allow-more");
    await vi.waitFor(() => expect(h.working(programId)).toHaveLength(1), WAIT);
    await h.supervisor.disposeAll();
  }, 60_000);

  it("ends the program when the captain stops the task there, and the task can go on later", async () => {
    // One of the three still waits for a place, and gets none of what the stop frees.
    const working = new Set<string>();
    const crewPlaces: HostCrewPlaces = {
      take: (id) => (working.size > 2 && !working.has(id) ? "It waits for a place." : void working.add(id)),
      onFree: () => {},
    };
    const h = await withCosts({ crewPlaces });
    await h.start(checks(3));
    const programId = h.programs()[0]?.id ?? "";
    await h.endTurn();
    await vi.waitFor(() => expect(h.working(programId)).toHaveLength(2), WAIT);
    working.clear();
    h.spend(h.taskId, 51);
    await tick();
    h.supervisor.cardActions.act(costCardId(h.taskId), "stop-here");
    await vi.waitFor(() => expect(h.tasks.get(programId)?.status).toBe("dropped"), WAIT);
    expect(h.tasks.graph.children(programId).map(({ status }) => status)).toEqual(["dropped", "dropped", "dropped"]);
    expect(h.specs).toHaveLength(3);
    expect(h.tasks.get(h.taskId)?.backlogSince).toEqual(expect.any(Number));
    // Nothing of the ended program holds the task back.
    const record = h.tasks.get(h.taskId);
    expect(record && h.tasks.graph.flagsOf(record).blocked).toBe(false);
    await h.supervisor.disposeAll();
  });
});

describe("a program's crewmates among the others", () => {
  it("ends the program and its parts once the task that started it closes", async () => {
    const h = await started();
    await h.start(checks(2));
    const programId = h.programs()[0]?.id ?? "";
    await h.endTurn();
    await vi.waitFor(() => expect(h.working(programId)).toHaveLength(2), WAIT);
    await h.supervisor.settling.closing.closeTask(h.taskId, {
      status: "dropped",
      reason: "discarded",
      actor: "captain",
    });
    await vi.waitFor(() => expect(h.tasks.get(programId)?.status).toBe("dropped"), WAIT);
    expect(h.tasks.graph.children(programId).map(({ status }) => status)).toEqual(["dropped", "dropped"]);
    await h.supervisor.disposeAll();
  });

  // The starter waits for its parts, so with room for one it must give up its place to the first of them.
  it("runs all parts one by one with room for one crewmate, its starter waiting", async () => {
    const working = new Set<string>();
    let hear: () => void = () => {};
    let refusals = 0;
    const crewPlaces: HostCrewPlaces = {
      take: (id) => {
        if (working.size > 0 && !working.has(id)) {
          refusals++;
          return "It waits for a place.";
        }
        working.add(id);
        return undefined;
      },
      onFree: (given) => void (hear = given),
    };
    const h = await started({ crewPlaces });
    followPlaces({ crewPlaces }, () => void h.supervisor.watch.sweepGates(Date.now()));
    const leave = (id: string) => {
      working.delete(id);
      hear();
    };
    await h.start(checks(3));
    const programId = h.programs()[0]?.id ?? "";
    await vi.waitFor(() => expect(refusals).toBeGreaterThan(0), WAIT);
    expect(h.working(programId)).toEqual([]);
    await h.endTurn();
    leave(h.taskId);
    const session = (id: string) => h.specs.findIndex((spec) => spec.taskId === id);
    for (let done = 0; done < 3; done++) {
      const [part] = await vi.waitFor(() => {
        const now = h.working(programId);
        expect(now).toHaveLength(1);
        expect(h.sessions[session(now[0]?.id ?? "")]?.promptCalls.length).toBeGreaterThan(0);
        return now;
      }, WAIT);
      const id = part?.id ?? "";
      // The last one also declares itself finished, which its program reads as any other answer.
      await h.specs[session(id)]?.onReport?.("Checked the page; all is right.", "The page is right.", done === 2 ? { finished: true } : {});
      h.sessions[session(id)]?.emit({ type: "turn_end", taskId: id });
      h.sessions[session(id)]?.finishPrompt();
      await vi.waitFor(() => expect(h.tasks.get(id)?.status).toBe("done"), WAIT);
      leave(id);
    }
    await vi.waitFor(() => expect(h.tasks.get(programId)?.status).toBe("done"), WAIT);
    await h.supervisor.disposeAll();
  }, 60_000);

  it("stands still with its starter, a part it files meanwhile too", async () => {
    const held = new Set<string>();
    let core: Parameters<RestartHold["attach"]>[0] | undefined;
    const restartHold: RestartHold = {
      begin: () => {},
      holds: (lane) => held.has(lane),
      release: (lane) => void held.delete(lane),
      attach: (given) => void (core = given),
    };
    const h = await started({ restartHold });
    attachRestartHold(restartHold, {
      supervisor: h.supervisor,
      firstmate: { pokeInbox: () => {} } as never,
      inbox: h.inbox,
      tasks: h.tasks,
      now: () => Date.now(),
    });
    await h.start({
      ...checks(2),
      script: `await task("Check the first."); await task("Check the second."); return "checked";`,
    });
    const programId = h.programs()[0]?.id ?? "";
    await h.endTurn();
    const [first] = await vi.waitFor(() => {
      const now = h.working(programId);
      expect(now).toHaveLength(1);
      expect(h.sessions[1]?.promptCalls.length).toBe(1);
      return now;
    }, WAIT);
    const under = core?.under(h.taskId) ?? [];
    expect(under).toEqual([programId, first?.id]);
    expect(lanesUnder(h.tasks, programId)).toEqual([first?.id]);
    held.add(h.taskId).add(programId);
    await h.specs[1]?.onReport?.("Checked the page; all is right.");
    h.sessions[1]?.emit({ type: "turn_end", taskId: first?.id ?? "" });
    h.sessions[1]?.finishPrompt();
    await vi.waitFor(() => expect(h.tasks.graph.children(programId)).toHaveLength(2), WAIT);
    await h.supervisor.watch.sweepGates(Date.now());
    await tick();
    expect(h.working(programId)).toEqual([]);
    held.clear();
    core?.goOn(h.taskId);
    await vi.waitFor(() => expect(h.working(programId)).toHaveLength(1), WAIT);
    await h.supervisor.disposeAll();
  }, 60_000);
});
