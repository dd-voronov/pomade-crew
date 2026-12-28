import { describe, expect, it } from "vitest";

import { whenWords } from "../../tasks/modelTexts";
import { candidatesOf, groupLeaderCandidates, type ModelTable, STARTING_TABLE } from "../../tasks/models";
import type { ProjectRoster, Refused, RosterAgentOption } from "../../tasks/projectRoster";
import { setMacHours } from "../core/macClock";
import { type CrewLogin, crewStartNow, startNow } from "./startNow";

// These sentences are read with 24 hours; `src/ui/core/time.test.ts` holds both.
setMacHours("h23");

const at = (day: number, hour: number, minute = 0): Date => new Date(2026, 11, day, hour, minute);
/** A Tuesday. */
const NOW = at(22, 12).getTime();
const ALL = ["low", "medium", "high", "xhigh", "max"];

const usedUp = (until: Date | null): Refused => ({ code: "used-up", resetsAt: until?.toISOString() ?? null, reason: "Used up." });
const refused = (code: string): Refused => ({ code, resetsAt: null, reason: `It is ${code}.` });

/** An agent by what each of its models has left, or why it cannot be started. */
const agent = (id: string, left: Record<string, number | null | Refused>, efforts: string[] | null = ALL): RosterAgentOption => ({
  agent: id,
  name: id,
  provider: "claude",
  account: null,
  blocked: null,
  models: Object.entries(left).map(([model, has]) => ({ model, name: model[0]?.toUpperCase() + model.slice(1), efforts, blocked: typeof has === "object" ? has : null, leftPercent: typeof has === "object" ? null : has })),
});
const rosterOf = (...agents: RosterAgentOption[]): ProjectRoster => ({ agents, accounts: [] });
const now = (level: "low" | "medium" | "high" | "premium", roster: ProjectRoster | undefined, { ticked = ["claude"], table = STARTING_TABLE }: { ticked?: string[]; table?: ModelTable } = {}) => startNow(level, table, roster, ticked, NOW);

describe("a start right now", () => {
  it("is on the level's own model, with what is left of it", () => {
    const roster = rosterOf(agent("claude", { sonnet: 61.6, opus: null, fable: 38 }));
    expect(now("low", roster)).toEqual({ text: "Sonnet on claude", why: "62% left", bad: false });
    expect(now("medium", roster)).toEqual({ text: "Opus on claude", why: "limits not known", bad: false });
    expect(now("premium", roster)).toEqual({ text: "Fable on claude", why: "38% left", bad: false });
  });

  it("is on the ticked agent with the most left, one with unknown limits last", () => {
    const agents = [agent("a", { sonnet: null }), agent("b", { sonnet: 0 }), agent("c", { sonnet: 40 }), agent("d", { sonnet: 90 }), agent("e", { sonnet: usedUp(null) })];
    expect(now("low", rosterOf(...agents), { ticked: ["a", "b", "c", "e"] }).text).toBe("Sonnet on c");
    expect(now("low", rosterOf(...agents), { ticked: ["a", "b", "e"] }).text).toBe("Sonnet on b");
    expect(now("low", rosterOf(...agents), { ticked: ["a", "e"] })).toEqual({ text: "Sonnet on a", why: "limits not known", bad: false });
  });

  it("goes on to the levels' other models when its own is used up, and says until when", () => {
    const roster = rosterOf(agent("claude", { sonnet: 50, opus: usedUp(at(22, 18, 40)), fable: usedUp(at(24, 9)) }));
    expect(now("medium", roster)).toEqual({ text: "Sonnet on claude", why: "Opus is used up until 18:40", bad: false });
    expect(now("high", roster)).toEqual({ text: "No start until 18:40", why: "Fable and Opus are used up", bad: true });
    expect(now("premium", roster)).toEqual({ text: "No start until Thu 09:00", why: "Fable is used up", bad: true });
  });

  it("names the minute the answer to a start names, never one before the reset", () => {
    const reset = new Date(2026, 11, 22, 18, 46, 30);
    expect(now("premium", rosterOf(agent("claude", { fable: usedUp(reset) }))).text).toBe("No start until 18:47");
    expect(whenWords(reset.getTime(), NOW)).toBe("18:47");
  });

  it("says no time where none is known, and takes the earliest of several agents", () => {
    expect(now("premium", rosterOf(agent("claude", { fable: usedUp(null) })))).toEqual({ text: "No start", why: "Fable is used up", bad: true });
    expect(now("high", rosterOf(agent("claude", { fable: usedUp(null), opus: 20 })))).toEqual({ text: "Opus on claude", why: "Fable is used up", bad: false });
    expect(now("premium", rosterOf(agent("a", { fable: usedUp(at(24, 9)) }), agent("b", { fable: usedUp(null) }), agent("c", { fable: usedUp(at(23, 8)) })), { ticked: ["a", "b", "c"] }).text).toBe("No start until Wed 08:00");
  });

  it("counts a model or an effort that is gone as used up with no reset", () => {
    const table: ModelTable = { ...STARTING_TABLE, high: [{ model: "opus-9", effort: "medium" }] };
    const roster = rosterOf(agent("claude", { sonnet: 50, opus: 20, fable: 30 }, ["low", "medium"]));
    expect(now("high", roster, { table })).toEqual({ text: "Opus on claude", why: "Opus-9 is missing", bad: false });
    expect(now("premium", roster)).toEqual({ text: "No start", why: "Extra high is missing for Fable", bad: true });
    expect(now("high", rosterOf(agent("claude", { opus: usedUp(at(22, 18, 40)) })), { table })).toEqual({ text: "No start until 18:40", why: "Opus-9 and Opus are used up or missing", bad: true });
  });

  it("takes any effort for a model with no reasoning setting, or whose efforts are not known", () => {
    for (const efforts of [[], null]) expect(now("premium", rosterOf(agent("claude", { fable: 30 }, efforts))).text).toBe("Fable on claude");
  });

  it("stops at a block other than used up, with its reason", () => {
    const blocked = (code: string) => now("high", rosterOf(agent("claude", { fable: refused(code), opus: 50 })));
    expect(blocked("none-automatic")).toEqual({ text: "No start", why: "automatic starts are off", bad: true });
    expect(blocked("not-signed-in").why).toBe("not signed in");
    expect(blocked("on-holiday").why).toBe("It is on-holiday.");
    expect(blocked("not-read-yet")).toEqual({ text: "Fable", why: "limits are being read", bad: false });
    const agents = [agent("a", { fable: refused("none-automatic") }), agent("b", { fable: usedUp(at(22, 18, 40)) }), agent("c", { fable: 5 })];
    expect(now("premium", rosterOf(...agents), { ticked: ["a", "b"] }).text).toBe("No start until 18:40");
    expect(now("premium", rosterOf(...agents), { ticked: ["a", "c"] }).text).toBe("Fable on c");
  });

  it("goes by the agent's own block while its models are not known", () => {
    const unknown: RosterAgentOption = { agent: "claude", name: "claude", provider: "claude", account: null, blocked: null, models: null };
    expect(now("low", rosterOf(unknown))).toEqual({ text: "Sonnet on claude", why: "limits not known", bad: false });
    expect(now("low", rosterOf({ ...unknown, blocked: refused("not-signed-in") })).text).toBe("No start");
  });

  it("does not happen without an agent, and has no limits while the Agents app is off", () => {
    const roster = rosterOf(agent("claude", { sonnet: 50 }));
    expect(now("low", roster, { ticked: [] })).toEqual({ text: "No start", why: "no agent is chosen below", bad: true });
    expect(now("low", roster, { ticked: ["gone"] })).toEqual({ text: "No start", why: "the agents chosen below are missing", bad: true });
    expect(now("low", undefined)).toEqual({ text: "Sonnet", why: "limits not known", bad: false });
  });
});

describe("a start right now in the crew's own sessions", () => {
  const LOGIN: CrewLogin = { signedIn: true, agents: ["claude", "nora"] };
  const roster = rosterOf(agent("claude", { sonnet: 50, opus: 20, fable: usedUp(at(24, 9)) }), agent("other", { fable: 90 }));

  it("is on the crew's account, and names no agent", () => {
    expect(crewStartNow(candidatesOf("medium", STARTING_TABLE), roster, LOGIN, NOW)).toEqual({ text: "Opus", why: "20% left", bad: false });
    expect(crewStartNow(candidatesOf("premium", STARTING_TABLE), roster, LOGIN, NOW)).toEqual({ text: "No start until Thu 09:00", why: "Fable is used up", bad: true });
  });

  it("has the Group Leader on Normal's model while its own is used up", () => {
    const mate = groupLeaderCandidates({ model: "fable", effort: "high" }, STARTING_TABLE);
    expect(crewStartNow(mate, roster, LOGIN, NOW)).toEqual({ text: "Opus", why: "Fable is used up until Thu 09:00", bad: false });
    expect(groupLeaderCandidates({ model: "opus", effort: "high" }, STARTING_TABLE)).toEqual([{ model: "opus", effort: "high" }]);
  });

  it("does not know the limits of an account the Agents app does not have, and starts nothing without a login", () => {
    const low = candidatesOf("low", STARTING_TABLE);
    expect(crewStartNow(low, roster, { signedIn: true, agents: [] }, NOW)).toEqual({ text: "Sonnet", why: "limits not known", bad: false });
    expect(crewStartNow(low, undefined, LOGIN, NOW)).toEqual({ text: "Sonnet", why: "limits not known", bad: false });
    expect(crewStartNow(low, roster, { signedIn: false, agents: [] }, NOW)).toEqual({ text: "No start", why: "not signed in", bad: true });
  });
});
