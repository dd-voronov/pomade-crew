import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GroupProject } from "../../groups/api.ts";
import { engineName, groupProjects } from "./projects.ts";

type Repo = { id: string; name: string; path: string; kind: "project" | "personal" | "folder"; delivery: string; rigor?: string };

let workspace = "";
beforeEach(() => void (workspace = mkdtempSync(join(tmpdir(), "crew-engine-projects-"))));
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const project = (id: string, name: string, root = `Projects/${id}`): GroupProject => ({ id, name, root });

/** The engine's own rules for its list, as `inf:repos:…` has them, over folders that are there. */
function world(first: readonly GroupProject[]) {
  let projects = first;
  const repos: Repo[] = [{ id: "own", name: "personal-workspace", path: "/own", kind: "personal", delivery: "local-only" }];
  const busy = new Set<string>();
  const withoutGit = new Set<string>();
  const requests: string[] = [];
  const said: string[] = [];
  /** `gh`'s sign-in on this Mac, and the engine's own. */
  const gh = { problem: undefined as string | undefined, signIns: [] as { host: string }[], asked: 0 };
  let made = 0;
  const pathOf = (id: string): string => join(workspace, `Projects/${id}`);
  for (const { root } of first) mkdirSync(join(workspace, root), { recursive: true });
  const ask = async (request: string, args: readonly unknown[]): Promise<unknown> => {
    if (request === "inf:forges:list") return { signIns: [...gh.signIns] };
    if (request === "inf:forges:sign-in-cli") {
      gh.asked += 1;
      if (gh.problem !== undefined) return { ok: false, problem: gh.problem, host: args[0] };
      gh.signIns.push({ host: String(args[0]) });
      return { ok: true, host: args[0] };
    }
    if (request !== "inf:repos:list" && request !== "inf:repos:removal") requests.push([request.replace("inf:repos:", ""), ...args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg)))].join(" "));
    await Promise.resolve();
    const repo = repos.find(({ id }) => id === args[0]);
    switch (request) {
      case "inf:repos:list":
        return repos.map((each) => ({ ...each }));
      case "inf:repos:removal":
        return { tasks: busy.has(String(args[0])) ? [{}] : [] };
      case "inf:repos:setup": {
        const { path, name } = args[0] as { path: string; name: string };
        const next: Repo = { id: `r${++made}`, name, path, kind: withoutGit.has(path) ? "folder" : "project", delivery: "direct-pr" };
        repos.push(next);
        return { repo: { ...next }, created: true };
      }
      case "inf:repos:configure": {
        const changes = args[1] as Partial<Repo>;
        if (!repo) throw new Error("Unknown");
        if (repos.some((other) => other !== repo && other.name === changes.name)) throw new Error("That name is taken.");
        return { ...Object.assign(repo, changes) };
      }
      case "inf:repos:remove":
        if (busy.has(String(args[0]))) throw new Error("busy");
        return void repos.splice(repos.findIndex(({ id }) => id === args[0]), 1);
      default:
        throw new Error(request);
    }
  };
  const start = () => {
    const list = groupProjects({
      workspace,
      file: join(workspace, "data/crew-projects.json"),
      projects: () => projects,
      groupOf: (id) => (id === "shop" ? "Shops" : undefined),
      withoutGit: (path) => Promise.resolve(withoutGit.has(path) ? "It has no repository." : undefined),
      say: (words) => void said.push(words),
      retryMs: 20,
      lookMs: 20,
    });
    list.attach({ ask });
    return list;
  };
  return {
    start,
    gh,
    pathOf,
    busy,
    withoutGit,
    requests,
    said,
    set: (next: readonly GroupProject[]) => void (projects = next),
    own: () => repos.filter(({ kind }) => kind !== "personal").map(({ id, name, path, kind }) => ({ id, name, path, kind })),
    settings: (id: string) => repos.find((repo) => repo.id === id),
  };
}

describe("the engine's projects", () => {
  it("are those of the group, by their Pomade names, with the settings of their own `.crew/`", async () => {
    const at = world([project("quiz", "Quiz Lab"), project("notes", "Notes")]);
    at.withoutGit.add(at.pathOf("notes"));
    mkdirSync(join(at.pathOf("quiz"), ".crew"));
    writeFileSync(join(at.pathOf("quiz"), ".crew/settings.json"), '{"delivery":"direct-pr","rigor":"reviewed"}');
    const list = at.start();
    await list.settle();
    expect(at.own()).toEqual([
      { id: "r1", name: "Quiz-Lab", path: at.pathOf("quiz"), kind: "project" },
      { id: "r2", name: "Notes", path: at.pathOf("notes"), kind: "folder" },
    ]);
    expect(at.settings("r1")).toMatchObject({ delivery: "direct-pr", rigor: "reviewed" });
    expect(list.has(at.pathOf("quiz"))).toBe(true);
    const asked = at.requests.length;
    await list.settle();
    await at.start().settle();
    expect(at.requests).toHaveLength(asked);
    expect(at.said).toEqual([]);
  });

  it("have one delivery and rigor with the crew in terminals: whichever side changes one, the other has it", async () => {
    const at = world([project("quiz", "Quiz")]);
    const file = join(at.pathOf("quiz"), ".crew/settings.json");
    const inFile = (): unknown => JSON.parse(readFileSync(file, "utf8"));
    mkdirSync(join(at.pathOf("quiz"), ".crew"));
    writeFileSync(file, '{"delivery":"local-only","rigor":"quick","worktreeSetup":"npm ci"}');
    const list = at.start();
    await list.settle();
    expect(at.settings("r1")).toMatchObject({ delivery: "local-only", rigor: "quick" });
    // In the engine, by the Group Leader or in its settings.
    Object.assign(at.settings("r1") ?? {}, { rigor: "reviewed" });
    await list.settle();
    expect(inFile()).toEqual({ delivery: "local-only", rigor: "reviewed", worktreeSetup: "npm ci" });
    // In the file, by hand or by a Group Leader in a terminal while this way was off.
    writeFileSync(file, '{"delivery":"direct-pr","rigor":"reviewed","worktreeSetup":"npm ci"}');
    await vi.waitFor(() => expect(at.settings("r1")).toMatchObject({ delivery: "direct-pr", rigor: "reviewed" }));
    list.stop();
    // Both changed: the file's.
    Object.assign(at.settings("r1") ?? {}, { rigor: "quick" });
    writeFileSync(file, '{"delivery":"direct-pr","rigor":"standard"}');
    const next = at.start();
    await next.settle();
    expect(at.settings("r1")).toMatchObject({ rigor: "standard" });
    // One the terminals do not have stays the engine's own, said once.
    Object.assign(at.settings("r1") ?? {}, { delivery: "queue-pr" });
    await next.settle();
    await next.settle();
    expect(at.settings("r1")).toMatchObject({ delivery: "queue-pr" });
    expect(inFile()).toEqual({ delivery: "direct-pr", rigor: "standard" });
    expect(at.said).toEqual([expect.stringContaining("queue-pr")]);
    next.stop();
  });

  it("follow a new name and a moved folder, and keep who they are", async () => {
    const at = world([project("quiz", "Quiz")]);
    await at.start().settle();
    mkdirSync(join(workspace, "Apps/quiz"), { recursive: true });
    at.set([project("quiz", "Riddles", "Apps/quiz")]);
    const list = at.start();
    expect(list.closed(at.pathOf("quiz"))).toContain("Its folder is Apps/quiz now");
    at.busy.add("r1");
    await list.settle();
    expect(at.own()).toMatchObject([{ id: "r1", name: "Quiz", path: at.pathOf("quiz") }]);
    at.busy.clear();
    await vi.waitFor(() => expect(at.own()).toMatchObject([{ id: "r1", name: "Riddles", path: join(workspace, "Apps/quiz") }]));
    list.stop();
  });

  it("let one that left finish its tasks, with nothing new, and then take it off", async () => {
    const at = world([project("quiz", "Quiz"), project("shop", "Shop"), project("old", "Old")]);
    const list = at.start();
    await list.settle();
    at.busy.add("r2");
    at.busy.add("r3");
    at.set([project("quiz", "Quiz")]);
    expect(list.closed(at.pathOf("quiz"))).toBeUndefined();
    expect(list.closed(at.pathOf("shop"))).toContain("moved it to the group Shops");
    expect(list.closed(at.pathOf("old"))).toContain("not among your group's projects");
    await list.settle();
    expect(at.own().map(({ id }) => id)).toEqual(["r1", "r2", "r3"]);
    at.busy.clear();
    await vi.waitFor(() => expect(at.own().map(({ id }) => id)).toEqual(["r1"]));
    await vi.waitFor(() => expect(Object.keys((JSON.parse(readFileSync(join(workspace, "data/crew-projects.json"), "utf8")) as { projects: object }).projects)).toEqual(["quiz"]));
    expect(at.said).toEqual([]);
    list.stop();
  });

  it("change their kind when a folder gets a repository, once no task is there", async () => {
    const at = world([project("notes", "Notes")]);
    at.withoutGit.add(at.pathOf("notes"));
    const list = at.start();
    await list.settle();
    at.withoutGit.clear();
    await list.settle();
    expect(at.own()).toMatchObject([{ id: "r2", kind: "project", name: "Notes" }]);
  });

  it("give two alike names their own, and a name with no letter of the engine's its folder's", async () => {
    const at = world([project("one", "Quiz"), project("two", "Other")]);
    const list = at.start();
    await list.settle();
    at.set([project("one", "Quiz"), project("two", "Quiz!")]);
    await list.settle();
    expect(at.own().map(({ name }) => name)).toEqual(["Quiz", "Quiz-2"]);
    expect(engineName({ name: "Рецепты", root: "Projects/recipes" })).toBe("recipes");
    expect(engineName({ name: "..", root: "Проекты" })).toBe("project");
  });

  it("wait for a folder that is not there, said once, and hold up no other", async () => {
    const at = world([project("quiz", "Quiz")]);
    at.set([project("late", "Late"), project("quiz", "Quiz")]);
    const list = at.start();
    await list.settle();
    expect(at.own()).toMatchObject([{ name: "Quiz" }]);
    await list.settle();
    expect(at.said).toEqual(["Late is not in step with Pomade yet: its folder Projects/late is not there"]);
    mkdirSync(at.pathOf("late"));
    await vi.waitFor(() => expect(at.own().map(({ name }) => name)).toEqual(["Quiz", "Late"]));
    list.stop();
  });

  it("find a project a stop left out of Crew's file, and give settings that could not be read later", async () => {
    const at = world([project("quiz", "Quiz")]);
    mkdirSync(join(at.pathOf("quiz"), ".crew"));
    writeFileSync(join(at.pathOf("quiz"), ".crew/settings.json"), "{");
    const list = at.start();
    await list.settle();
    list.stop();
    expect(at.own()).toHaveLength(1);
    expect(at.settings("r1")?.delivery).toBe("direct-pr");
    rmSync(join(workspace, "data"), { recursive: true });
    writeFileSync(join(at.pathOf("quiz"), ".crew/settings.json"), "{}");
    await at.start().settle();
    expect(at.own()).toHaveLength(1);
    expect(at.settings("r1")).toMatchObject({ delivery: "local-only", rigor: "standard" });
  });

  it("have the sign-in `gh` has once one of them lands through GitHub, also when `gh` gets it later", async () => {
    const at = world([project("quiz", "Quiz")]);
    const list = at.start();
    await list.settle();
    expect(at.gh.asked).toBe(0);
    at.gh.problem = "none";
    mkdirSync(join(at.pathOf("quiz"), ".crew"), { recursive: true });
    writeFileSync(join(at.pathOf("quiz"), ".crew/settings.json"), '{"delivery":"direct-pr"}');
    await vi.waitFor(() => expect(at.gh.asked).toBeGreaterThan(1));
    expect(at.said).toEqual(["no pull request can be opened yet: `gh` is not signed in on this Mac; `gh auth login` does it"]);
    at.gh.problem = undefined;
    await vi.waitFor(() => expect(at.gh.signIns).toEqual([{ host: "github.com" }]));
    const { asked } = at.gh;
    await list.settle();
    expect(at.gh.asked).toBe(asked);
    list.stop();
  });
});
