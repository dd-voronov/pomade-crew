import { AsyncResource } from "node:async_hooks";
import type { TaskRecord } from "../storage/taskRecords";
import type { CrewCore } from "./crewCore";
import { waitFor } from "./folderProjectWork";

/** The host's one limit of crewmates over all the person's crews (`HostCapabilities.crewPlaces`). */
export type HostCrewPlaces = {
  /** Gives the task a place, or says why it waits. The captain's own start always gets one. */
  take(taskId: string, byCaptain: boolean): string | undefined;
  /** Hears that a place is free which a start here was refused. */
  onFree(hear: () => void): void;
};

/** Has the ready sweep look again once a place is free. */
export function followPlaces(
  { crewPlaces }: { crewPlaces?: HostCrewPlaces },
  sweep: () => void,
): void {
  // The host calls from outside this core: the call runs as this core's own (`OwnCore`).
  crewPlaces?.onFree(AsyncResource.bind(sweep));
}

/** Whether a start waits for a place. */
export function heldForPlace(
  core: CrewCore,
  before: TaskRecord,
  byCaptain: boolean,
  ignoreAsk: boolean,
): boolean {
  const words = core.options.crewPlaces?.take(before.id, byCaptain);
  return words !== undefined && waitFor(core, before, ignoreAsk, words);
}
