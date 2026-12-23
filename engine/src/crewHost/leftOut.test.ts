import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEFT_OUT } from "../../../src/engine/leftOut";
import {
  type CrewState,
  type Served,
  servedCrewmate,
  servedFirstmate,
  servedRunbooks,
} from "../../tests/helpers/crewAgents";
import { fakeClockEachTest } from "../../tests/helpers/firstmateHarness";
import { ACTIONS } from "@shared/actions";
import { nameLeftOut } from "../core/leftOut";

fakeClockEachTest();
const KINDS: CrewState[] = [
  { name: "local fix", shape: { kind: "fix" } },
  { name: "careful, by pull request", shape: { kind: "implement", rigor_ask: "reviewed" }, delivery: "direct-pr" },
  { name: "quick", shape: { kind: "chore", rigor_ask: "quick" }, delivery: "queue-pr" },
  { name: "plan", shape: { kind: "plan" } },
  { name: "research", shape: { kind: "investigate" }, readOnly: true },
  { name: "without a project", alone: true },
];
describe("dump", () => {
  it("writes", async () => {
    nameLeftOut(LEFT_OUT);
    const out = join(__dirname, "../../test-results/served");
    mkdirSync(out, { recursive: true });
    const put = (s: Served) => writeFileSync(join(out, `${s.who.replace(/[ ,]+/g, "-")}.txt`), Object.entries(s.texts).map(([k, v]) => `##### ${k}\n${v}`).join("\n") + `\nTOOLS ${s.tools.join(" ")}`);
    writeFileSync(join(out, "actions.txt"), Object.entries(ACTIONS).map(([k, v]) => `${k} | ${v.area} | ${v.tier} | ${v.line}`).join("\n"));
    writeFileSync(join(out, "runbooks.txt"), Object.entries(servedRunbooks()).map(([k, v]) => `##### ${k}\n${v}`).join("\n"));
    const errors: string[] = [];
    for (const c of [false, true]) {
      try { put(await servedFirstmate(c)); } catch (e) { errors.push(`fm ${c} ${(e as Error).stack}`); }
      for (const k of KINDS) try { put(await servedCrewmate({ ...k, commands: c })); } catch (e) { errors.push(`${k.name} ${c} ${(e as Error).stack}`); }
    }
    nameLeftOut(undefined);
    expect(errors).toEqual([]);
  }, 60_000);
});
