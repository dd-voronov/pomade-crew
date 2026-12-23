import type { JsonValue, ProviderSession } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { expect, it, onTestFinished } from "vitest";

import { quiet } from "../mates/mates.fixture.ts";
import { standInReports } from "./agents.fixture.ts";
import { CREW_AGENT } from "./facts.ts";
import { agentsReports } from "./reports.ts";

const session = (id: string, closed = false): ProviderSession => ({
  id,
  member: `crewmate:${id}`,
  role: { id: "crewmate", label: "Crewmate", labelMany: "Crewmates" },
  task: { id, label: "QUIZ-1", closed },
  place: { project: "quizlab" },
});

function world(retryMs: readonly number[] = [30, 60]) {
  const agents = standInReports();
  const said: string[] = [];
  const at = {
    agents,
    said,
    facts: [session("c-1")],
    past: [] as ProviderSession[],
    /** Runs before a call is answered. */
    before: (): Promise<void> | void => {},
    host: undefined as Pick<HostClient, "apps"> | undefined,
  };
  const apps = {
    call: async (app: string, method: string, params: JsonValue) => {
      await at.before();
      expect(app).toBe("pomade-agents");
      return agents.api[method]?.(params, { from: "pomade-crew" });
    },
  } as unknown as HostClient["apps"];
  at.host = { apps };
  const reports = agentsReports({ host: () => at.host, facts: (past) => [...at.facts, ...(past ? at.past : [])], say: (words) => said.push(words), pace: { settleMs: 5, retryMs } });
  onTestFinished(() => reports.stop());
  return Object.assign(at, { reports });
}
const ids = (calls: ProviderSession[][]): string[][] => calls.map((call) => call.map(({ id }) => id));

it("reports the agent and every session, then only what changed", async () => {
  const at = world();
  at.past = [session("c-0", true)];
  at.reports.all();
  await expect.poll(() => ids(at.agents.calls)).toEqual([["c-1", "c-0"]]);
  expect(at.agents.agents).toEqual([CREW_AGENT]);

  for (let look = 0; look < 3; look += 1) at.reports.look();
  await quiet(50);
  expect(at.agents.calls).toHaveLength(1);

  at.facts = [session("c-1", true), session("c-2")];
  at.reports.look();
  await expect.poll(() => ids(at.agents.calls).slice(1)).toEqual([["c-1", "c-2"]]);
  expect(at.agents.sessions.get("c-1")?.task?.closed).toBe(true);
  expect(at.agents.agents).toHaveLength(1);

  // Another start of Crew's, of Pomade's or of the Agents app's: the same again.
  at.reports.all();
  await expect.poll(() => ids(at.agents.calls).slice(2)).toEqual([["c-1", "c-2", "c-0"]]);
  expect(at.agents.agents).toEqual([CREW_AGENT, CREW_AGENT]);
});

it("sends at most 200 sessions in a call", async () => {
  const at = world();
  at.facts = Array.from({ length: 450 }, (_, n) => session(`c-${n}`));
  at.reports.all();
  await expect.poll(() => at.agents.calls.map(({ length }) => length)).toEqual([200, 200, 50]);
  expect(at.agents.sessions.size).toBe(450);
});

it.each(["app-absent", "unknown-method"] as const)("after %s waits with no try of its own, and what was missed goes with the next report", async (code) => {
  const at = world();
  at.agents.down = code;
  at.reports.all();
  await expect.poll(() => at.agents.asked).toBe(1);
  await quiet(200);
  expect(at.agents.asked).toBe(1);
  at.reports.look();
  await quiet(50);
  expect(at.agents.asked).toBe(1);
  expect(at.said).toHaveLength(1);

  at.agents.down = undefined;
  // One that is no longer looked at stays due.
  at.facts = [session("c-2")];
  at.reports.look();
  await expect.poll(() => [...at.agents.sessions.keys()].sort()).toEqual(["c-1", "c-2"]);
  expect(at.agents.agents).toEqual([CREW_AGENT]);
});

it("tries a call without an answer again a few times, then waits as well", async () => {
  const at = world();
  at.agents.down = "app-not-responding";
  at.reports.all();
  await expect.poll(() => at.agents.asked).toBe(3);
  await quiet(200);
  expect(at.agents.asked).toBe(3);
  at.reports.all();
  await expect.poll(() => at.agents.asked).toBe(4);
  at.agents.down = undefined;
  await expect.poll(() => ids(at.agents.calls)).toEqual([["c-1"]]);
});

it("reports again when the Agents app says it is ready while a call to it fails", async () => {
  const at = world([]);
  let fail = (): void => {};
  at.before = () => new Promise((_done, reject) => (fail = () => reject(new Error("The connection closed."))));
  at.reports.all();
  await quiet(20);
  at.reports.all();
  at.before = () => {};
  fail();
  await expect.poll(() => ids(at.agents.calls)).toEqual([["c-1"]]);
});

it("reports everything to a Pomade that is back, and asks nothing of one that is away", async () => {
  const at = world();
  const { host } = at;
  at.host = undefined;
  at.reports.all();
  await quiet(50);
  expect(at.agents.asked).toBe(0);
  at.host = host;
  at.reports.all();
  await expect.poll(() => ids(at.agents.calls)).toEqual([["c-1"]]);
});

it("sends what changed while its report was on its way after it", async () => {
  const at = world();
  at.reports.all();
  await expect.poll(() => at.agents.calls.length).toBe(1);
  let answer = (): void => {};
  at.before = () => new Promise((done) => (answer = done));
  at.facts = [session("c-1", true)];
  at.reports.look();
  await quiet(30);
  // Open again, as it was told first.
  at.facts = [session("c-1")];
  at.reports.look();
  await quiet(30);
  at.before = () => {};
  answer();
  await expect.poll(() => at.agents.calls.map(([only]) => only?.task?.closed)).toEqual([false, true, false]);
});

it("leaves out a session that is refused until its facts change, and the others are taken", async () => {
  const at = world();
  at.facts = [session("c/1"), session("c-2")];
  at.reports.all();
  await expect.poll(() => ids(at.agents.calls)).toEqual([["c-2"]]);
  expect(at.said).toEqual([expect.stringMatching(/refused the session c\/1: "id" must be an id/)]);
  at.reports.look();
  await quiet(50);
  expect(at.agents.asked).toBe(2);
  at.facts = [session("c/1", true), session("c-2")];
  at.reports.look();
  await expect.poll(() => at.agents.asked).toBe(3);
});
