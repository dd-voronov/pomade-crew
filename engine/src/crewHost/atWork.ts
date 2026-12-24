import type { Core } from "@core/index";
import { FIRSTMATE_SESSION_ID } from "@shared/observe";
import type { EngineAtWork } from "../../../src/engine/contract";

/** News comes with every streamed word; who works is read this long after the first of it. */
const READ_AFTER_MS = 200;

function atWorkNow({ services }: Core): EngineAtWork {
  const { tasks, repos, firstmate, supervisor, jobs } = services;
  const crew = tasks
    .listActive()
    .filter(({ activity }) => activity === "starting" || activity === "running")
    .map(({ id, repoId }) => {
      const project = repoId ? repos.get(repoId)?.path : undefined;
      return { lane: id, ...(project ? { project } : {}) };
    });
  return {
    turns: [...(firstmate.isBusy() ? [{ lane: "firstmate" }] : []), ...crew],
    background:
      supervisor.facts.clientWorkDevices().length > 0 ||
      [...jobs.runningByOwner().keys()].some((owner) => owner !== FIRSTMATE_SESSION_ID),
  };
}

/** Tells the host who works, once now and after each change. Gives the end of it. */
export function tellAtWork(core: Core, tell: (now: EngineAtWork) => void): () => void {
  let told = "";
  let due: ReturnType<typeof setTimeout> | undefined;
  const read = (): void => {
    due = undefined;
    const now = atWorkNow(core);
    const words = JSON.stringify(now);
    if (words === told) return;
    told = words;
    tell(now);
  };
  const soon = (): void => {
    if (due) return;
    due = setTimeout(read, READ_AFTER_MS);
    due.unref();
  };
  const ends = [core.services.tasks.onChange(soon), core.events.subscribe(soon)];
  read();
  return () => {
    clearTimeout(due);
    for (const end of ends) end();
  };
}
