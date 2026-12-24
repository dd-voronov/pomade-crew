// A group's first mate in a running Crew, as its tests have one: the kit's fake Pomade, the first message and the
// session it opens, and the Agents app that knows its transcript.

import { HostError } from "pomade-kit/sdk";
import { expect } from "vitest";

import type { RunSummary } from "./summaryRun.ts";
import { type Crew, crewOf, taskWorld, type TaskWorld } from "../tasks.fixture.ts";

export const GROUP = "g-quiz";
/** How long news waits for more of it. */
export const GATHER_MS = 200;
/** How long one that was cut off works before it counts as going on. */
export const WORK_LASTS_MS = 200;
export const AT = Date.UTC(2026, 11, 22, 9);

type Said = { text: string; at: string | null } | null;

/** `sessions` is what the Agents app says of a session, by its id. */
export async function mateWorld({ summarize, sessions = {} }: { summarize?: RunSummary; sessions?: Record<string, { provider: string; transcript: string }> } = {}) {
  let said: Said = null;
  let clock = AT;
  const world: TaskWorld = await taskWorld({
    groups: [
      { id: GROUP, name: "Study" },
      { id: "g-shop", name: "Shop" },
    ],
    projects: [
      { id: "quizlab", name: "QuizLab", root: "quizlab", group: GROUP },
      { id: "bakery", name: "Bakery", root: "bakery", group: "g-shop" },
    ],
    sessions: [{ agentId: "claude", sessionId: "m-1" }],
    apps: { "pomade-agents": {
        "sessions.lastMessage": () => ({ message: said }),
        "sessions.get": (params) => {
          const summary = sessions[(params as { id: string }).id];
          if (!summary) throw new HostError("not-found", "Its transcript is gone.");
          return { session: { summary } };
        },
      } },
  });
  const { fake } = world;
  for (const id of [GROUP, "g-shop"]) fake.writeFile(`Apps/pomade-crew/groups/${id}/GROUP.md`, "");
  let crew: Crew;
  /** A run of Crew's backend in this run of Pomade. */
  const open = async (run: string): Promise<Crew> => {
    crew = crewOf(world, () => clock, { gatherMs: GATHER_MS, workLastsMs: WORK_LASTS_MS, ...(summarize ? { summarize } : {}) });
    const { mates } = crew;
    mates.pomadeRuns(run);
    await crew.groups.follow();
    mates.follow(await world.host.agentTabs.list());
    return crew;
  };
  await world.host.events.subscribe("agentTab.changed", (change) => crew.mates.tabChanged(change));
  await world.host.events.subscribe("agentTab.promptDropped", ({ tabId }) => crew.mates.promptDropped(tabId));
  await world.host.events.subscribe("agentTab.exited", (exit) => crew.mates.tabExited(exit));
  await open("run-1");
  const mateTab = () => fake.agentTabs.filter(({ groupId }) => groupId === GROUP).at(-1)?.tabId ?? "";
  return {
    ...world,
    get crew() {
      return crew;
    },
    open,
    later: (ms: number) => (clock += ms),
    mateTab,
    say: (text: string, at: number) => (said = { text, at: new Date(at).toISOString() }),
    prompts: () => fake.openedAgentTabs.flatMap((opened) => ("prompt" in opened ? [opened.prompt] : [])),
    sent: () => fake.sentAgentTexts.map(({ text }) => text),
    /** The first message, and the session it opens at work in its first turn. */
    async begin(text = "Add a timer to the quiz.") {
      await crew.mates.send(GROUP, text);
      await expect.poll(mateTab).not.toBe("");
      await expect.poll(() => crew.mates.agentOf(GROUP)?.tabId).toBe(mateTab());
      fake.updateAgentTab(mateTab(), { sessionId: "m-1", state: "working" }, "first");
      await expect.poll(() => crew.mates.agentOf(GROUP)?.sessionId).toBe("m-1");
    },
    idle: () => fake.updateAgentTab(mateTab(), { state: "idle" }),
  };
}
export const quiet = (ms = 150): Promise<void> => new Promise((done) => setTimeout(done, ms));
