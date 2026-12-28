// The settings a Group Leader changes when the Owner asks: on whose word, in whose projects, and what is written.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import { type SettingsAnswer, SETTINGS_METHODS } from "../settings/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { MODEL_TABLE_KEY, modelTableOf, STARTING_TABLE } from "../tasks/models.ts";
import { rosterAgent, rosterModel } from "./agentsApp.fixture.ts";
import { mateSettings } from "./mateSettings.ts";
import { accessOf } from "./projectAccess.ts";
import { tempFolder } from "./tasks.fixture.ts";
import type { Who } from "./whoCalls.ts";

const GROUP = { id: "g-quiz", name: "Quiz", projects: [{ id: "quizlab", name: "QuizLab", root: "quizlab" }, { id: "bakery", name: "Bakery", root: "bakery" }] };
const SAID = "message:1";
const ROSTER = { agents: [rosterAgent("claude", { models: [rosterModel("opus", ["low", "medium", "high"]), rosterModel("haiku", [])] })], accounts: [] } as unknown as JsonValue;

/** QuizLab has a git repository, and Bakery has none. */
function world({ is = { is: "mate", groupId: GROUP.id }, roster = ROSTER }: { is?: Who; roster?: JsonValue } = {}) {
  const workspace = tempFolder();
  const git = { repoProblem: (folder: string) => Promise.resolve(folder.endsWith("bakery") ? "It is no git repository." : undefined) };
  const state = new Map<string, JsonValue>();
  let changes = 0;
  const handlers = mateSettings({
    workspace,
    git,
    who: () => is,
    group: () => Promise.resolve(GROUP),
    ownersWords: (_group, from) => (from === SAID ? { from: "message", message: "1" } : `There is no message "${from}".`),
    host: () => ({
      state: { get: <T extends JsonValue>(key: string) => Promise.resolve((state.get(key) ?? null) as T | null), set: (key, value) => Promise.resolve(void state.set(key, value)) },
      apps: { call: (<T,>() => (roster === null ? Promise.reject(new HostError("not-found", "It is off.")) : Promise.resolve(roster as T))) as never },
    }),
    tabs: () => Promise.resolve([] as AgentTabInfo[]),
    accessChanged: () => (changes += 1),
    say: () => {},
  });
  const call = async <Answer>(method: string, request: object): Promise<Answer> => (await handlers[method]?.({ caller: { tabId: "tab-mate", projectId: "__workspace__" }, ...request } as JsonValue, { from: APP_ID })) as Answer;
  return {
    workspace,
    state,
    changes: () => changes,
    access: async (id: string) => (await accessOf({ workspace, git }, GROUP.projects.find((each) => each.id === id) ?? { id, root: id })).access,
    read: () => call<SettingsAnswer>(SETTINGS_METHODS.read, {}),
    change: async (params: object): Promise<string> => {
      const answer = await call<CrewmateAnswer>(SETTINGS_METHODS.change, { params: { from: SAID, ...params } });
      return answer.status === "answered" ? answer.text : answer.status === "refused" ? `REFUSED ${answer.refusal}` : answer.message;
    },
    settings: () => {
      const file = join(workspace, "quizlab/.crew/settings.json");
      return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as unknown) : undefined;
    },
  };
}

describe("a project's settings", () => {
  it("are changed on the Owner's word, and say from when they hold", async () => {
    const at = world();
    expect(await at.change({ what: "project", project: "quizlab", rigor: "reviewed", delivery: "direct-pr" })).toBe("QuizLab is changed: rigor reviewed and delivery direct-pr for work that starts or is filed from now on and names none of its own.");
    expect(at.settings()).toEqual({ delivery: "direct-pr", rigor: "reviewed" });
    expect(await at.read()).toMatchObject({ projects: [{ id: "quizlab", access: "open", worksIn: "worktree", rigor: "reviewed", delivery: "direct-pr" }, { id: "bakery", access: "read-only", worksIn: "folder" }] });
  });

  it("open a folder without git, and close it", async () => {
    const at = world();
    expect(await at.change({ what: "project", project: "bakery", access: "open" })).toContain("with no branch and no undo");
    expect(await at.access("bakery")).toBe("open");
    expect(at.changes()).toBe(1);
    expect(await at.change({ what: "project", project: "Bakery", access: "read-only" })).toContain("read-only");
    expect(await at.access("bakery")).toBe("read-only");
  });

  it("have no rigor and no delivery without git", async () => {
    const at = world();
    expect(await at.change({ what: "project", project: "bakery", rigor: "quick", access: "open" })).toContain("REFUSED Nothing was changed. Bakery has no git repository of its own");
    expect(await at.access("bakery")).toBe("read-only");
    expect(existsSync(join(at.workspace, "bakery/.crew"))).toBe(false);
  });

  it("of another group's project are not the Group Leader's", async () => {
    expect(await world().change({ what: "project", project: "shop", access: "open" })).toBe('REFUSED Nothing was changed. "shop" is no project of your group. Its projects are quizlab (QuizLab), bakery (Bakery).');
  });
});

describe("the models by difficulty", () => {
  it("are changed for the level named, with an effort the model takes", async () => {
    const at = world();
    expect(await at.change({ what: "models", level: "high", model: "opus" })).toBe("The level Hard (high) now runs on Opus with the effort Medium, in every group. Crewmates at work keep their model.");
    expect(modelTableOf(at.state.get(MODEL_TABLE_KEY))).toEqual({ ...STARTING_TABLE, high: [{ model: "opus", effort: "medium" }] });
    expect(await at.change({ what: "models", level: "high", effort: "high" })).toContain("Opus with the effort High");
    expect(await at.change({ what: "models", level: "low", model: "haiku" })).toContain("now runs on Haiku, in every group");
  });

  it.each<[string, object, Parameters<typeof world>[0], string]>([
    ["a model nobody offers", { model: "gpt" }, {}, "offers the model gpt. They offer opus, haiku."],
    ["an effort it does not take", { model: "opus", effort: "max" }, {}, "Opus does not take the effort max. It takes low, medium, high."],
    ["no answer from the Agents app", { model: "opus" }, { roster: null }, "Crew cannot tell which models there are"],
  ])("are left with %s", async (_what, params, made, refusal) => {
    const at = world(made);
    expect(await at.change({ what: "models", level: "high", ...params })).toContain(refusal);
    expect(at.state.size).toBe(0);
  });
});

describe("nothing is changed", () => {
  const CHANGES = [{ what: "project", project: "bakery", access: "open" }, { what: "project", project: "quizlab", rigor: "quick" }, { what: "models", level: "high", model: "opus" }];
  const untouched = async (at: ReturnType<typeof world>): Promise<void> => {
    expect(await at.access("bakery")).toBe("read-only");
    expect(at.settings()).toBeUndefined();
    expect(at.state.size).toBe(0);
  };

  it("without words of the Owner's that are there", async () => {
    const at = world();
    for (const change of CHANGES) {
      expect(await at.change({ ...change, from: "message:9" })).toContain('REFUSED Nothing was changed. There is no message "message:9".');
      await expect(at.change({ ...change, from: undefined })).rejects.toThrow("from");
    }
    await untouched(at);
  });

  it.each<Who>([{ is: "crewmate" }, { is: "other" }])("by a caller that is $is", async (is) => {
    const at = world({ is });
    for (const change of CHANGES) expect(await at.change(change)).toContain("Only a group's first mate");
    expect(await at.read()).toMatchObject({ status: "refused" });
    await untouched(at);
  });
});
