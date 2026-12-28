import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProjectCreateParams } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GroupProject } from "../../groups/api.ts";
import { engineNewProjects } from "./newProjects.ts";

let workspace = "";
beforeEach(() => void (workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-engine-new-")))));
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

const QUIZ: GroupProject = { id: "p-quiz", name: "Quiz", root: "Projects/quiz" };

function world() {
  mkdirSync(join(workspace, QUIZ.root), { recursive: true });
  const projects = [QUIZ];
  const asked: ProjectCreateParams[] = [];
  const said: string[] = [];
  const own = new Set([join(workspace, QUIZ.root)]);
  const tracked = new Set<string>();
  const inEngine = new Set<string>();
  const expected = new Map<string, object>();
  let isAway = false;
  /** What Pomade answers in place of making it, the first first. */
  const answers: (() => unknown)[] = [];
  const make = ({ name, folder }: ProjectCreateParams): void => {
    const root = "new" in folder ? folder.new : folder.existing;
    mkdirSync(join(workspace, root), { recursive: true });
    projects.push({ id: `p-${name}`, name, root });
  };
  const pomade = {
    project: {
      create: (params: ProjectCreateParams) => {
        asked.push(params);
        const answer = answers.shift();
        if (answer) return Promise.resolve().then(answer);
        make(params);
        return Promise.resolve({ project: {} });
      },
    },
  } as unknown as { project: Pick<HostClient["project"], "create"> };
  const start = () =>
    engineNewProjects({
      workspace,
      groupId: "g-quiz",
      file: join(workspace, "data/presses.json"),
      git: { repoProblem: (folder) => Promise.resolve(own.has(folder) ? undefined : "none"), trackedBy: (folder) => Promise.resolve(tracked.has(folder) ? "workspace" : undefined) },
      host: () => (isAway ? undefined : pomade),
      list: () => Promise.resolve({ groups: [{ id: "g-quiz", name: "Quiz", projects: [...projects] }], ungrouped: [{ id: "ws", name: "Workspace", root: "" }] }),
      follow: () => {
        for (const { root } of projects) inEngine.add(join(workspace, root));
        return Promise.resolve();
      },
      engine: { expect: (path, place) => void expected.set(path, place), has: (path) => inEngine.has(path) },
      say: (words) => void said.push(words),
      retryMs: 5,
    });
  return { start, asked, answers, make, own, tracked, inEngine, expected, said, projects, setAway: (away: boolean) => void (isAway = away) };
}

describe("a project the Group Leader asks for", () => {
  it("is looked at and not made: a new folder gets a repository, one that is there none", async () => {
    const at = world();
    const { check } = at.start();
    const made = await check({ path: "Projects/shop", name: "Shop" });
    expect(made).toMatchObject({ path: join(workspace, "Projects/shop"), name: "Shop", isNew: true, git: true, hasGit: true, proposed: { delivery: "local-only", rigor: "standard" } });
    expect(made.facts.folder).toBe("Projects/shop, a new folder");
    expect((await check({ path: "Projects/shop", git: false })).hasGit).toBe(false);

    const recipes = join(workspace, "Projects/recipes");
    mkdirSync(join(recipes, ".crew"), { recursive: true });
    writeFileSync(join(recipes, ".crew/settings.json"), '{"rigor":"quick"}');
    expect(await check({ path: recipes })).toMatchObject({ path: recipes, name: "recipes", isNew: false, git: false, hasGit: false, proposed: { rigor: "quick" } });
    at.own.add(recipes);
    expect(await check({ path: recipes, git: true })).toMatchObject({ git: false, hasGit: true });
    expect(at.asked).toEqual([]);
    expect(existsSync(join(workspace, "Projects/shop"))).toBe(false);
  });

  it("is refused with the reason: outside, taken, Pomade's own, a home path, a part of a repository", async () => {
    const at = world();
    const { check } = at.start();
    const tracked = join(workspace, "Projects/tools");
    mkdirSync(tracked);
    at.tracked.add(tracked);
    for (const [ask, words] of [
      [{ path: "../elsewhere" }, "not inside the workspace"],
      [{ path: "/elsewhere/quiz" }, "not inside the workspace"],
      [{ path: "~/quiz" }, "~"],
      [{ path: ".pomade/quiz" }, "Pomade's own folder"],
      [{ path: workspace }, "Name a folder in it"],
      [{ path: "Projects/quiz", name: "Another" }, "work in the project there is"],
      [{ path: "Projects/new", name: "quiz" }, "work in the project there is"],
      [{ path: "Projects/new", name: "a\nb" }, "cannot be seen"],
      [{ path: "Projects/tools", git: true }, "part of the repository workspace"],
    ] as const)
      await expect(check(ask), ask.path).rejects.toThrow(words);
  });

  it("is made by Pomade in the group, just as the card said, and in the engine's list by then", async () => {
    const at = world();
    const { create } = at.start();
    const path = join(workspace, "Projects/shop");
    expect(await create({ path, name: "Shop", git: true, isNew: true, key: "SHP" })).toBeUndefined();
    expect(at.asked).toEqual([{ name: "Shop", groupId: "g-quiz", folder: { new: "Projects/shop", git: true } }]);
    expect(at.expected.get(path)).toMatchObject({ key: "SHP" });
    expect(at.inEngine.has(path)).toBe(true);

    await create({ path, name: "Shop", git: true, isNew: true });
    expect(at.asked).toHaveLength(1);
  });

  it("is refused by Pomade when a folder came to where the card said a new one", async () => {
    const at = world();
    mkdirSync(join(workspace, "Projects/shop"));
    at.answers.push(() => Promise.reject(new HostError("already-exists", "Projects/shop is there already")));
    await expect(at.start().create({ path: join(workspace, "Projects/shop"), name: "Shop", git: true, isNew: true })).rejects.toThrow("Projects/shop is there already.");
    expect(at.asked).toMatchObject([{ folder: { new: "Projects/shop" } }]);
  });

  it("tells what git said when the repository is not ready", async () => {
    const at = world();
    at.answers.push(() => {
      at.make({ name: "Shop", groupId: "g-quiz", folder: { new: "Projects/shop" } });
      return { project: {}, gitProblem: "no identity" };
    });
    expect(await at.start().create({ path: join(workspace, "Projects/shop"), name: "Shop", isNew: true })).toBe("Its git repository is not ready: no identity");
  });

  it("waits while Pomade is away or not ready, and looks before it asks again after an answer nobody heard", async () => {
    const at = world();
    at.setAway(true);
    at.answers.push(
      () => Promise.reject(new HostError("not-ready", "starting")),
      () => {
        at.make({ name: "Shop", groupId: "g-quiz", folder: { new: "Projects/shop" } });
        throw new Error("the connection closed");
      },
    );
    const created = at.start().create({ path: join(workspace, "Projects/shop"), name: "Shop", git: true, isNew: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(at.asked).toEqual([]);
    at.setAway(false);
    await created;
    expect(at.asked).toHaveLength(2);
    expect(at.projects).toHaveLength(2);
  });

  it("keeps a press until it was heard, over a stop too, which fails nothing", async () => {
    const at = world();
    const first = at.start();
    const press = { arg: "{}", answers: [{ name: "care", values: ["quick"], changed: true }] };
    const heard = first.pressed(press);
    at.setAway(true);
    const settled = vi.fn();
    first.create({ path: join(workspace, "Projects/shop"), name: "Shop", isNew: true }).then(settled, settled);
    first.stop();
    heard();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(settled).not.toHaveBeenCalled();

    const second = at.start();
    expect(second.unfinished()).toEqual([press]);
    second.pressed(press)();
    expect(second.unfinished()).toEqual([]);
    expect(at.start().unfinished()).toEqual([]);
  });
});
