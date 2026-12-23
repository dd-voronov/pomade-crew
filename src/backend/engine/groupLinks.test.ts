import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EngineTask } from "../../engine/contract.ts";
import { groupLinks, type LinkedGroup } from "./groupLinks.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "crew-links-test-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Two groups, Apps with QUIZ-1 and QUIZ-2 and Shops with SHOP-1 and SHOP-2, whose engines answer from here. */
function world() {
  const task = (id: string, key: string): EngineTask => ({ id, key, status: "open", waitsFor: [] });
  const tasks: Record<string, EngineTask[]> = { apps: [task("q1", "QUIZ-1"), task("q2", "QUIZ-2")], shops: [task("s1", "SHOP-1"), task("s2", "SHOP-2")] };
  const engineOf = (group: string) => ({ task: (ref: string) => tasks[group]?.find(({ id, key }) => id === ref || key === ref) });
  const state = { groups: [{ id: "apps", name: "Apps", engine: engineOf("apps") }, { id: "shops", name: "Shops", engine: engineOf("shops") }] as LinkedGroup[] | undefined };
  const start = () => {
    const said: string[] = [];
    const links = groupLinks({ groups: () => state.groups, say: (words) => void said.push(words) });
    const heard: string[] = [];
    const waits = links.of("shops", join(folder, "shops.json"));
    const listen = (): void => waits.onEnd(({ taskId, task: { name }, gone }) => void heard.push(`${taskId}: ${name}${gone ? `, ${gone}` : ""}`));
    return { links, waits, heard, said, listen, other: links.of("apps", join(folder, "apps.json")) };
  };
  const set = (group: string, id: string, over: Partial<EngineTask>): void => void Object.assign(tasks[group]?.find((each) => each.id === id) ?? {}, over);
  return { tasks, state, start, set };
}
const QUIZ = { id: "apps:q1", name: "QUIZ-1 of Apps" };

describe("links between tasks of two groups", () => {
  it("finds a task by its key and its group's name, or by the key alone when one group has it", () => {
    const { start, tasks, state } = world();
    const { waits } = start();
    for (const ref of ["QUIZ-1 of Apps", "QUIZ-1 of apps", "Apps/QUIZ-1", "QUIZ-1"]) expect(waits.find(ref), ref).toEqual(QUIZ);
    expect(waits.find("QUIZ-9")).toBeUndefined();
    expect(waits.find("SHOP-1")).toBeUndefined();
    expect(waits.find("SHOP-9 of Shops")).toBeUndefined();
    expect(waits.find("QUIZ-9 of Apps")).toEqual({ refusal: "The group Apps has no task QUIZ-9." });
    expect(waits.find("QUIZ-1 of Garden")).toEqual({ refusal: "There is no group Garden besides yours. The others are Apps." });
    const engine = { task: () => tasks["apps"]?.[0] };
    state.groups?.push({ id: "home", name: "Home", engine });
    expect(waits.find("QUIZ-1")).toEqual({ refusal: 'More than one group has a task QUIZ-1: name it as "QUIZ-1 of Apps" or "QUIZ-1 of Home".' });
    state.groups = [{ id: "apps", name: "Apps", engine: undefined }];
    expect(waits.find("QUIZ-1 of Apps")).toEqual({ refusal: expect.stringContaining("does not run now") });
  });

  it("closes a link when the first task is done, and tells it once", () => {
    const { start, set } = world();
    const { links, waits, heard, listen } = start();
    listen();
    expect(waits.add("s1", QUIZ)).toBeUndefined();
    links.look();
    expect([waits.of("s1"), heard]).toEqual([[QUIZ], []]);
    set("apps", "q1", { status: "done" });
    links.look();
    links.look();
    expect([waits.of("s1"), heard]).toEqual([[], ["s1: QUIZ-1 of Apps"]]);
  });

  it("keeps a link over a restart, and tells then what ended meanwhile", () => {
    const { start, set } = world();
    start().waits.add("s1", QUIZ);
    set("apps", "q1", { status: "done" });
    const again = start();
    expect(again.waits.of("s1")).toEqual([QUIZ]);
    again.links.look();
    // Its engine does not listen yet.
    expect([again.waits.of("s1"), again.heard]).toEqual([[], []]);
    const last = start();
    last.listen();
    last.links.look();
    expect(last.heard).toEqual(["s1: QUIZ-1 of Apps"]);
    expect(JSON.parse(readFileSync(join(folder, "shops.json"), "utf8"))).toEqual({ waits: {} });
  });

  it("says when the task was dropped or its group is gone, and holds on", () => {
    const { start, set, state } = world();
    const { links, waits, heard, listen } = start();
    listen();
    waits.add("s1", QUIZ);
    waits.add("s2", { id: "apps:q2", name: "QUIZ-2 of Apps" });
    set("apps", "q1", { status: "dropped" });
    links.look();
    links.look();
    expect(heard).toEqual(["s1: QUIZ-1 of Apps, It was dropped."]);
    expect(waits.of("s1")).toEqual([{ ...QUIZ, gone: "It was dropped." }]);
    const all = state.groups;
    // Not known, or its engine does not run: that is not gone.
    state.groups = undefined;
    links.look();
    state.groups = all?.map((group) => (group.id === "apps" ? { ...group, engine: undefined } : group));
    links.look();
    expect(heard).toHaveLength(1);
    state.groups = all?.filter(({ id }) => id !== "apps");
    links.look();
    expect(heard.slice(1)).toEqual(["s1: QUIZ-1 of Apps, The group Apps is not there any more.", "s2: QUIZ-2 of Apps, The group Apps is not there any more."]);
    expect(waits.remove("s2", "apps:q2")).toBe(true);
    expect(waits.remove("s2", "apps:q2")).toBe(false);
    expect(waits.of("s2")).toEqual([]);
  });

  it("refuses a circle, also over links inside a group, and a task that is closed", () => {
    const { start, set } = world();
    const { waits, other } = start();
    expect(waits.add("s1", QUIZ)).toBeUndefined();
    expect(other.add("q1", { id: "shops:s1", name: "SHOP-1 of Shops" })).toContain("neither would ever start");
    set("shops", "s2", { waitsFor: ["s1"] });
    expect(other.add("q1", { id: "shops:s2", name: "SHOP-2 of Shops" })).toContain("neither would ever start");
    expect(other.add("q2", { id: "shops:s2", name: "SHOP-2 of Shops" })).toBeUndefined();
    set("apps", "q2", { status: "done" });
    expect(waits.add("s1", { id: "apps:q2", name: "QUIZ-2 of Apps" })).toContain("is done already");
    set("apps", "q2", { status: "dropped" });
    expect(waits.add("s1", { id: "apps:q2", name: "QUIZ-2 of Apps" })).toContain("was dropped");
  });

  it("forgets the links of a task that closed itself", () => {
    const { start, set } = world();
    const { links, waits, heard, listen } = start();
    listen();
    waits.add("s1", QUIZ);
    set("shops", "s1", { status: "dropped" });
    links.look();
    set("apps", "q1", { status: "done" });
    links.look();
    expect([waits.of("s1"), heard]).toEqual([[], []]);
  });
});
