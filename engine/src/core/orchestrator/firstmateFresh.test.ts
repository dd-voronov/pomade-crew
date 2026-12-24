import { expect, it, vi } from "vitest";
import {
  crewCard,
  decodeContext,
  fakeClockEachTest,
  setup,
  tick,
  toolsOf,
} from "../../../tests/helpers/firstmateHarness";
import { CardStore } from "../storage/cardStore";
import { DecisionStore } from "../storage/decisionStore";
import type { AskThread } from "./askEnding";
import { endedBefore } from "./openWork";

fakeClockEachTest();

/** In every word that belongs to what was over before the conversation ended. */
const OVER = /kingfisher/i;

/**
 * A first mate whose conversation left behind all a turn's context reaches
 * back to: cards read, answered and written under, tasks clicked and closed,
 * outcomes. One task and one card are still open, each with a past of its own.
 */
async function ended() {
  const at = setup({
    outcomes: true,
    seedTasks: [
      { id: "over", title: "Name the Kingfisher round", status: "idle" },
      { id: "clicked", title: "Paint the Kingfisher", status: "queued", startPolicy: "on-request" },
      { id: "open", title: "Steady the meter", status: "running" },
    ],
    seedCards: [
      crewCard("card-over-1", "over", "The Kingfisher round is named", "<p>Kingfisher.</p>"),
      crewCard("card-over-2", "over", "Kingfisher in blue", "<p>Kingfisher, in blue.</p>"),
      crewCard("card-open-1", "open", "The meter jumps", "<p>By two points.</p>"),
    ],
  });
  const { agent, session, supervisor, tasks, db } = at;
  await agent.converse("The word is Kingfisher.");
  session.emitTurnEnd("Kingfisher it is.");
  session.resolveNextPrompt();
  await tick();
  const own = (title: string) =>
    supervisor.addFirstmateCard({
      title,
      body: "<p>Kingfisher as the quiz round's name.</p>",
      actions: [{ id: "yes", label: "Take Kingfisher", default: true }],
    });
  supervisor.cardActions.act(own("Is it Kingfisher?"), "yes");
  await tick();
  session.emitTurnEnd("Kingfisher is taken.");
  session.resolveNextPrompt();
  await tick();
  new CardStore(db).appendMessage({ cardId: "card-over-2", who: "captain", text: "Kingfisher!" });
  supervisor.pressNote("card-over-1");
  supervisor.pressNote("card-open-1");
  supervisor.closeCard("card-over-2", { kind: "crewmate", taskId: "over" }, "Over");
  const desk = { panel: "Task desk" };
  supervisor.hostOps.runTaskOp(
    "clicked",
    "drop-task",
    { parts: [], waiting: [], underway: [] },
    desk,
  );
  tasks.close("over", { status: "done", reason: "merged", actor: "host" });
  const outcomes = new DecisionStore(db);
  const sorted = { wake: "report", verdict: "routine" } as const;
  outcomes.recordSort({ ...sorted, taskId: "over", summary: "Named it Kingfisher." });
  outcomes.recordSort({ ...sorted, taskId: "open", summary: "Measured the meter." });
  await tick();
  // What its crew's news still had it do.
  while (agent.conversationBusy()) {
    session.emitTurnEnd("Noted.");
    session.resolveNextPrompt();
    await tick();
  }
  return at;
}

it("tells a conversation begun anew nothing that was over before, in the whole of its first request", async () => {
  const at = await ended();
  const { agent, session, specs, settings } = at;
  // The one that goes on is told: what the test looks for is there to be found.
  const before = agent.buildContextBlock();
  expect(before).toMatch(OVER);
  const told = decodeContext(before) as Record<string, unknown>;
  for (const part of ["captain_resolutions", "thread_activity", "recent_fleet_outcomes"])
    expect(JSON.stringify(told[part]), part).toMatch(OVER);

  vi.setSystemTime(Date.now() + 1_000);
  expect(await agent.startFresh()).toBe(true);
  expect(settings.getFirstmateFreshSince()).toBeGreaterThan(0);
  const [prompts, opened] = [session.prompts.length, specs.length];
  await agent.converse("Good morning.");
  await tick();
  expect(specs.length).toBe(opened + 1);
  const first = session.prompts.slice(prompts).join("\n");
  expect(first).toContain("Good morning.");
  expect(first).not.toMatch(OVER);
  // What is still open is told with what happened on it.
  const context = decodeContext(first) as Record<string, unknown>;
  expect(JSON.stringify(context.crew)).toContain("Steady the meter");
  expect(JSON.stringify(context.captain_resolutions)).toContain("The meter jumps");
  expect(JSON.stringify(context.recent_fleet_outcomes)).toContain("Measured the meter.");

  // Its lists don't reach back either, but for finished work it asks for by its status.
  const run = async (name: string, params: object): Promise<string> =>
    JSON.stringify(await toolsOf(specs.slice(-1)).get(name)?.execute("t", params as never));
  for (const [name, params] of [
    ["tasks", {}],
    ["tasks", { text: "kingfisher" }],
    ["supervision_log", {}],
    ["open_work", {}],
    ["open_work", { index: true }],
    ["crew_status", {}],
  ] as const)
    expect(await run(name, params), `${name} ${JSON.stringify(params)}`).not.toMatch(OVER);
  expect(await run("tasks", { text: "kingfisher" })).toContain(
    "closed before this conversation began",
  );
  expect(await run("tasks", { status: "closed" })).toContain("Name the Kingfisher round");
});

it("leaves out a message of the conversation before that has its answer, and no other", () => {
  const thread = (at: number) => ({ ask: { at } }) as AskThread;
  const FRESH = 1_000;
  for (const state of [{ kind: "accepted", cardId: "c" }, { kind: "answered", cardId: null }] as const) {
    expect(endedBefore(FRESH, thread(999), state)).toBe(true);
    expect(endedBefore(FRESH, thread(1_000), state)).toBe(false);
    expect(endedBefore(undefined, thread(999), state)).toBe(false);
  }
  for (const state of [{ kind: "missing" }, { kind: "working" }, { kind: "unanswered" }] as const)
    expect(endedBefore(FRESH, thread(999), state)).toBe(false);
});
