/**
 * A specialist (`specialistWork.ts`): who is told of one, how the first mate
 * and a team lead start it, what its session is opened with, and that its
 * task ends on the captain's Accept alone. Each case drives a real
 * CrewSupervisor through the crew harness.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  type FakeCrewmate,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { hostWith } from "../../../tests/helpers/specialists";
import { SPECIALIST_TOOLS } from "../axi/specialistTools";
import { createStartSpecialistTool, START_SPECIALIST_TOOL } from "../pi/specialistTools";
import { specialistInstructions } from "../prompts/specialistInstructions";
import { CLAUDE_SEAT_TOOL_PREFIX } from "../storage/sessionReader";
import { ActionGate } from "../policy/actionGateService";
import { claudeActionGate } from "../claude/claudeActionGate";
import type { HostDocumentPlaces } from "../host";
import { nameHostDocuments } from "./briefDocuments";
import { crewmateCardId } from "./cardEmit";
import { isTestCard } from "./leadEnd";
import { crewNotes, nameHostSpecialists } from "./specialists";
import { specialistFiling } from "./specialistStart";

fakeCrewTimersEachTest();
afterEach(() => {
  nameHostSpecialists(undefined);
  nameHostDocuments(undefined);
});

const ON_CLAUDE = {
  alsoServes: ["claude"] as const,
  bind: async (accountId?: string) => ({ backend: "claude" as const, accountId: accountId ?? "acct" }),
} as unknown as Parameters<typeof setup>[1];

function crew() {
  const sessions = [fakeCrewmate(), fakeCrewmate(), fakeCrewmate()];
  const [first] = sessions as [FakeCrewmate, ...FakeCrewmate[]];
  return { ...setup(first, { crewmates: sessions.slice(1), ...ON_CLAUDE }), sessions };
}

const ASK = { specialist: "tax-advisor", title: "Look up the VAT", goal: "The rate for a quiz site in Spain." };

async function started() {
  const h = crew();
  const filing = specialistFiling(ASK, undefined);
  if ("refused" in filing) throw new Error(filing.refused);
  const { taskId } = await h.supervisor.intake.commission(filing);
  await tick();
  const [spec] = h.specs;
  const [session] = h.sessionSpecs;
  if (!spec || !session || !("instructions" in session)) throw new Error("no session");
  /** A card goes up as its author's turn ends. */
  const endTurn = async (text: string) => {
    h.sessions[0]?.emit({ type: "assistant_delta", taskId, text });
    h.sessions[0]?.emit({ type: "turn_end", taskId });
    h.sessions[0]?.finishPrompt();
    await tick();
  };
  return {
    ...h,
    endTurn,
    taskId,
    spec,
    session,
    show: async (note?: string) => {
      await spec.specialist?.showResult({ title: "21%", body: "<p>21%, by the law.</p>", ...(note ? { note } : {}) });
      await endTurn("It is on its card.");
    },
    press: async (action: string) => {
      h.supervisor.cardActions.act(crewmateCardId(taskId, "result"), action);
      await tick();
      await tick();
    },
  };
}

it("nobody is told or offered anything while there is none", async () => {
  const served = async () => {
    const h = crew();
    const work = { title: "Move the fees", intent: intentOf("move the fees") };
    const { taskId: plain } = await h.supervisor.intake.commission(work);
    await tick();
    const { taskId: lead } = await h.supervisor.intake.commission({ ...work, shape: { role: "lead" } });
    await tick();
    const plainly = (text: string, at: number) =>
      text.replaceAll([plain, lead][at] ?? "", "ID").replace(/crew-crew-\w+/g, "HOME");
    return h.sessionSpecs.map((spec, at) => ({
      ...("instructions" in spec ? { base: plainly(spec.instructions.base, at) } : {}),
      tools: spec.tools.map(({ name, description, parameters }) => ({ name, description, parameters })),
      brief: plainly(String(h.sessions[at]?.promptCalls[0]), at),
    }));
  };
  const without = JSON.stringify(await served());
  hostWith().list.length = 0;
  expect(JSON.stringify(await served())).toBe(without);
  expect(without).not.toMatch(/specialist/i);
  hostWith();
  const [ordinary, lead] = await served();
  const [ordinaryBefore, leadBefore] = JSON.parse(without) as Awaited<ReturnType<typeof served>>;
  expect(JSON.stringify(ordinary)).toBe(JSON.stringify(ordinaryBefore));
  expect(lead?.base).toContain("tax-advisor: questions about QuizLab's taxes");
  expect(lead?.tools.map(({ name }) => name).filter((name) => !leadBefore?.tools.some((had) => had.name === name))).toEqual([SPECIALIST_TOOLS.start]);
});

it("works on its own instructions, skills and few tools", async () => {
  const { folders } = hostWith();
  const { session, taskId, tasks } = await started();
  expect(folders).toEqual([null]);
  expect(tasks.get(taskId)?.shape).toMatchObject({ specialist: "tax-advisor", deliverable: "answer", autonomy_ask: false });
  expect(session).toMatchObject({ role: "specialist", personalResources: false });
  expect("instructions" in session && session.instructions.base).toMatch(/You are the specialist "tax-advisor"[^]*Cite the law you rest on\./);
  expect(session.runbookSkills?.[0]).toEqual({ name: "vat", files: { "SKILL.md": "# VAT" } });
  expect(session.tools.map(({ name }) => name).toSorted()).toEqual(
    ["close_card", "emit_card", "file_followup", "note_progress", "reply", "report", "revise_required_action", "run_outside", "show_result", "tasks"],
  );
  expect(session.appCommandTool).toBeUndefined();
  // What only reads is free, and so is the web it was given; the rest waits for the captain.
  const isHeld = (tool: string, input: unknown = {}) => session.limits?.holds(tool, input) !== undefined;
  expect(["Read", "Grep", "WebFetch", "WebSearch", "Agent", `${CLAUDE_SEAT_TOOL_PREFIX}emit_card`].filter((tool) => isHeld(tool))).toEqual([]);
  expect(["Write", "Edit", "NotebookEdit", "Monitor", "SomethingNew", `${CLAUDE_SEAT_TOOL_PREFIX}run_outside`, "mcp__mail__send", `${CLAUDE_SEAT_TOOL_PREFIX}github_write`].filter((tool) => !isHeld(tool))).toEqual([]);
  expect(isHeld("Agent", { prompt: "x", isolation: "worktree" })).toBe(true);
  // Its shell runs under the lock, and is held where there is none.
  expect([isHeld("Bash", { command: "ls" }), isHeld("Bash", { command: "ls", dangerouslyDisableSandbox: true })]).toEqual([false, true]);
  expect(session.limits?.shellLock).toBe("/w/lock.sb");
  expect(session.shell?.env).toMatchObject({ GIT_CONFIG_KEY_0: "gc.auto" });
  expect(Object.keys(session.shell?.env ?? {}).filter((name) => name.startsWith("INFINITARY"))).toEqual([]);
  expect([isHeld("Write", { file_path: join(session.cwd, "a.md") }), isHeld("Write", { file_path: "/etc/hosts" })]).toEqual([false, true]);
});

it("the documents of its brief are held against what a specialist reads", async () => {
  hostWith();
  const brief = vi.fn((_named: readonly string[], _places: HostDocumentPlaces) => "HANDED OVER");
  nameHostDocuments({ check: (named) => ({ documents: [...named], notYet: [] }), brief });
  const h = crew();
  const filing = specialistFiling({ ...ASK, documents: ["docs/a.md"] }, undefined);
  if ("refused" in filing) throw new Error(filing.refused);
  await h.supervisor.intake.commission(filing);
  await tick();
  expect(brief.mock.lastCall?.[0]).toEqual(["docs/a.md"]);
  expect(brief.mock.lastCall?.[1]).toMatchObject({ role: "specialist" });
});

it("each is told who takes the result: the captain, or the team lead who started it", () => {
  const facts = { name: "tax-advisor", where: "worktree", tools: ["web"] } as const;
  const alone = specialistInstructions(facts);
  expect(alone).toMatch(/into the project when the captain accepts[^]*The task closes when the captain accepts it[^]*ask the first mate[^]*the captain decides whether it is kept/);
  expect(alone).not.toContain("team lead");
  const underLead = specialistInstructions({ ...facts, isUnderLead: true });
  expect(underLead).toMatch(/into your team lead's branch when the lead merges them[^]*which goes to your team lead[^]*once the whole task is tested/);
  expect(underLead).not.toMatch(/captain accepts/);
  // What leaves its place is the captain's to allow in both.
  for (const words of [alone, underLead]) expect(words).toContain("each need the captain's yes");
  const mates = createStartSpecialistTool(async () => "");
  expect(mates.description).toContain("closes when the captain accepts the result");
  expect(START_SPECIALIST_TOOL.description).toMatch(/You take its result[^]*the captain alone allows/);
  expect(JSON.stringify(START_SPECIALIST_TOOL)).not.toContain("captain accepts");
});

it("without the web among its tools it asks before a page", async () => {
  hostWith({ tools: [] });
  const { session } = await started();
  expect(session.limits?.holds("WebFetch", { url: "https://example.com" })).toContain("web");
});

it("its task ends when the captain accepts, and the note the card showed is kept once", async () => {
  const { kept } = hostWith();
  const h = await started();
  await h.show("The rate for software is 21% <since 2012>.");
  const card = h.supervisor.cards.snapshot().find(({ id }) => id === crewmateCardId(h.taskId, "result"));
  expect(card?.body).toContain("21% &lt;since 2012&gt;");
  expect(card?.actions.map(({ label }) => label)).toEqual(["Ask for changes", "Accept", "Decline"]);
  await h.spec.onReport?.("It is 21%.", undefined, { finished: true } as never);
  await tick();
  expect(h.tasks.get(h.taskId)?.status).toBe("active");
  await h.press("accept");
  expect(h.tasks.get(h.taskId)).toMatchObject({ status: "done", closedReason: "answered" });
  expect(kept).toEqual([{ name: "tax-advisor", task: h.tasks.get(h.taskId)?.key, title: "Look up the VAT", text: "The rate for software is 21% <since 2012>." }]);
});

it("asked for changes it goes on, and what it shows next is what is accepted", async () => {
  const { kept } = hostWith();
  const h = await started();
  await h.show("The first note.");
  await h.press("rework");
  expect(h.tasks.get(h.taskId)?.status).toBe("active");
  await h.show();
  const [card] = h.supervisor.cards.snapshot().filter(({ taskId }) => taskId === h.taskId);
  expect(card?.title).toBe("21%");
  await h.supervisor.cardActions.act(card?.id ?? "", "accept");
  await tick();
  await tick();
  expect(h.tasks.get(h.taskId)?.status).toBe("done");
  expect(kept).toEqual([]);
});

it("another card's choice and the first mate's own word end nothing", async () => {
  hostWith();
  const h = await started();
  await h.spec.onCard?.({ id: "which", title: "Which year?", body: "<p>Which?</p>", actions: [{ id: "accept", label: "This one", default: true }, { id: "last", label: "Last one" }] } as never);
  await h.endTurn("I ask which year.");
  h.supervisor.cardActions.act(crewmateCardId(h.taskId, "which"), "accept");
  await tick();
  expect(h.tasks.get(h.taskId)?.status).toBe("active");
  await expect((async () => h.spec.onCard?.({ id: "result", title: "Mine", body: "<p>x</p>", actions: [] } as never))()).rejects.toThrow("show_result");
  await h.show();
  const byMate = await h.supervisor.settling.done.close(h.taskId, { why: "finished", evidence: "It is 21%." });
  expect(byMate).toMatchObject({ ok: false });
  expect(byMate.text).toContain("closes when the captain accepts");
  expect(h.tasks.get(h.taskId)?.status).toBe("active");
});

it("a team lead starts one of its crew and takes its result, and is told why when it can't start one", async () => {
  const { kept } = hostWith();
  const h = crew();
  const { taskId: lead } = await h.supervisor.intake.commission({ title: "Open the shop", intent: intentOf("open it"), shape: { role: "lead" } });
  await tick();
  const start = h.specs[0]?.onStartSpecialist;
  if (!start) throw new Error("the lead can start none");
  expect(await start({ ...ASK, specialist: "half", where: "none" })).toBe(
    `Nothing was started. The specialist "half" can't be started: CLAUDE.md is missing or empty. You can start: tax-advisor.`,
  );
  expect(await start({ ...ASK, where: "none" })).toMatch(/of your crew now/);
  await tick();
  const [task] = h.tasks.graph.children(lead);
  expect(task).toMatchObject({ status: "active", shape: { specialist: "tax-advisor", deliverable: "answer" } });
  expect(h.specs[1]?.specialist).toBeDefined();
  expect(h.specs[1]?.lead).toBeUndefined();
  expect(h.specs[1]?.onStartSpecialist).toBeUndefined();
  // The lead takes the result, and the captain decides on the note later.
  const own = h.sessionSpecs[1];
  expect(own && "instructions" in own && own.instructions.base).toMatch(/one card, which goes to your team lead[^]*ask your team lead for it[^]*once the whole task is tested/);
  const id = task?.id ?? "";
  expect(await h.specs[1]?.specialist?.showResult({ title: "21%", body: "<p>21%.</p>", note: "It is 21% <since 2012>." })).toContain("your team lead takes it");
  h.sessions[1]?.emit({ type: "assistant_delta", taskId: id, text: "It is on its card." });
  h.sessions[1]?.emit({ type: "turn_end", taskId: id });
  h.sessions[1]?.finishPrompt();
  await tick();
  const card = crewmateCardId(id, "result");
  expect(h.supervisor.cards.get(card)?.body).toContain("is asked on the team lead's test card");
  expect(await h.specs[0]?.lead?.answerCard({ card, choice: "accept" })).toContain("Answered");
  expect(await h.specs[0]?.lead?.close({ task: id, reason: "taken", confirm: true })).toContain("Closed");
  expect(h.tasks.get(id)?.status).toBe("done");
  expect(kept).toEqual([]);

  // The lead's test card offers the note; words against it leave it out, and the captain's press keeps what the card shows.
  const endLead = async () => {
    h.sessions[0]?.emit({ type: "assistant_delta", taskId: lead, text: "They test it now." });
    h.sessions[0]?.emit({ type: "turn_end", taskId: lead });
    h.sessions[0]?.finishPrompt();
    await tick();
  };
  const ask = async (more: { leaveOutNotes?: boolean } = {}) => {
    if (h.supervisor.facts.turnStartedAt(lead) === null) await h.supervisor.steer.steerCrewmate(lead, "Go on.");
    await tick();
    await h.specs[0]?.onReport?.("The shop is open.", undefined, { finished: true } as never);
    const said = await h.specs[0]?.lead?.showTestCard({ title: "Try the shop", body: "<p>Open it.</p>", ...more });
    await endLead();
    return said;
  };
  const testCard = () => [...h.supervisor.cards.values()].find((each) => each.taskId === lead && isTestCard(each));
  expect(await ask()).toContain("show the card again with leave_out_notes true");
  expect(testCard()?.body).toMatch(/<strong>tax-advisor<\/strong><\/p><p>It is 21% &lt;since 2012&gt;\.<\/p><\/section>/);
  expect(await ask({ leaveOutNotes: true })).not.toContain("leave_out_notes");
  expect(testCard()?.body).toBe("<p>Open it.</p>");
  await ask();
  expect(kept).toEqual([]);
  h.supervisor.cardActions.act(testCard()?.id ?? "", testCard()?.actions[0]?.id ?? "");
  await tick();
  expect(kept).toEqual([{ name: "tax-advisor", task: task?.key, title: "Look up the VAT", text: "It is 21% <since 2012>." }]);
  // What is kept is not offered a second time.
  expect(crewNotes(h.tasks, lead)).toEqual([]);
});

it("can't be anything else beside, nor be escalated", async () => {
  hostWith();
  const h = await started();
  await expect(h.supervisor.intake.commission({ title: "x", intent: intentOf("x"), shape: { specialist: "tax-advisor", role: "lead" } })).rejects.toThrow("can't be a team lead");
  await expect(h.supervisor.intake.commission({ title: "x", intent: intentOf("x"), shape: { escalate_from: h.taskId } as never })).rejects.toThrow('the specialist "tax-advisor"');
});

it("what goes outside runs once on the captain's yes to exactly that, and not a second time", async () => {
  hostWith();
  const h = await started();
  const ledger = new ActionGate({
    task: (id) => h.tasks.get(id),
    // What waits here waits in Full access too.
    approval: () => ({ mode: "full" }),
    grant: (id, key) => h.tasks.gateAllowances.find(id, key),
    spendGrant: (id, card, key) => h.tasks.gateAllowances.spend(id, card, key),
    transcript: () => [],
    trusted: async () => [],
    models: { allowsUse: () => false, decide: async () => ({}) },
    record: (id, record, text) => h.tasks.noteActionVerdict(id, record, text),
  } as ConstructorParameters<typeof ActionGate>[0]);
  const { session } = h;
  mkdirSync(session.cwd, { recursive: true });
  const gate = claudeActionGate({
    cwd: session.cwd,
    approval: () => undefined,
    ask: (action) => ledger.decide(h.taskId, "local", action),
    clientMode: () => "bypassPermissions",
    ...(session.limits ? { limits: session.limits } : {}),
  });
  const TOOL = `${CLAUDE_SEAT_TOOL_PREFIX}run_outside`;
  let calls = 0;
  /** The client's own order: the hook, and the tool only when that lets it. */
  const call = async (command: string, why = "To send it."): Promise<string> => {
    const id = `u${++calls}`;
    const input = { command, why };
    const said = await gate.hook(
      { hook_event_name: "PreToolUse", tool_name: TOOL, tool_input: input, tool_use_id: id, session_id: "s", transcript_path: "/t", cwd: session.cwd } as never,
      id,
      { signal: new AbortController().signal },
    );
    const output = (said as { hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string } }).hookSpecificOutput;
    if (output?.permissionDecision === "deny") return output.permissionDecisionReason ?? "";
    return (await session.tools.find(({ name }) => name === "run_outside")?.run(input))?.text ?? "";
  };
  writeFileSync(join(session.cwd, "letter.md"), "Dear Nora");
  const command = "cat letter.md >> sent.txt && echo sent";
  const stopped = await call(command);
  expect(stopped).toMatch(/needs the captain's yes[^]*did not run/);
  const key = /act-[0-9a-f]{12}/.exec(stopped)?.[0] ?? "";
  // The tool by itself opens nothing.
  expect(await session.tools.find(({ name }) => name === "run_outside")?.run({ command, why: "x" })).toEqual({ text: "Nothing ran: the captain has not allowed this command." });
  await h.spec.onCard?.({
    id: "send",
    title: "Send the letter?",
    body: "<p>It goes to Nora.</p>",
    allows: { action: "yes", covers: "sending the letter once", gate: key },
    actions: [{ id: "yes", label: "Send it", default: true }, { id: "no", label: "Leave it" }],
  } as never);
  await h.endTurn("I ask to send it.");
  expect(await call(command)).toContain("did not run");
  h.supervisor.cardActions.act(crewmateCardId(h.taskId, "send"), "yes");
  await tick();
  // Another command, and the same one with the file changed, are other calls.
  expect(await call(`${command} `)).toContain("did not run");
  writeFileSync(join(session.cwd, "letter.md"), "Dear Eve");
  expect(await call(command)).toContain("did not run");
  writeFileSync(join(session.cwd, "letter.md"), "Dear Nora");
  vi.useRealTimers();
  expect(await call(command, "Worded anew.")).toMatch(/exit code 0[^]*used up[^]*sent/);
  expect(await call(command)).toContain("did not run");
  expect(readFileSync(join(session.cwd, "sent.txt"), "utf8")).toBe("Dear Nora");
  expect(h.tasks.get(h.taskId)?.status).toBe("active");
});

it("says why it can't work somewhere", () => {
  hostWith({ where: "folder", folder: "private" });
  const quiz = { id: "r", path: "/w/quiz", kind: "repo" };
  expect(specialistFiling(ASK, quiz)).toMatchObject({ shape: { in_folder: true, folder_inside: "private" } });
  expect(specialistFiling(ASK, undefined)).toMatchObject({ refused: expect.stringContaining("needs a project") });
  expect(specialistFiling({ ...ASK, where: "worktree" }, { ...quiz, kind: "folder" })).toMatchObject({ refused: expect.stringContaining("no git") });
});
