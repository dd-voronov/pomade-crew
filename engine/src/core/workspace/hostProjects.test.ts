/**
 * Projects where the host keeps the list (`HostProjects`): the first mate's
 * card asks for a project of the host's, the press makes it there once, over a
 * stop of the app too, and no action of the first mate's changes the list here.
 */

import { existsSync, mkdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { Card } from "@shared/cards";
import type { RepoPolicyPatch, RepoSetupSpec } from "@shared/repos";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import type { CoreDispatch } from "../dispatcher";
import { openInMemoryDatabase } from "../storage/db";
import { git } from "./git";
import {
  type HostProjectAsk,
  type HostProjects,
  hostedLine,
  hostedRefusal,
  type SetupPress,
} from "./hostProjects";
import { type ProjectSetupFacts, ProjectSetups } from "./projectSetups";
import { RepoRegistry } from "./repoRegistry";

// This file chains real git and is not about the utility-QoS clamp, so what
// the product spawns runs at this run's own priority (tests/helpers/unclampedQos.ts).
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

const SETUP = "Propose a folder of the workspace.";
const FIXED = "Projects are changed in the host.";

beforeEach(() => {
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null");
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
});
afterEach(() => vi.unstubAllEnvs());

/** A host over a folder of projects. What it makes is on the core's list before it answers. */
function world() {
  const root = scratchDir("crew-host-projects-");
  const presses = new Set<SetupPress>();
  const created: HostProjectAsk[] = [];
  let refusal: string | undefined;
  let notReady: string | undefined;
  const host: HostProjects = {
    check: async (ask) => {
      const path = resolve(root, ask.path);
      if (basename(path) === "taken") throw new Error("Another project has that folder.");
      const isNew = !existsSync(path);
      const hasGit = ask.git ?? isNew;
      return {
        path,
        name: ask.name ?? basename(path),
        isNew,
        git: hasGit,
        hasGit,
        proposed: { delivery: "local-only", rigor: "reviewed" },
        facts: { folder: ask.path, git: hasGit ? "A new repository" : "None" },
      };
    },
    create: async (ask) => {
      created.push(ask);
      if (refusal) throw new Error(refusal);
      mkdirSync(ask.path, { recursive: true });
      if (ask.git !== false) await git(ask.path, ["init", "-q", "-b", "main"]);
      await registry.setup({ kind: "adopt", path: ask.path, name: ask.name });
      return notReady;
    },
    pressed: (press) => {
      presses.add(press);
      return () => presses.delete(press);
    },
    unfinished: () => [...presses],
    closed: () => undefined,
    words: { setup: SETUP, fixed: FIXED },
  };
  const registry = new RepoRegistry(openInMemoryDatabase(), join(root, "fleet"), {
    hostProjects: host,
  });
  const cards: Omit<Card, "author" | "priority" | "status" | "createdAt">[] = [];
  const told: ProjectSetupFacts[] = [];
  const requests: string[] = [];
  const dispatch = (async (request: string, args: unknown[]) => {
    requests.push(request);
    if (request === "inf:repos:setup") return registry.setup(args[0] as RepoSetupSpec);
    return registry.configure(args[0] as string, args[1] as RepoPolicyPatch);
  }) as unknown as CoreDispatch;
  const start = () => {
    const setups = new ProjectSetups({
      repos: registry,
      devices: () => [],
      raiseCard: (card) => cards.push(card),
      tell: (facts) => told.push(facts),
      broadcast: () => undefined,
    });
    setups.bindDispatch(dispatch);
    return setups;
  };
  const addArg = () => {
    const effect = cards.at(-1)?.actions.find(({ id }) => id === "add")?.effect;
    return effect?.kind === "host" ? effect.arg : undefined;
  };
  return {
    root,
    registry,
    cards,
    told,
    requests,
    created,
    presses,
    start,
    addArg,
    refuse: (words: string | undefined) => {
      refusal = words;
    },
    leaveUnready: (words: string) => {
      notReady = words;
    },
  };
}

describe("a project where the host keeps the list", () => {
  it("is asked for on a card with the host's words, and made there at the press", async () => {
    const at = world();
    const setups = at.start();
    await setups.propose({ kind: "adopt", path: "quizlab", name: "Quiz Lab", work: "a quiz page" });
    const body = at.cards[0]?.body ?? "";
    expect(body).toContain("quizlab");
    expect(body).toContain("A new repository");
    expect(body).not.toContain("runs_on");
    expect(at.created).toEqual([]);
    expect(existsSync(join(at.root, "quizlab"))).toBe(false);

    await setups.add(at.addArg());
    expect(at.created).toMatchObject([
      { path: join(at.root, "quizlab"), name: "Quiz Lab", git: true, isNew: true },
    ]);
    const [repo] = at.registry.list();
    expect(repo).toMatchObject({
      name: "Quiz-Lab",
      path: join(at.root, "quizlab"),
      delivery: "local-only",
      rigor: "reviewed",
    });
    expect(at.told).toMatchObject([{ outcome: "added", repoId: repo?.id, work: "a quiz page" }]);
    expect(at.presses.size).toBe(0);
  });

  it("runs a project with an address on this computer, also when it gets one later", async () => {
    const { registry, root } = world();
    const setUp = async (name: string, address: string | undefined) => {
      const path = join(root, name);
      mkdirSync(path, { recursive: true });
      await git(path, ["init", "-q", "-b", "main"]);
      if (address) await git(path, ["remote", "add", "origin", address]);
      return { path, repo: (await registry.setup({ kind: "adopt", path, name })).repo };
    };
    const one = await setUp("one", "https://example.com/one.git");
    expect(one.repo.origin).toBe("https://example.com/one.git");
    expect(one.repo.runsOn).toBeNull();
    const two = await setUp("two", undefined);
    const later = await registry.configure(two.repo.id, { origin: "https://example.com/two.git" });
    expect(later.origin).toBe("https://example.com/two.git");
    expect(later.runsOn).toBeNull();
  });

  it("offers no settings for a folder that stays without git", async () => {
    const at = world();
    mkdirSync(join(at.root, "recipes"));
    await at.start().propose({ kind: "adopt", path: "recipes", git: false });
    expect(at.cards[0]?.body).toContain("None");
    expect(at.cards[0]?.body).not.toContain('type="radio"');
  });

  it("refuses what the host refuses, and a clone or a bare name in the host's words", async () => {
    const at = world();
    const setups = at.start();
    await expect(setups.propose({ kind: "adopt", path: "taken" })).rejects.toThrow(
      "Another project has that folder.",
    );
    await expect(setups.propose({ kind: "init", name: "quizlab" })).rejects.toThrow(SETUP);
    await expect(
      setups.propose({
        kind: "batch",
        projects: [
          { kind: "adopt", path: "one" },
          { kind: "clone", origin: "https://example.com/two.git" },
        ],
      }),
    ).rejects.toThrow(SETUP);
    expect(at.cards).toEqual([]);
  });

  it("makes each ticked project of a batch", async () => {
    const at = world();
    const setups = at.start();
    await setups.propose({
      kind: "batch",
      projects: [
        { kind: "adopt", path: "one" },
        { kind: "adopt", path: "two" },
      ],
    });
    await setups.add(at.addArg());
    expect(at.registry.list().map(({ name }) => name)).toEqual(["one", "two"]);
    expect(at.told).toMatchObject([{ rows: [{ outcome: "added" }, { outcome: "added" }] }]);
  });

  it("tells the first mate why the host made none", async () => {
    const at = world();
    const setups = at.start();
    await setups.propose({ kind: "adopt", path: "quizlab" });
    at.refuse("The disk is full.");
    await setups.add(at.addArg());
    expect(at.told).toMatchObject([{ outcome: "failed", reason: "The disk is full." }]);
    expect(at.presses.size).toBe(0);
  });

  it("tells the first mate what of the project is not ready", async () => {
    const at = world();
    const setups = at.start();
    await setups.propose({ kind: "adopt", path: "quizlab" });
    at.leaveUnready("It has no first commit.");
    await setups.add(at.addArg());
    expect(at.told).toMatchObject([{ outcome: "added", reason: "It has no first commit." }]);
  });

  it("goes on at the next start with a press a stop cut short", async () => {
    const at = world();
    await at.start().propose({ kind: "adopt", path: "quizlab" });
    at.presses.add({ arg: at.addArg() ?? "", answers: [{ name: "care", values: ["quick"], changed: true }] });
    at.start();
    await vi.waitFor(() => expect(at.told).toMatchObject([{ outcome: "added" }]));
    expect(at.registry.list()).toMatchObject([{ name: "quizlab", rigor: "quick" }]);
  });

  it("has the host's words for the actions that would change the list", () => {
    const host = { words: { setup: SETUP, fixed: FIXED } } as HostProjects;
    expect(hostedLine(host, "project-setup", "own")).toBe(SETUP);
    expect(hostedLine(host, "project-remove", "own")).toBe(FIXED);
    expect(hostedLine(host, "project-settings", "own")).toBe(`own ${FIXED}`);
    expect(hostedLine(undefined, "project-setup", "own")).toBe("own");
    expect(hostedRefusal(host, "project-remove", { repoId: "r" })).toBe(FIXED);
    expect(hostedRefusal(host, "project-settings", { changes: { name: "x" } })).toBe(FIXED);
    expect(hostedRefusal(host, "project-settings", { changes: { rigor: "quick" } })).toBe(
      undefined,
    );
    expect(hostedRefusal(undefined, "project-remove", { repoId: "r" })).toBe(undefined);
  });
});
