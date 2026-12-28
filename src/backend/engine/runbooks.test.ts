import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { JsonValue } from "pomade-kit/protocol";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LEFT_OUT } from "../../engine/leftOut.ts";
import { RUNBOOK_METHODS, type RunbookLists } from "../../engine/runbooks.ts";
import { RUNBOOK_CATALOG } from "../../process/runbooks/catalog.ts";
import { crewRunbooks, RUNBOOKS_FILE } from "./runbooks.ts";

const OWN_RUNBOOKS = "Agents/Crew-agent/runbooks";
const BUILT_IN = fileURLToPath(new URL("../../../engine/resources/runbooks", import.meta.url));

let workspace: string;
beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "crew-runbooks-"));
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

function world() {
  const changed = vi.fn();
  const say = vi.fn();
  const own: { id: string; name: string; description: string; source: string; path?: string; error?: string }[] = [];
  const at = { runs: true };
  const runbooks = crewRunbooks({
    workspace,
    ownFolder: OWN_RUNBOOKS,
    builtIn: BUILT_IN,
    changed,
    say,
    // As the engine answers: its test is `engine/src/core/runbooks/hostRunbooks.test.ts`.
    ask: (request, args) => {
      if (!at.runs) return undefined;
      const [id, on] = args as [string, boolean];
      try {
        if (request === "inf:settings:runbooks:set") engine.save({ ...engine.states(), [id]: on });
      } catch (error) {
        return Promise.reject(error as Error);
      }
      const states = engine.states();
      const builtIn = RUNBOOK_CATALOG.filter((each) => !LEFT_OUT.runbooks.includes(each.id)).map((each) => ({ id: each.id, name: `Engine's ${each.name}`, description: "", source: "builtin", enabled: states[each.id] ?? each.state !== "off" }));
      return Promise.resolve([...builtIn, ...own.map((each) => ({ ...each, enabled: states[each.id] ?? true }))]);
    },
  });
  const engine = runbooks.forEngine();
  const ask = async (method: keyof typeof RUNBOOK_METHODS, params: JsonValue = null) => (await runbooks.handlers[RUNBOOK_METHODS[method]]?.(params)) as unknown;
  return { ask, lists: () => ask("list") as Promise<RunbookLists>, runbooks, engine, changed, say, own, at };
}

it("lists the built-in ones with their switches, and apart those that are not in Crew yet", async () => {
  const { builtIn, notYet, own } = await world().lists();
  expect(builtIn).toHaveLength(12);
  expect(builtIn.filter(({ on }) => on).map(({ id }) => id)).toEqual(["sequences", "delivery", "testing", "care", "naming", "programs", "casual-projects", "outside-work-items"]);
  expect(builtIn[0]).toEqual({ id: "sequences", name: "Common workflows", description: "How the Group Leader approaches planning, building, fixing and research.", on: true });
  expect(notYet.map(({ id }) => id)).toEqual(["lessons", "batches", "computer-cleanup", "bring-secrets", "from-firstmate", "feedback"]);
  expect(notYet.find(({ id }) => id === "batches")).toMatchObject({ locked: "Left for a later version.", hasText: true });
  expect(own).toEqual([]);
});

it("each one the engines are not offered stands under those that are not in Crew yet", async () => {
  const { notYet } = await world().lists();
  expect(LEFT_OUT.runbooks.filter((id) => !notYet.some((each) => each.id === id))).toEqual([]);
});

it("a switch holds for every group and over a restart, and the screens hear of it", async () => {
  const { ask, runbooks, engine, changed } = world();
  const [mine, others] = [vi.fn(), vi.fn()];
  engine.onChange(mine);
  const another = runbooks.forEngine();
  another.onChange(others);
  expect(((await ask("set", { id: "testing", on: false })) as RunbookLists).builtIn.find(({ id }) => id === "testing")?.on).toBe(false);
  expect(another.states()).toMatchObject({ testing: false, lessons: false });
  expect([mine, others, changed].map((heard) => heard.mock.calls.length)).toEqual([0, 1, 1]);
  expect(JSON.parse(readFileSync(join(workspace, RUNBOOKS_FILE), "utf8"))).toEqual({ testing: false });
  expect(world().engine.states()).toMatchObject({ testing: false });
});

it("a locked one stays off, whoever asks", async () => {
  const { ask, engine, changed } = world();
  await expect(ask("set", { id: "lessons", on: true })).rejects.toThrow("Lessons is not in Crew yet: its switch stays off.");
  expect(engine.states().lessons).toBe(false);
  expect(changed).not.toHaveBeenCalled();
  expect(existsSync(join(workspace, RUNBOOKS_FILE))).toBe(false);
});

it("a file that cannot be read leaves each as it starts, and is said", async () => {
  mkdirSync(dirname(join(workspace, RUNBOOKS_FILE)), { recursive: true });
  writeFileSync(join(workspace, RUNBOOKS_FILE), "[");
  const { lists, say } = world();
  expect((await lists()).builtIn.filter(({ on }) => on)).toHaveLength(8);
  expect(say).toHaveBeenCalledTimes(1);
});

it("without an engine there is no list, and no switch turns", async () => {
  const { ask, at } = world();
  at.runs = false;
  expect(await ask("list")).toBeNull();
  await expect(ask("set", { id: "testing", on: false })).rejects.toThrow("No group's engine runs now.");
});

it("gives each text that Crew has as one page, with no mark of the engine's own", async () => {
  const { ask, lists } = world();
  const { builtIn, notYet } = await lists();
  for (const { id, name } of [...builtIn, ...notYet.filter(({ hasText }) => hasText)]) {
    const { path } = (await ask("text", { id })) as { path: string };
    expect(path).toBe(`Apps/pomade-crew/engine/.pomade/runbooks/${id}/${name}.md`);
    const text = readFileSync(join(workspace, path), "utf8");
    expect(text.startsWith(`# ${name}\n\n`), id).toBe(true);
    expect(text, id).not.toMatch(/\{\{tool:/);
    // The texts are the agents' own, and the page says once whom they mean.
    expect(text.includes("In them the Group Leader is called the first mate"), id).toBe(/first mate/i.test(text));
    // When the Group Leader reads its part is told to it alone, from the file itself.
    const { firstmateWhen } = JSON.parse(readFileSync(join(BUILT_IN, id, "runbook.json"), "utf8")) as { firstmateWhen?: string };
    if (firstmateWhen !== undefined) expect(text, id).not.toContain(firstmateWhen);
    expect(text.length, id).toBeGreaterThan(400);
  }
  await expect(ask("text", { id: "feedback" })).rejects.toThrow("There is no text of a runbook feedback.");
  await expect(ask("text", { id: "../../secret" })).rejects.toThrow("There is no text");
});

it("shows the Owner's own with why one cannot be read, and gives their text, but nothing outside their folder", async () => {
  const { ask, lists, own } = world();
  expect(await ask("folder")).toEqual({ path: OWN_RUNBOOKS });
  const folder = join(workspace, OWN_RUNBOOKS, "phone");
  mkdirSync(folder);
  const manifest = { id: "phone", name: "Phone/testing", description: "On a phone.", crew: { file: "crew.md", when: { care: ["quick", "standard"] } } };
  writeFileSync(join(folder, "runbook.json"), JSON.stringify(manifest));
  writeFileSync(join(folder, "crew.md"), "# Phones\n\nTest on one.\n");
  own.push({ id: "phone", name: "Phone testing", description: "On a phone.", source: "personal", path: folder }, { id: "unreadable:x", name: "x", description: "", source: "personal", error: "Check runbook.json." });
  expect((await lists()).own).toEqual([
    { id: "phone", name: "Phone testing", description: "On a phone.", on: true },
    { id: "unreadable:x", name: "x", description: "", on: true, error: "Check runbook.json." },
  ]);
  const { path } = (await ask("text", { id: "phone" })) as { path: string };
  expect(path.endsWith("/phone/Phone-testing.md")).toBe(true);
  expect(readFileSync(join(workspace, path), "utf8")).toBe("# Phone/testing\n\nOn a phone.\n\n## Crewmates on a task with rigor: quick, standard\n\n### Phones\n\nTest on one.\n");
  writeFileSync(join(workspace, "secret.md"), "secret");
  writeFileSync(join(folder, "runbook.json"), JSON.stringify({ ...manifest, crew: { file: "../../../../secret.md" } }));
  await expect(ask("text", { id: "phone" })).rejects.toThrow("lies outside the runbook's folder");
});
