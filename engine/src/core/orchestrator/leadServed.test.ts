/**
 * What a team lead is served beside an ordinary crewmate, and that the
 * ordinary one, a lead's own crewmate included, is served nothing of it.
 */
import { expect, it } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { LEAD_TOOL_NAMES } from "../axi/leadTools";
import { LEAD_INSTRUCTIONS } from "../prompts/leadInstructions";

fakeCrewTimersEachTest();

it("adds its tools and its passage to a crewmate's, and nothing to anyone else's", async () => {
  const sessions = [fakeCrewmate(), fakeCrewmate(), fakeCrewmate(), fakeCrewmate()];
  const [first] = sessions;
  if (!first) throw new Error("no session");
  const h = setup(first, { crewmates: sessions.slice(1) });
  const work = { title: "Move the fees", intent: intentOf("move the fees") };
  const { taskId: plain } = await h.supervisor.intake.commission(work);
  await tick();
  const { taskId: lead } = await h.supervisor.intake.commission({ ...work, shape: { role: "lead" } });
  await tick();
  await h.specs[1]?.lead?.start({ title: "Move the fees", intent: "All of them.", documents: [] });
  await tick();
  const crew = h.tasks.graph.children(lead)[0]?.id ?? "";
  const { taskId: reader } = await h.supervisor.intake.commission({
    ...work,
    intent: { goal: "All of them.", userWords: "", constraints: [{ kind: "read-only" }] },
    shape: { autonomy_ask: false },
  });
  await tick();
  const served = h.sessionSpecs.map((spec) => {
    if (!("instructions" in spec)) throw new Error("no rolling session");
    const named = (text: string) =>
      [plain, lead, crew, reader].reduce((left, id) => left.replaceAll(id, "ID"), text);
    return { base: named(spec.instructions.base), tools: spec.tools.map(({ name }) => name), role: spec.role };
  });
  const [ordinary, leads, crews, readers] = served;
  expect(served).toHaveLength(4);
  expect(leads?.base).toContain(LEAD_INSTRUCTIONS);
  expect(leads?.role).toBe("team-lead");
  expect(leads?.base.replace(`\n\n${LEAD_INSTRUCTIONS}`, "")).toBe(
    ordinary?.base,
  );
  expect(leads?.tools.filter((name) => !LEAD_TOOL_NAMES.includes(name as never))).toEqual(ordinary?.tools);
  expect(leads?.tools.filter((name) => LEAD_TOOL_NAMES.includes(name as never)).toSorted()).toEqual([...LEAD_TOOL_NAMES].toSorted());
  // A lead's crewmate is served as any other that only reads; only its brief says whom it works for.
  expect(crews).toEqual(readers);
  const briefs = sessions.map((session) => String(session.promptCalls[0]));
  expect(briefs.map((brief) => brief.includes("You work for a team lead"))).toEqual([false, false, true, false]);
  expect(ordinary?.role).toBeUndefined();
});
