/**
 * Waits on tasks of another crew (`HostOutsideWaits`), through the first
 * mate's real tools and a real CrewSupervisor, with the host's record made up.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  setup,
} from "../../../tests/helpers/crewHarness";
import { createTaskTools } from "../pi/taskTools";
import { piToolsOf } from "../pi/toolSpec";
import { type FirstmateTaskToolsHost, firstmateTaskTools } from "./firstmateTaskTools";
import {
  followOutside,
  type HostOutsideWaits,
  type OutsideEnd,
  type OutsideWait,
} from "./outsideWaits";

// This file chains real git and is not about the utility-QoS clamp, so what
// the product spawns runs at this run's own priority (tests/helpers/unclampedQos.ts).
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeCrewTimersEachTest();
beforeEach(() => {
  vi.useRealTimers();
});

const WAIT = { timeout: 8_000, interval: 25 };
const QUIZ = { id: "apps:quiz-12", name: "QUIZ-12 of Apps" };

/** The host's record: one other crew, Apps, with the one task QUIZ-12. */
function record() {
  const waits = new Map<string, OutsideWait[]>();
  let hear: (end: OutsideEnd) => void = () => {};
  const of = (taskId: string) => waits.get(taskId) ?? [];
  const host: HostOutsideWaits = {
    find: (ref) =>
      ref === "QUIZ-12 of Apps"
        ? QUIZ
        : ref.endsWith(" of Apps")
          ? { refusal: `Apps has no task ${ref.split(" ")[0]}.` }
          : undefined,
    add: (taskId, task) => {
      if (taskId === "circle") return "That would be a circle.";
      waits.set(taskId, [...of(taskId), task]);
      return undefined;
    },
    remove: (taskId, id) => {
      const left = of(taskId).filter((wait) => wait.id !== id);
      const had = left.length < of(taskId).length;
      waits.set(taskId, left);
      return had;
    },
    of,
    onEnd: (given) => {
      hear = given;
    },
  };
  return {
    host,
    done: (taskId: string) => {
      host.remove(taskId, QUIZ.id);
      hear({ taskId, task: QUIZ });
    },
    gone: (taskId: string, why: string) => {
      waits.set(taskId, [{ ...QUIZ, gone: why }]);
      hear({ taskId, task: QUIZ, gone: why });
    },
  };
}

function world() {
  const { host, done, gone } = record();
  const crewmate = fakeCrewmate();
  const h = setup(crewmate, {
    realWorkspace: true,
    outsideWaits: host,
  });
  const wakes: { kind: string; ref?: string | undefined }[] = [];
  followOutside(
    { outsideWaits: host },
    {
      tasks: h.tasks,
      notify: ({ facts }, _origin, ref) => {
        wakes.push({ kind: facts.kind, ref });
        return null;
      },
      sweep: () => void h.supervisor.watch.sweepGates(Date.now()),
    },
  );
  const delegate = firstmateTaskTools({
    options: { supervisor: h.supervisor, tasks: h.tasks, repos: h.repos },
    turn: { replyFacts: {}, origin: "captain-turn" },
    authority: () => ({ asked: [], typed: [], origin: "captain-turn" }),
    asks: { attach: () => {}, startOrigin: () => undefined },
    noteDelivery: () => {},
  } as unknown as FirstmateTaskToolsHost);
  const tools = piToolsOf(createTaskTools(delegate)) as unknown as {
    name: string;
    execute(id: string, params: unknown): Promise<{ content: { text: string }[] }>;
  }[];
  const tool = async (name: string, params: Record<string, unknown>) =>
    (await tools.find((entry) => entry.name === name)?.execute("c", params))?.content[0]?.text ??
    "";
  const planned = async (title: string, blockedBy: string[], policy = "when-ready") => {
    const text = await tool("create_task", {
      title,
      goal: title,
      start_policy: policy,
      blocked_by: blockedBy,
    });
    const task = h.tasks.list().find((each) => each.title === title);
    return { text, id: task?.id ?? "" };
  };
  const statusOf = (id: string) => h.tasks.get(id)?.status;
  const sweep = () => h.supervisor.watch.sweepGates(Date.now());
  return { ...h, host, done, gone, wakes, tool, planned, statusOf, sweep };
}

describe("a wait on a task of another crew", { timeout: 60_000 }, () => {
  it("holds the start it was filed with until that task is done", async () => {
    const h = world();
    const { text, id } = await h.planned("Show the score", ["QUIZ-12 of Apps"]);
    expect(text).toContain("waits for QUIZ-12 of Apps");
    await h.sweep();
    expect(h.statusOf(id)).toBe("open");
    expect(h.tasks.get(id)?.shape?.placement_wait?.words).toBe("It waits for QUIZ-12 of Apps.");
    expect(await h.supervisor.starts.startQueuedNow(id)).toContain(
      "now: it waits for QUIZ-12 of Apps",
    );

    h.done(id);
    expect(h.wakes).toEqual([{ kind: "outside-wait", ref: id }]);
    await vi.waitFor(() => expect(h.statusOf(id)).toBe("active"), WAIT);
    await h.supervisor.disposeAll();
  });

  it("stands when that task will never be done, until the first mate takes it away", async () => {
    const h = world();
    const { id } = await h.planned("Show the score", ["QUIZ-12 of Apps"]);
    h.gone(id, "It was dropped.");
    expect(h.wakes).toEqual([{ kind: "outside-wait", ref: id }]);
    await h.sweep();
    expect(h.statusOf(id)).toBe("open");
    expect(h.tasks.get(id)?.shape?.placement_wait?.words).toContain("It was dropped.");

    const link = { from: "QUIZ-12 of Apps", to: id, type: "blocks", remove: true };
    expect(await h.tool("link_tasks", link)).toContain("Removed:");
    expect(await h.tool("link_tasks", link)).toContain("No such link");
    await vi.waitFor(() => expect(h.statusOf(id)).toBe("active"), WAIT);
    await h.supervisor.disposeAll();
  });

  it("is added by link_tasks and update_task to work that has not started", async () => {
    const h = world();
    const { id } = await h.planned("Show the score", [], "on-request");
    const link = { from: "QUIZ-12 of Apps", to: id, type: "blocks" };
    expect(await h.tool("link_tasks", link)).toContain("waits for QUIZ-12 of Apps");
    expect(await h.tool("link_tasks", link)).toContain("already recorded");
    expect(await h.tool("link_tasks", { ...link, type: "related" })).toContain("only blocks");
    expect(await h.tool("link_tasks", { from: id, to: "QUIZ-12 of Apps", type: "blocks" })).toContain(
      "another first mate's",
    );

    const other = await h.planned("Draw the score", [], "on-request");
    const update = { task: other.id, blocked_by: ["QUIZ-12 of Apps"] };
    expect(await h.tool("update_task", update)).toContain("waits for QUIZ-12 of Apps");
    expect(h.host.of(other.id)).toEqual([QUIZ]);
    await h.supervisor.disposeAll();
  });

  it("is refused for work that began, and for a task nobody has", async () => {
    const h = world();
    const { id } = await h.planned("Show the score", []);
    await vi.waitFor(() => expect(h.statusOf(id)).toBe("active"), WAIT);
    const wait = { from: "QUIZ-12 of Apps", to: id, type: "blocks" };
    expect(await h.tool("link_tasks", wait)).toContain("has started");
    expect(
      await h.tool("update_task", { task: id, blocked_by: ["QUIZ-12 of Apps"] }),
    ).toContain("has started");
    expect(h.host.of(id)).toEqual([]);

    const { text } = await h.planned("Draw the score", ["QUIZ-99 of Apps"]);
    expect(text).toContain("Apps has no task QUIZ-99.");
    expect(h.tasks.list().some(({ title }) => title === "Draw the score")).toBe(false);
    await h.supervisor.disposeAll();
  });
});
