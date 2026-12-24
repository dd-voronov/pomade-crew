import type { Core } from "@core/index";
import { FIRSTMATE_SESSION_ID } from "@shared/observe";
import type { EngineHolding } from "../../../src/engine/contract";

/** What of the crew may not be cut off now, read this moment. */
export function holdingNow({ services }: Pick<Core, "services">): EngineHolding {
  const { tasks, firstmate, supervisor, jobs } = services;
  const jobsOf = [...jobs.runningByOwner().keys()].filter((owner) => owner !== FIRSTMATE_SESSION_ID);
  return {
    turns: tasks
      .listActive()
      .filter(({ activity }) => activity === "starting" || activity === "running")
      .map(({ id }) => id),
    commands: [...new Set([...jobsOf, ...supervisor.facts.clientWorkTasks()])],
    merging: supervisor.settling.locks.merging(),
    firstmate: firstmate.isBusy(),
  };
}
