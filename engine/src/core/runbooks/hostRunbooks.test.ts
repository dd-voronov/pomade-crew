import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { followHost, type HostRunbooks, hostSwitches } from "./hostRunbooks";
import { Runbooks } from "./runbooks";

const BUILT_INS = join(__dirname, "../../../resources/runbooks");
const facts = {
  kind: "fix",
  place: "project",
  delivery: "direct-pr",
  care: "standard",
  backend: "claude",
} as const;

let folder: string;
beforeEach(() => {
  folder = join(mkdtempSync(join(tmpdir(), "host-runbooks-")), "runbooks");
});
afterEach(() => rmSync(join(folder, ".."), { recursive: true, force: true }));

/** Two cores of one host, as Crew has one for each group. */
function twoCores() {
  let kept: Record<string, boolean> = {};
  const hears: (() => void)[] = [];
  const core = () => {
    let mine: (() => void) | undefined;
    const host: HostRunbooks = {
      folder,
      states: () => kept,
      save: (states) => {
        if (states.programs) throw new Error("Not here.");
        kept = states;
        for (const hear of hears) if (hear !== mine) hear();
      },
      onChange: (hear) => {
        mine = hear;
        hears.push(hear);
      },
    };
    const books = new Runbooks(
      BUILT_INS,
      hostSwitches(host),
      undefined,
      folder,
      undefined,
      () => true,
    );
    followHost(books, host);
    return books;
  };
  return { one: core(), two: core(), kept: () => kept };
}
const isOn = (books: Runbooks, id: string) => books.list().find((each) => each.id === id)?.enabled;

it("a switch turned in one core holds in the other, which hears of it", () => {
  const { one, two, kept } = twoCores();
  const heard = vi.fn();
  two.subscribe(heard);
  one.set("testing", false);
  expect(isOn(two, "testing")).toBe(false);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(kept()).toEqual({ testing: false });
});

it("what the host refuses to keep changes nothing", () => {
  const { one, two } = twoCores();
  const heard = vi.fn();
  one.subscribe(heard);
  two.subscribe(heard);
  expect(() => one.set("programs", true)).toThrow("Not here.");
  expect(heard).not.toHaveBeenCalled();
});

it("a copy lies in the host's folder, starts off in both and serves in the built-in's place once on", () => {
  const { one, two } = twoCores();
  expect(existsSync(folder)).toBe(false);
  one.copy("testing", "phone-testing", "Phone testing");
  expect(existsSync(join(folder, "phone-testing/runbook.json"))).toBe(true);
  expect(isOn(two, "phone-testing")).toBe(false);
  two.set("phone-testing", true);
  expect([isOn(one, "phone-testing"), isOn(one, "testing")]).toEqual([true, false]);
  // Also to a crewmate whose task's policy keeps out what else a person has in their home.
  const { served } = one.crew(facts, { personal: false });
  expect(served.map(({ id }) => id)).toContain("phone-testing");
});
