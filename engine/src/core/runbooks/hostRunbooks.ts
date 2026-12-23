import type { Runbooks } from "./runbooks";

/**
 * A host that keeps the runbooks' switches and the person's own runbooks
 * itself, once for all the cores it runs. The switches in this core's
 * settings are not read then, and the person's own serve whatever
 * `disablePersonalResources` says of the other resources of their home.
 */
export type HostRunbooks = {
  /** The folder of the person's own runbooks, each in a folder of its own; made with the first. */
  folder: string;
  /** Each switch that was ever turned, by the runbook's id. */
  states: () => Record<string, boolean>;
  /** Keeps them. Throws why it does not, a sentence; then nothing changed. */
  save: (states: Record<string, boolean>) => void;
  /** Hears that they are others, by another hand than this core's. */
  onChange: (hear: () => void) => void;
};

/** What the core's runbooks read in place of its settings. */
export function hostSwitches({ states, save }: HostRunbooks) {
  return { getRunbookStates: states, setRunbookStates: save };
}

/** Takes up what another core turned, or copied into the folder. */
export function followHost(runbooks: Runbooks, { onChange }: HostRunbooks): void {
  runbooks.serveOwn();
  onChange(() => runbooks.changedElsewhere());
}
