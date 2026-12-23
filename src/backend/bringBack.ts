// Opens a crewmate's ended session again, in the background, as its start had it: in its worktree, in Full autonomy, on
// the model and effort of its record, in a tab with the task's name.

import { type HostClient, HostError } from "pomade-kit/sdk";

import type { TaskRecord } from "../tasks/record.ts";
import { tabOfAgent } from "./cardAgents.ts";
import { CREWMATE_MODE } from "./startCrewmate.ts";
import { crewmateTitle, nameTab } from "./tabNames.ts";

export type BringBackHost = { agentTabs: Pick<HostClient["agentTabs"], "list" | "resume" | "setTitle"> };

/** `gone`: it will not come back by trying again. The reason is a sentence. */
export type BroughtBack = { ok: true; tabId: string } | { ok: false; gone: boolean; reason: string };

export type BringBack = (task: TaskRecord) => Promise<BroughtBack>;

const NO_POMADE = "Crew is not connected to Pomade.";

/** Does nothing for a crewmate whose session runs in a tab. Asked twice at once, it opens one. */
export function bringBack({ host, opening = () => {}, say }: { host: () => BringBackHost | undefined; /** The session is about to be opened again. */ opening?: (task: TaskRecord) => void; say: (words: string) => void }): BringBack {
  const gone = (task: TaskRecord, reason: string): BroughtBack => {
    say(`${task.key}: ${reason}`);
    return { ok: false, gone: true, reason };
  };
  const open: BringBack = async (task) => {
    const pomade = host();
    if (!pomade) return { ok: false, gone: false, reason: NO_POMADE };
    const { crewmate, projectId, worktreeDir, model, effort } = task;
    try {
      const tab = crewmate && tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, await pomade.agentTabs.list());
      if (tab && tab.state !== "exited") return { ok: true, tabId: tab.tabId };
      if (crewmate?.sessionId === undefined) return gone(task, "Crew does not know the crewmate's session, so it did not bring it back.");
      const { agentId, sessionId } = crewmate;
      opening(task);
      const { tabId } = await pomade.agentTabs.resume({
        agentId,
        sessionId,
        projectId,
        ...(worktreeDir !== undefined ? { cwd: worktreeDir } : {}),
        mode: CREWMATE_MODE,
        ...(model !== undefined ? { model } : {}),
        ...(effort !== undefined ? { effort } : {}),
        background: true,
        crewmate: true,
      });
      await nameTab(pomade, tabId, crewmateTitle(task), say);
      return { ok: true, tabId };
    } catch (error) {
      const code = error instanceof HostError ? error.code : undefined;
      if (code === "not-found") return gone(task, "Pomade could not resume the crewmate's session: the session, its agent or its folder is gone.");
      if (code === "invalid-params") return gone(task, "Full autonomy is off in the profile of the crewmate's agent, so Crew did not bring its session back.");
      if (code === "capability-denied") return gone(task, "The project does not offer the crewmate's agent any more, so Pomade did not bring its session back.");
      return { ok: false, gone: false, reason: "Pomade did not open the crewmate's session again." };
    }
  };
  const under = new Map<string, Promise<BroughtBack>>();
  return (task) => {
    const asked = under.get(task.id) ?? open(task).finally(() => under.delete(task.id));
    under.set(task.id, asked);
    return asked;
  };
}
