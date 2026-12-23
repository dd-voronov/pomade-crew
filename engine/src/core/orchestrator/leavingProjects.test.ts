/**
 * A project the host took from this crew (`HostProjects.closed`): what is at
 * work there goes on, a review of it included, and nothing new is filed or started.
 */

import { beforeEach, expect, it, vi } from "vitest";
import { fakeCrewmate, fakeCrewTimersEachTest, setup } from "../../../tests/helpers/crewHarness";
import type { HostProjects } from "../workspace/hostProjects";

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
const MOVED = "The captain moved it to the group Shops.";

it("lets no new work into a project that left, and the work there go on", async () => {
  const crewmate = fakeCrewmate();
  const h = setup(crewmate, { realWorkspace: true });
  let closed: string | undefined;
  vi.spyOn(h.repos, "hostProjects", "get").mockReturnValue({
    closed: () => closed,
  } as unknown as HostProjects);
  const { repo } = await h.repos.setup({ kind: "init", name: "quizlab" });
  const spawn = async (title: string, more: { parent?: string } = {}) => {
    const task = await h.supervisor.intake.commission({
      title,
      intent: { goal: title, userWords: title, constraints: [] },
      repoId: repo.id,
      ...more,
    });
    await task.started;
    return task.taskId;
  };
  const first = await spawn("Draw the quiz page");
  await vi.waitFor(() => expect(crewmate.promptCalls).toHaveLength(1), WAIT);
  const planned = h.supervisor.intake.plan({
    title: "Sort the questions",
    intent: { goal: "Sort the questions", userWords: "Sort them", constraints: [] },
    repoId: repo.id,
  });

  closed = MOVED;
  await expect(spawn("Add a score")).rejects.toThrow(`quizlab takes no new work. ${MOVED}`);
  await h.supervisor.starts.dispatchQueuedTask(planned.id);
  expect(h.tasks.get(planned.id)?.status).toBe("open");
  expect(h.tasks.get(planned.id)?.shape?.placement_wait?.words).toContain(MOVED);
  expect(crewmate.promptCalls).toHaveLength(1);
  expect(h.tasks.get(first)?.status).toBe("active");

  const part = await spawn("Check the quiz page", { parent: first });
  await vi.waitFor(() => expect(h.tasks.get(part)?.status).toBe("active"), WAIT);

  closed = undefined;
  await h.supervisor.starts.dispatchQueuedTask(planned.id);
  await vi.waitFor(() => expect(h.tasks.get(planned.id)?.status).toBe("active"), WAIT);
  await h.supervisor.disposeAll();
}, 60_000);
