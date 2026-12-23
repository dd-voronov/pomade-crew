/** The host's one limit of crewmates (`HostCrewPlaces`), at a real CrewSupervisor's starts. */

import { beforeEach, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
} from "../../../tests/helpers/crewHarness";
import { followPlaces, type HostCrewPlaces } from "./crewPlaces";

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

it("starts a crewmate only with a place, and the rest as one is free", async () => {
  const taken = new Set<string>();
  let free: () => void = () => {};
  const crewPlaces: HostCrewPlaces = {
    take: (taskId, byCaptain) => {
      if (!byCaptain && taken.size > 0 && !taken.has(taskId)) return "It waits for a place.";
      taken.add(taskId);
      return undefined;
    },
    onFree: (hear) => {
      free = hear;
    },
  };
  const h = setup(fakeCrewmate(), { realWorkspace: true, crewPlaces });
  followPlaces({ crewPlaces }, () => void h.supervisor.watch.sweepGates(Date.now()));
  const statusOf = (id: string) => h.tasks.get(id)?.status;
  const spawn = async (title: string) =>
    (await h.supervisor.intake.commission({ title, intent: intentOf(title) })).taskId;
  const first = await spawn("Show the score");
  await vi.waitFor(() => expect(statusOf(first)).toBe("active"), WAIT);
  const second = await spawn("Draw the score");
  await vi.waitFor(
    () => expect(h.tasks.get(second)?.shape?.placement_wait?.words).toBe("It waits for a place."),
    WAIT,
  );
  expect(statusOf(second)).toBe("open");

  taken.clear();
  free();
  await vi.waitFor(() => expect(statusOf(second)).toBe("active"), WAIT);
  await h.supervisor.disposeAll();
}, 60_000);
