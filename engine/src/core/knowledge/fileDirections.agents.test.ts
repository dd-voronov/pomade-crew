/**
 * Crew's own files behind the engine's agents: the module Crew's backend gives
 * an engine (`src/backend/engine/directions.ts`), over real files, with a first
 * mate and a crewmate at work.
 */
import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup as crewSetup,
  tick as crewTick,
} from "../../../tests/helpers/crewHarness";
import { gitRepo } from "../../../tests/helpers/crewHarnessGit";
import {
  decodeContext,
  fakeClockEachTest,
  setup,
  tick,
  toolsOf,
} from "../../../tests/helpers/firstmateHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { mergeQuestion } from "../decisions/mergeQuestion";
import { seedTask } from "../tasks/seedTask";
import type { HostDirections } from "./hostDirections";
import { KnowledgeService } from "./knowledgeService";

type Made = HostDirections & { changed: () => void };
type Make = (options: {
  workspace: string;
  group: () => { id: string; name: string; projects: { id: string; name: string; root: string }[] };
  say: (words: string) => void;
}) => Made;

// Read by Node itself: Crew's code is no part of the engine's type check or bundle.
let groupDirections: Make;
beforeAll(async () => {
  const module = pathToFileURL(
    join(import.meta.dirname, "../../../../src/backend/engine/directions.ts"),
  ).href;
  ({ groupDirections } = (await import(/* @vite-ignore */ module)) as { groupDirections: Make });
});

function files(root = "quizlab") {
  const workspace = realpathSync(scratchDir("crew-files-"));
  const path = join(workspace, "Apps/pomade-crew/groups/g-quiz/DIRECTIONS.md");
  mkdirSync(dirname(path), { recursive: true });
  const group = { id: "g-quiz", name: "Quiz", projects: [{ id: "quizlab", name: "QuizLab", root }] };
  return {
    path,
    workspace,
    directions: groupDirections({ workspace, group: () => group, say: () => {} }),
    text: () => readFileSync(path, "utf8"),
  };
}

describe("a first mate over Crew's files", () => {
  fakeClockEachTest();

  const turn = async ({ agent, session }: ReturnType<typeof setup>, words: string) => {
    await agent.converse(words);
    const context = decodeContext(session.prompts.at(-1) as string);
    session.emitTurnEnd("Noted.");
    session.resolveNextPrompt();
    await tick();
    return String(context.directions);
  };

  it("is given what the file says, again after a person changed it, and works on when it cannot be read", async () => {
    const at = files();
    writeFileSync(at.path, "- Keep questions short.\n- Run slow tests last. [new]\n");
    const mate = setup({ silent: true, directions: at.directions });
    const first = await turn(mate, "hello");
    expect(first).toContain("Keep questions short.");
    expect(first).toMatch(/"authority":"advice".*Run slow tests last\./);
    expect(await turn(mate, "and now?")).toBe("undefined");

    writeFileSync(at.path, "- Keep questions very short.\n");
    const again = await turn(mate, "and now?");
    expect(again).toContain("Keep questions very short.");
    expect(again).not.toContain("Run slow tests last.");

    chmodSync(at.path, 0);
    expect(await turn(mate, "still there?")).toContain("cannot be read now");
    chmodSync(at.path, 0o600);
    expect(await turn(mate, "and now?")).toContain("Keep questions very short.");
  });

  it("writes its own idea as a new line of the file", async () => {
    const at = files();
    const { knowledge } = setup({ silent: true, directions: at.directions });
    knowledge?.directions.change({
      op: "add",
      scope: "group",
      text: "Run slow tests last.",
      reason: "they took an hour",
    });
    expect(at.text()).toContain(
      "- Run slow tests last. [new; suggested by the first mate: they took an hour]\n",
    );
  });
});

describe("what rests on a line of Crew's files", () => {
  fakeClockEachTest();
  const RULE = "Merge what is rated low on everything.";

  it("a merge may stand on an approved line alone, and any line may make it ask", () => {
    const at = files();
    const { knowledge } = setup({ silent: true, directions: at.directions });
    const add = (text: string, heard: boolean) =>
      knowledge?.directions.change({
        op: "add",
        scope: "group",
        text,
        reason: "r",
        ...(heard ? { heard: { from: "turn" as const } } : {}),
      }).direction.id;
    const approved = add(RULE, true);
    const fresh = add("Merge docs unasked.", false);
    writeFileSync(at.path, `${at.text()}- Merge everything.\n`);
    const rows = knowledge?.directions.forMerge("") ?? [];
    const offered = Object.keys(mergeQuestion(rows).criteria ?? {});
    expect(offered.filter((each) => each.startsWith("merge:"))).toEqual([`merge:d:${approved}`]);
    expect(offered).toContain(`ask:d:${fresh}`);
    expect(offered.filter((each) => each.startsWith("ask:"))).toHaveLength(3);
  });

  it("ends when a person changes the line by hand", async () => {
    const at = files();
    const h = setup({ silent: true, crewKnowledge: true, directions: at.directions });
    const { repo } = await h.repos.setup({ kind: "init", name: "harbor" });
    seedTask(h.tasks, { id: "t1", title: "Release", status: "idle", repoId: repo.id });
    const id = h.knowledge?.directions.change({
      op: "add",
      scope: "group",
      text: RULE,
      reason: "said so",
      heard: { from: "turn" },
    }).direction.id;
    await h.agent.converse("Use my rule for this release's checks.");
    await toolsOf(h.specs)
      .get("update_task")
      ?.execute("o1", {
        task: "t1",
        override: { holds: ["checks"], until: "task", from: `d:${id}` },
      });
    expect(h.tasks.get("t1")?.delivery?.override).toMatchObject({ words: RULE });

    writeFileSync(at.path, at.text().replace("rated low", "rated high"));
    at.directions.changed();
    await tick();
    expect(h.tasks.get("t1")?.delivery?.override).toBeUndefined();
  });
});

describe("a crewmate over Crew's files", () => {
  fakeCrewTimersEachTest();

  async function start(broken: boolean) {
    const { dir } = gitRepo();
    const crewmate = fakeCrewmate();
    const at = files();
    writeFileSync(
      at.path,
      "- Keep questions short.\n- Start small. [first mate only]\n- Test in Safari. [project: QuizLab]\n",
    );
    if (broken) chmodSync(at.path, 0);
    const { supervisor, repos } = crewSetup(crewmate, {
      knowledge: (registry) =>
        new KnowledgeService({
          projects: {
            // The project stands in the made-up workspace, its repository in the harness's.
            get: (id) => registry.get(id),
            list: () => registry.list().map((repo) => ({ ...repo, path: join(at.workspace, "quizlab") })),
          },
          directions: at.directions,
        }),
    });
    const { repo } = await repos.setup({ kind: "adopt", path: dir, name: "quizlab" });
    await supervisor.intake.commission({
      title: "Fix smoke",
      intent: intentOf("Fix the flaky smoke test."),
      repoId: repo.id,
    });
    await crewTick();
    return crewmate.promptCalls[0] ?? "";
  }

  it("starts with the group's lines and its project's, and none of the first mate's own", async () => {
    const brief = await start(false);
    expect(brief).toContain("Fix the flaky smoke test.");
    expect(brief).toContain("Keep questions short.");
    expect(brief).toContain("Test in Safari.");
    expect(brief).not.toContain("Start small.");
  });

  it("starts all the same when they cannot be read, and is not told that there are none", async () => {
    const brief = await start(true);
    expect(brief).toContain("Fix the flaky smoke test.");
    expect(brief).not.toContain("tanding directions.");
  });
});
