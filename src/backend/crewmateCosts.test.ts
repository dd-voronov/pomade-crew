// What a crewmate in a terminal may spend: one question a turn, a stop past the limit, and the Owner's three answers.

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { cardPaths } from "pomade-kit/cards";
import type { JsonValue } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import type { AnswerAnswer, EmitAnswer } from "../cards/api.ts";
import { COST_BUTTONS, dollars, raisedLimit } from "../tasks/costCard.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { ownerOfProject } from "./caller.ts";
import { NO_LINKS } from "./cards.fixture.ts";
import { cardService } from "./cardService.ts";
import { crewOf, putTask, taskWorld } from "./tasks.fixture.ts";

const LABELS = ["Allow $50 more", "No limit for this task", "Stop here"];

/** QUIZ-1 with its crewmate on a turn, in the session `c-1`. */
async function world() {
  /** What the Agents app says each session cost, and which it was asked about. */
  const costs: Record<string, number | null> = { "c-1": 0 };
  const asked: string[] = [];
  const made = await taskWorld({
    sessions: [{ agentId: "claude", sessionId: "c-1" }],
    apps: {
      "pomade-agents": {
        "sessions.get": (params: JsonValue) => {
          const { id } = params as { id: string };
          asked.push(id);
          return { session: { summary: { costUsd: costs[id] ?? null } } };
        },
      },
    },
  });
  const { fake, host, workspace } = made;
  let at = NOW;
  const now = (): number => (at += 1);
  const start = () => crewOf(made, now);
  let crew = start();
  crew.steering.pomadeRuns("run-1");
  await host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", cwd: "quizlab", background: true });
  const first = fake.agentTabs.at(-1)?.tabId ?? "";
  fake.updateAgentTab(first, { sessionId: "c-1", state: "working" });
  const task = taskRecord({ id: "0a1b2c3d", worktreeDir: "quizlab", startedBy: { tabId: "tab-1", sessionId: "s-1" }, crewmate: { agentId: "claude", tabId: first, sessionId: "c-1" } });
  const folder = putTask(made, task);
  crew.states.started(folder, NOW);
  await host.events.subscribe("agentTab.changed", (change) => {
    crew.crewmates.tabChanged(change);
    if (change.changes.includes("opened")) crew.steering.tabOpened(change.tab);
    crew.turns.tabChanged(change);
    crew.steers.tabChanged(change.tab);
  });
  const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 40));
  const tab = () => fake.agentTabs.filter(({ sessionId }) => sessionId === "c-1").at(-1);
  const told: string[] = [];
  const call = async <Answer>(method: string, params: object): Promise<Answer> => {
    const delivery = { deliverAnswer: (_place: unknown, text: string) => void told.push(text), of: () => null } as never;
    const service = cardService({ store: crew.cards, workspace, agentTabs: () => host.agentTabs, delivery, tasks: crew.cardTasks, links: NO_LINKS, changed: () => {}, say: () => {}, now });
    const answer = (await service[method]?.(params as JsonValue, { from: APP_ID })) as Answer;
    await settled();
    return answer;
  };
  const open = () =>
    crew.cards.index.list({ state: "open" }).cards.flatMap(({ cardId }) => {
      const read = crew.cards.files.read({ owner: ownerOfProject("quizlab"), cardId });
      return read.status === "ok" ? [read.saved] : [];
    });
  return {
    ...made,
    costs,
    asked,
    told,
    folder,
    open,
    tab,
    crew: () => crew,
    restart: () => void (crew = start()),
    held: () => crew.steering.heldOf(folder)?.state,
    /** The crewmate works a turn, after which its session has cost so much. */
    async turn(cost: number | null) {
      const { tabId = "" } = tab() ?? {};
      if (tab()?.state !== "working") fake.updateAgentTab(tabId, { state: "working" });
      await settled();
      costs["c-1"] = cost;
      fake.updateAgentTab(tabId, { state: "idle" });
      await settled();
    },
    press: (button: string, cardId = open()[0]?.card.id ?? "", revision = open()[0]?.revision ?? 1) => call<AnswerAnswer>("cards.answer", { cardId, revision, button }),
    emit: (params: object) => call<EmitAnswer>("cards.emit", { caller: { tabId: tab()?.tabId ?? "", projectId: "quizlab" }, params }),
  };
}

describe("what a crewmate in a terminal may spend", () => {
  it("asks for the cost once when a turn ends, and never between turns", async () => {
    const crew = await world();
    await crew.turn(12);
    expect(crew.asked).toEqual(["c-1"]);
    await crew.crew().turns.look();
    await crew.crew().states.look();
    expect(crew.asked).toEqual(["c-1"]);
    await crew.turn(49.99);
    expect(crew.asked).toEqual(["c-1", "c-1"]);
    expect(crew.open()).toEqual([]);
    expect(crew.held()).toBeUndefined();
  });

  it("stops it past $50, and a card asks with the three choices", async () => {
    const crew = await world();
    await crew.turn(51.4);
    await expect.poll(crew.held).toBe("stopped");
    expect(crew.tab()).toBeUndefined();
    const [card, ...more] = crew.open();
    expect(more).toEqual([]);
    expect(card?.card.title).toContain("passed its $50 limit");
    expect(card?.card.body).toContain("about $51.40");
    expect(card?.card.actions.map(({ label }) => label)).toEqual(LABELS);
    // It was Crew, and not the Owner.
    expect(crew.files.history(crew.folder).filter(({ kind }) => kind === "stopped")).toEqual([{ at: expect.any(Number) as number, kind: "stopped" }]);
  });

  it("goes on for $50 more, and asks again past that", async () => {
    const crew = await world();
    await crew.turn(51.4);
    await expect.poll(crew.held).toBe("stopped");
    expect((await crew.press(COST_BUTTONS.more)).status).toBe("answered");
    await expect.poll(crew.held).toBeUndefined();
    await expect.poll(() => crew.tab()?.sessionId).toBe("c-1");
    // The choice is Crew's to carry out, and no text for the crewmate.
    expect(crew.told).toEqual([]);
    await crew.turn(99);
    expect(crew.open()).toEqual([]);
    crew.restart();
    await crew.turn(100);
    expect(crew.open()[0]?.card.title).toContain("passed its $100 limit");
    await expect.poll(crew.held).toBe("stopped");
  });

  it("goes on without a limit, or stays stopped with its work kept", async () => {
    const free = await world();
    await free.turn(60);
    await expect.poll(free.held).toBe("stopped");
    await free.press(COST_BUTTONS.none);
    await expect.poll(free.held).toBeUndefined();
    await free.turn(900);
    expect(free.open()).toEqual([]);

    const still = await world();
    await still.turn(60);
    await expect.poll(still.held).toBe("stopped");
    await still.press(COST_BUTTONS.stop);
    expect(still.held()).toBe("stopped");
    expect(still.open()).toEqual([]);
    const read = still.files.read(still.folder);
    expect(read.status === "ok" && read.task.status).toBe("active");
  });

  it("counts every session the task's crewmate had", async () => {
    const crew = await world();
    await crew.turn(30);
    const read = crew.files.read(crew.folder);
    if (read.status !== "ok" || !read.task.crewmate) throw new Error("no crewmate");
    const { tabId } = read.task.crewmate;
    crew.costs["c-2"] = 25;
    putTask(crew, { ...read.task, crewmate: { ...read.task.crewmate, sessionId: "c-2" } });
    crew.fake.updateAgentTab(tabId, { sessionId: "c-2", state: "working" });
    crew.fake.updateAgentTab(tabId, { state: "idle" });
    await expect.poll(() => crew.open()[0]?.card.body ?? "").toContain("about $55");
  });

  it("stops nothing when the cost is not known", async () => {
    const crew = await world();
    await crew.turn(null);
    expect(crew.open()).toEqual([]);
    expect(crew.held()).toBeUndefined();
  });

  it("takes no such button from an agent's card, and no press on a card that is not as Crew put it up", async () => {
    const crew = await world();
    const made = await crew.emit({ title: "Go on?", body: "<p>More?</p>", actions: [{ id: COST_BUTTONS.none, label: "Yes" }, { id: "no", label: "No" }] });
    expect(made).toMatchObject({ status: "refused", refusal: expect.stringContaining("Crew's own") as string });
    await crew.turn(60);
    const [card] = crew.open();
    if (!card) throw new Error("no card");
    const file = join(crew.workspace, "Apps/pomade-crew/cards", cardPaths({ owner: card.owner, cardId: card.card.id }).card);
    writeFileSync(file, JSON.stringify({ ...card, card: { ...card.card, title: "Rename a file?" } }));
    expect(await crew.press(COST_BUTTONS.none)).toMatchObject({ status: "refused", reason: expect.stringContaining("not as Crew put it up") as string });
    await expect.poll(crew.held).toBe("stopped");
  });

  it("keeps the amounts round", () => {
    expect(raisedLimit(50, 50, 51)).toBe(100);
    expect(raisedLimit(50, 50, 163)).toBe(200);
    expect([dollars(50), dollars(51.4)]).toEqual(["$50", "$51.40"]);
  });
});
