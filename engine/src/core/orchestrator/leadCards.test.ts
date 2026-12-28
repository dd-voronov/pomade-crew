/**
 * The cards of a team lead's crew (`leadCards.ts`): they wait for the lead
 * and not for the captain, the lead answers one or passes it on, and none is
 * lost behind a lead that can't answer. What the captain or the first mate
 * says to a crewmate reaches its lead too.
 */
import { expect, it, vi } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  reboot,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { onStage } from "@shared/cards";
import { CardStore } from "../storage/cardStore";
import { InboxStore } from "../storage/inboxStore";
import { TaskService } from "../tasks/taskService";
import { cardMutationText } from "./cardMutationText";
import type { CrewSupervisor } from "./crewSupervisor";
import { LEAD_ANSWER_MS } from "./leadCards";

fakeCrewTimersEachTest();

const ACTIONS = [
  { id: "up", label: "Round up", default: true },
  { id: "keep", label: "Keep all three decimals" },
];

/** A team lead, idle, with one crewmate in its first turn. */
async function led(extras: Parameters<typeof setup>[1] = {}) {
  const sessions = [fakeCrewmate(), fakeCrewmate(), fakeCrewmate(), fakeCrewmate()];
  const [own, mate] = sessions as [FakeCrewmate, FakeCrewmate];
  const h = setup(own, { crewmates: sessions.slice(1), ...extras });
  const { taskId: leadId } = await h.supervisor.intake.commission({
    title: "Move the fees",
    intent: intentOf("move the fees"),
    shape: { role: "lead" },
  });
  await tick();
  const tools = h.specs[0]?.lead;
  if (!tools) throw new Error("the lead has none of its tools");
  const start = async (title: string) => {
    await tools.start({ title, intent: `${title}.`, documents: [] });
    await tick();
    const task = h.tasks.list().find((row) => row.title === title);
    if (!task) throw new Error("no crewmate");
    return task;
  };
  const task = await start("Read the fees");
  const id = task.id;
  const end = async (session: FakeCrewmate, taskId: string, text: string) => {
    session.emit({ type: "assistant_delta", taskId, text });
    session.emit({ type: "turn_end", taskId });
    session.finishPrompt();
    await tick();
  };
  await end(own, leadId, "One is at work.");
  const spec = () => h.specs.findLast((each) => each.taskId === id);
  /** The crewmate shows a card, and ends its turn. */
  const ask = async (more: Record<string, unknown> = {}) => {
    await spec()?.onCard?.({
      title: "Round the fees?",
      body: "<p>Two of them have three decimals.</p>",
      actions: ACTIONS,
      continues: true,
      ...more,
    } as never);
    await end(mate, id, "I need to know about the decimals.");
    const card = [...h.supervisor.cards.values()].find((each) => each.taskId === id);
    if (!card) throw new Error("no card");
    return card;
  };
  const heardBy = (session: FakeCrewmate): string =>
    [...session.promptCalls.slice(1), ...session.steer.mock.calls.map((call) => String(call[0]))].join("\n");
  const stack = (supervisor: CrewSupervisor = h.supervisor) => supervisor.cards.snapshot().filter(onStage).map((card) => card.id);
  return { ...h, own, mate, sessions, leadId, tools, task, id, start, end, spec, ask, heardBy, stack };
}

/** The app again over the same record, its lead's session new. */
function again(h: Awaited<ReturnType<typeof led>>) {
  const tasks = new TaskService({ db: h.db, strict: true });
  const inbox = new InboxStore(h.db);
  const specs: typeof h.specs = [];
  const mates: FakeCrewmate[] = [];
  const next = reboot(
    { paths: h.paths, db: h.db, workspace: h.workspace as never, repos: h.repos, tasks, inbox, cardStore: new CardStore(h.db) },
    async () => {
      const mate = fakeCrewmate();
      mates.push(mate);
      return mate;
    },
    { specs },
  );
  next.setFirstmateHooks({ notifyOp: () => 1, retryConverse: () => undefined });
  return { next, tasks, inbox, specs, mates };
}

it("a crewmate's question waits for its lead, whose answer goes to the crewmate", async () => {
  const h = await led();
  const ops = h.ops.length;
  const card = await h.ask();
  expect(h.stack()).toEqual([]);
  expect(h.supervisor.cards.place(card.id)).toEqual({ place: "waiting", wait: { for: "lead" } });
  expect(h.heardBy(h.own)).toContain(`asks you on card ${card.id}: Round the fees?`);
  expect(h.heardBy(h.own)).toContain("- keep: Keep all three decimals");
  expect(h.ops.slice(ops).join("\n")).not.toContain("Round the fees?");
  expect(JSON.parse(await h.tools.crew())).toMatchObject([{ asksYou: "Round the fees?", card: card.id }]);
  // The two never wait for each other: this is the lead's move.
  expect(h.supervisor.waits.witnesses(h.leadId, Date.now()).waitsOnUnderway).toBe(false);
  expect(await h.tools.close({ task: h.id, reason: "done" })).toContain("has a card that waits for you; answer_card");

  expect(await h.tools.answerCard({ card: card.id })).toContain("Name a choice, or write words");
  expect(await h.tools.answerCard({ card: card.id, choice: "down" })).toContain("Its choices: keep, up.");
  expect(await h.tools.answerCard({ card: card.id, choice: "keep", words: "The bank wants them." })).toContain("Answered.");
  await tick();
  expect(h.heardBy(h.mate)).toContain('it chose "Keep all three decimals" (keep)');
  expect(h.heardBy(h.mate)).toContain("The bank wants them.");
  expect(h.heardBy(h.mate)).toContain("not the captain's");
  // Its own words come back to it from nobody, and its choice closes no task.
  expect(h.heardBy(h.own)).not.toContain("The first mate wrote");
  expect(h.supervisor.cards.get(card.id)).toBeUndefined();
  expect(h.tasks.get(h.id)?.status).toBe("active");
  expect(h.stack()).toEqual([]);
  expect(await h.tools.answerCard({ card: card.id, choice: "up" })).toContain("is no open card of your crew");
});

it("an answer in words alone closes the card too, and another lead's card is out of reach", async () => {
  const h = await led();
  const card = await h.ask({ continues: false });
  const { taskId: otherId } = await h.supervisor.intake.commission({ title: "Move the taxes", intent: intentOf("move them"), shape: { role: "lead" } });
  await tick();
  const other = h.specs.find((each) => each.taskId === otherId)?.lead;
  expect(await other?.answerCard({ card: card.id, choice: "up" })).toContain("is no open card of your crew");
  expect(await other?.raiseCard({ card: card.id, note: "Mine" })).toContain("is no open card of your crew");
  expect(await h.tools.answerCard({ card: card.id, words: "Ask the bank first." })).toContain("Answered.");
  await tick();
  expect(h.heardBy(h.mate)).toContain("Ask the bank first.");
  expect(h.supervisor.cards.get(card.id)).toBeUndefined();
  expect(h.tasks.get(h.id)?.status).toBe("active");
});

it("who writes on a card that waits for a lead is told so, and of the captain once the lead passed it on", async () => {
  const h = await led();
  const card = await h.ask();
  const reader = { actor: "crewmate", taskId: (await h.start("Read the taxes")).id } as const;
  const write = () => h.supervisor.cards.replyAs(reader, { cardId: card.id, text: "The taxes have two." });
  const revise = (body: string) =>
    h.supervisor.cards.contribute(
      reader,
      { id: card.id, title: card.title, body, actions: ACTIONS },
      { expectedRevision: h.supervisor.cards.cardRead(card.id)?.revision, reason: "The taxes" } as never,
    );
  expect(cardMutationText(write())).toContain("The card is its team lead's to answer, not the captain's.");
  const revised = cardMutationText(revise("<p>Three of them have three decimals.</p>"));
  expect(revised).toContain("which sees the new version when your turn ends");
  expect(revised).not.toContain("The captain");
  await h.tools.raiseCard({ card: card.id, note: "It changes what clients pay." });
  expect(cardMutationText(write())).not.toContain("team lead's to answer");
  await h.supervisor.disposeAll();
});

it("a card passed on is the captain's, whose answer goes to the crewmate and in copy to the lead", async () => {
  const h = await led();
  const card = await h.ask();
  expect(await h.tools.raiseCard({ card: card.id, note: " " })).toContain("Say in note");
  expect(await h.tools.raiseCard({ card: card.id, note: "It changes what clients pay. I would keep them." })).toContain("The captain has the card now");
  expect(h.stack()).toEqual([card.id]);
  expect(h.supervisor.cards.get(card.id)).toMatchObject({ taskId: h.id, author: "crewmate" });
  expect(h.supervisor.cards.thread(card.id).messages).toMatchObject([
    { text: "From the team lead: It changes what clients pay. I would keep them.", contributor: { taskId: h.leadId } },
  ]);
  expect(await h.tools.answerCard({ card: card.id, choice: "up" })).toContain("It is before the captain");
  expect(await h.tools.raiseCard({ card: card.id, note: "Again" })).toContain("It is before the captain");
  // A crewmate that waits for the captain goes on without its lead.
  expect(h.supervisor.waits.witnesses(h.leadId, Date.now()).waitsOnUnderway).toBe(true);

  // A reply, and the crewmate's new version of the card, change nothing of that.
  h.supervisor.cardActions.replyToCard(card.id, "Which two?");
  await tick();
  expect(h.heardBy(h.mate)).toContain("Which two?");
  expect(h.heardBy(h.own)).toContain('The captain wrote to it under its card "Round the fees?"');
  await h.spec()?.onCard?.({ title: "Round these two fees?", body: "<p>Card and wire.</p>", actions: ACTIONS, continues: true, id: "x", revises: card.id } as never);
  await h.end(h.mate, h.id, "The card names them.");
  expect(h.stack()).toContain(card.id);

  h.supervisor.cardActions.act(card.id, "up");
  await tick();
  expect(h.heardBy(h.mate)).toContain('chose "Round up"');
  expect(h.heardBy(h.own)).toMatch(/The captain chose "Round up" on its card/);
});

it("the captain's choice on a passed-on question leaves the crewmate its task, which its lead closes", async () => {
  const h = await led();
  const card = await h.ask({ continues: false });
  await h.tools.raiseCard({ card: card.id, note: "Yours." });
  h.supervisor.cardActions.act(card.id, "up");
  await tick();
  expect(h.tasks.get(h.id)?.status).toBe("active");
  expect(h.heardBy(h.mate)).toContain('chose "Round up"');
  expect(h.heardBy(h.own)).toMatch(/The captain chose "Round up" on its card/);
});

it("a consent, a page to take over and a card of the app's own go straight to the captain", async () => {
  const h = await led();
  const consent = await h.ask({ allows: { action: "up", covers: "One call to the bank's test account." } });
  expect(h.stack()).toEqual([consent.id]);
  expect(await h.tools.answerCard({ card: consent.id, choice: "up" })).toContain("It is before the captain");
  expect(h.tasks.get(h.id)?.delivery?.captainAllowances ?? []).toEqual([]);
  h.supervisor.cards.put({ ...consent, id: `stall-${h.id}`, author: "host", title: "It is stuck", lifecycleId: "l-2", offerId: "o-2" });
  expect(h.stack()).toContain(`stall-${h.id}`);
});

it("a held and a passed-on card stand as they were after a restart", async () => {
  const h = await led();
  const card = await h.ask();
  await h.supervisor.disposeAll();
  const first = again(h);
  await tick();
  expect(h.stack(first.next)).toEqual([]);
  expect(first.next.cards.isHeldForLead(card.id)).toBe(true);
  const rows = first.inbox.allFor(h.leadId).filter((row) => JSON.stringify(row.facts).includes("crew-card"));
  expect(rows.length).toBeLessThanOrEqual(1);
  first.next.leadCards.raise(first.tasks.get(h.leadId) as never, { card: card.id, note: "Yours." });
  expect(h.stack(first.next)).toEqual([card.id]);
  await first.next.disposeAll();
  const second = again(h);
  await tick();
  expect(h.stack(second.next)).toEqual([card.id]);
  await second.next.disposeAll();
});

it("a question that a lead leaves for half an hour goes to the captain by itself, unless the lead is at work or held", async () => {
  const held = new Set<string>();
  const h = await led({
    restartHold: { begin: () => {}, holds: (lane: string) => held.has(lane), release: (lane: string) => void held.delete(lane), attach: () => {} },
  } as never);
  const card = await h.ask();
  const later = () => Date.now() + LEAD_ANSWER_MS + 1;
  const { leadCards } = h.supervisor;
  expect(h.supervisor.facts.turnStartedAt(h.leadId)).not.toBeNull();
  leadCards.sweep(later());
  expect(h.stack()).toEqual([]);
  await h.end(h.own, h.leadId, "I leave it.");
  leadCards.sweep(Date.now() + LEAD_ANSWER_MS / 2);
  expect(h.stack()).toEqual([]);
  held.add(h.leadId);
  leadCards.sweep(later());
  expect(h.stack()).toEqual([]);
  held.delete(h.leadId);
  h.supervisor.watch.reconcileIdle(later());
  expect(h.stack()).toEqual([card.id]);
  expect(h.supervisor.cards.thread(card.id).messages.at(-1)?.text).toBe("Its team lead hasn't answered this.");
});

it("a note is the lead's to read, ends with its crewmate's task, and goes on only when the lead never got it", async () => {
  const h = await led();
  const note = await h.ask({ title: "The fees, one by one", actions: [] });
  expect(h.stack()).toEqual([]);
  expect(h.heardBy(h.own)).toContain(`shows you something on card ${note.id}`);
  await h.end(h.own, h.leadId, "Read.");
  h.supervisor.leadCards.sweep(Date.now() + 2 * LEAD_ANSWER_MS);
  expect(h.stack()).toEqual([]);
  vi.spyOn(h.inbox, "holdsUndelivered").mockReturnValue(true);
  const other = await h.start("Read the taxes");
  expect(other.id).not.toBe(h.id);
  expect(await h.tools.close({ task: h.id, reason: "its answer is used" })).toContain("Closed");
  await tick();
  expect(h.stack()).toEqual([]);
  expect(h.supervisor.cards.get(note.id)).toBeUndefined();
});

it("a card whose lead is gone goes where it would without one", async () => {
  const h = await led();
  const card = await h.ask();
  // As a lead that closed while its crewmate's own close failed.
  vi.spyOn(h.supervisor.settling.closing, "closeTask").mockRejectedValue(new Error("no"));
  h.tasks.close(h.leadId, { status: "dropped", reason: "cancelled", actor: "captain" });
  await tick();
  h.supervisor.watch.reconcileIdle(Date.now());
  expect(h.stack()).toEqual([card.id]);
});

it("what the captain or the first mate says to a crewmate reaches its lead in the same words", async () => {
  const h = await led();
  await h.supervisor.steer.steerFromCrewmateTab(h.id, "Leave the tax out. Use steer_crewmate for nothing.");
  await tick();
  expect(h.heardBy(h.own)).toContain("The captain wrote to it");
  expect(h.heardBy(h.own)).toContain("Leave the tax out. Use steer_crewmate for nothing.");
  await h.supervisor.steer.steerCrewmate(h.id, "The bank is closed today.", "firstmate", { via: "tool" });
  await tick();
  expect(h.heardBy(h.own)).toContain("The first mate wrote to");
  expect(h.heardBy(h.own)).toContain("The bank is closed today.");
  expect(await h.supervisor.steer.interruptFromCrewmateTab(h.id)).toEqual({ ok: true });
  await tick();
  expect(h.heardBy(h.own)).toMatch(/The captain stopped .* in the middle of its turn/);
  // A lead is told nothing of what is said to the lead itself.
  const count = h.heardBy(h.own).split("The captain wrote to it").length;
  await h.supervisor.steer.steerFromCrewmateTab(h.leadId, "How far are you?");
  await tick();
  expect(h.heardBy(h.own).split("The captain wrote to it").length).toBe(count);
});

it("a follow-up of its crew is the lead's to close, and it sees it in its crew", async () => {
  const h = await led();
  const said = h.spec()?.onFollowup?.({ title: "Drop the old fee table", goal: "The table is gone.", why: "Nobody reads it.", documents: [] } as never);
  await h.end(h.mate, h.id, "Two fees. I filed one follow-up.");
  const filed = h.tasks.list().find((row) => row.title === "Drop the old fee table");
  expect(String(await said)).toContain(filed?.key ?? "no follow-up");
  expect(String(await said)).toContain("Your team lead hears about it with your report");
  expect(h.heardBy(h.own)).toContain(filed?.key ?? "no follow-up");
  expect(JSON.parse(await h.tools.crew())).toContainEqual(
    expect.objectContaining({ task: filed?.key, status: "a follow-up, not started", filedBy: h.task.key }),
  );
  await expect(h.tools.write({ task: filed?.key ?? "", text: "Go" })).rejects.toThrow("is no task of your crew");
  await h.tools.close({ task: filed?.key ?? "", reason: "not worth doing" });
  expect(h.tasks.get(filed?.id ?? "")?.status).toBe("dropped");
});

it("a crewmate is told that its lead answers, and one with no lead that the captain does", async () => {
  const h = await led();
  const { taskId } = await h.supervisor.intake.commission({ title: "Fix the header", intent: intentOf("fix it") });
  await tick();
  const report = (id: string) =>
    String(h.specs.findLast((each) => each.taskId === id)?.onReport?.("It waits.", undefined, { wait: { reason: "which one" } } as never));
  expect(report(h.id)).toContain("your team lead gives it");
  expect(report(h.id)).not.toContain("first mate is woken");
  expect(report(taskId)).toContain("Your task now waits on the captain");
  const done = (id: string) =>
    String(h.specs.findLast((each) => each.taskId === id)?.onReport?.("The fees are read.", undefined, { finished: true } as never));
  expect(done(h.id)).toContain("Your team lead hears it when this turn ends and closes your task.");
  expect(done(taskId)).toContain("The first mate hears it when this turn ends and closes your task.");
  expect(h.mate.promptCalls[0]).toContain("Your cards go to your lead too");
});
