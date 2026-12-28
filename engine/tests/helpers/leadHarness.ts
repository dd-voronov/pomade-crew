/**
 * A project of real git with a team lead at work in it, as the tests of a
 * lead's branches and of its end need it: its working copy and one for each
 * crewmate. The story steps are stand-ins, as in crewmateCards.localRework.test.ts.
 *
 * A test that uses it mocks `../utilityQos` and takes the crew's fake timers itself.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { presentationCardBody, presentationContentHash } from "@core/forge";
import type { MergeCardWalk } from "@core/orchestrator/mergeCardSteps";
import type { Card } from "@shared/cards";
import type { ChangePresentation } from "@shared/changePresentation";
import { expect, vi } from "vitest";
import { type FakeCrewmate, fakeCrewmate, intentOf, METER_RISK, setup, tick } from "./crewHarness";
import { gitRepo } from "./crewHarnessGit";

export const gitIn = (dir: string, ...args: string[]): string =>
  execFileSync(
    "git",
    ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@localhost", ...args],
    { encoding: "utf8" },
  ).trim();

/** A project on this Mac alone, and a team lead at work in it with two files of its own committed. */
export async function led(extras: Parameters<typeof setup>[1] = {}) {
  const sessions = Array.from({ length: 5 }, () => fakeCrewmate());
  const [own] = sessions as [FakeCrewmate, ...FakeCrewmate[]];
  const stories = new Map<string, ChangePresentation>();
  let next: MergeCardWalk | undefined;
  const validateLocalStory = async (taskId: string): Promise<string> => gitIn(dirOf(taskId), "rev-parse", "HEAD");
  const h = setup(own, {
    crewmates: sessions.slice(1),
    realWorkspace: true,
    prepareChange: async () => "Prepared.",
    openChange: async () => "Opened.",
    checkChange: async () => "Passed.",
    mergeCardSteps: vi.fn(async () => structuredClone(next as MergeCardWalk)),
    completionPresentation: async (taskId: string, revision: number) => {
      const story = stories.get(taskId);
      if (!story) throw new Error("No story yet");
      return {
        title: story.title,
        body: presentationCardBody(story),
        riskDeclaration: story.risk,
        requiredActions: story.requiredActions,
        pictures: story.pictures,
        revision,
      };
    },
    validateLocalStory,
    ...extras,
  });
  const project = gitRepo("quizlab");
  const { repo } = await h.repos.setup({ kind: "adopt", path: project.dir, name: "quizlab" });
  h.repos.configure(repo.id, { delivery: "local-only", rigor: "quick" });
  const main = gitIn(project.dir, "rev-parse", "main");
  const lead = async (title: string) => {
    const { taskId, started } = await h.supervisor.intake.commission({
      title,
      intent: intentOf(title.toLowerCase()),
      repoId: repo.id,
      shape: { role: "lead" },
    });
    await started;
    await tick();
    return taskId;
  };
  const leadId = await lead("Move the fees");
  const dirOf = (id: string): string => h.tasks.get(id)?.worktreeDir ?? "none";
  const branchOf = (id: string): string => h.tasks.get(id)?.branch ?? "none";
  const commit = (id: string, file: string, text: string): string => {
    writeFileSync(join(dirOf(id), file), text);
    gitIn(dirOf(id), "add", file);
    gitIn(dirOf(id), "commit", "--quiet", "-m", `feat: ${file}`);
    return gitIn(dirOf(id), "rev-parse", "HEAD");
  };
  commit(leadId, "fees.md", "One\nTwo\nThree\n");
  const specOf = (id: string) => h.specs.findLast((each) => each.taskId === id);
  const toolsOf = (id: string) => {
    const tools = specOf(id)?.lead;
    if (!tools) throw new Error("no tools of a lead");
    return tools;
  };
  const tools = toolsOf(leadId);
  const start = async (title: string, more: Partial<Parameters<typeof tools.start>[0]> = {}, by = leadId) => {
    const answer = await toolsOf(by).start({ title, intent: `${title}.`, changes: true, ...more });
    const id = h.tasks.list().find((row) => row.title === title)?.id;
    if (!id) throw new Error(answer);
    await vi.waitFor(() => expect(specOf(id)).toBeDefined());
    await tick();
    return id;
  };
  const sessionOf = (id: string): FakeCrewmate => {
    const at = h.specs.findIndex((each) => each.taskId === id);
    return sessions[at] as FakeCrewmate;
  };
  const end = async (id: string, text = "Done.") => {
    sessionOf(id).emit({ type: "assistant_delta", taskId: id, text });
    sessionOf(id).emit({ type: "turn_end", taskId: id });
    sessionOf(id).finishPrompt();
    await tick();
  };
  /** The crewmate shows its merge card for what it committed, and ends its turn. */
  const show = async (id: string) => {
    const head = gitIn(dirOf(id), "rev-parse", "HEAD");
    const revision = (stories.get(id)?.revision ?? 0) + 1;
    const title = h.tasks.get(id)?.title ?? "";
    const saved: ChangePresentation = {
      version: 1,
      taskId: id,
      revision,
      destination: { kind: "local", project: repo.id },
      title,
      base: main,
      head,
      why: ["The fees stood in two places."],
      whatChanged: ["They stand in one."],
      before: ["Two places."],
      after: [`One place, take ${revision}.`],
      views: [],
      noPicture: "No view changes.",
      verification: ["The tests passed."],
      risk: METER_RISK,
      requiredActions: [],
      unfinished: [],
      projectText: "",
      assets: [],
      pictures: [],
    };
    stories.set(id, saved);
    h.tasks.delivery.updateChangePresentation(id, (current) => ({
      ...(current ?? {}),
      revisions: [...(current?.revisions ?? []), saved],
      receipts: current?.receipts ?? [],
      completion: { revision, head, contentHash: presentationContentHash(saved) },
    }));
    next = { did: ["Prepared the committed story."], ready: { revision, title, head } };
    const told = () => heard().split(`"${title}" has a change ready for you`).length;
    const before = told();
    const answer = await specOf(id)?.onShowMergeCard?.({ card: { id: `merge-${id}` } });
    await tick();
    // It says so in a report, while its turn goes on: nothing could be merged yet.
    await specOf(id)?.onReport?.("The change is ready to be read.", "The change is ready.");
    await tick();
    expect(told()).toBe(before);
    await end(id);
    return answer;
  };
  const cardOf = (id: string): Card | undefined =>
    [...h.supervisor.cards.values()].find((card) => card.taskId === id && card.actions.length > 0);
  const work = async (title: string, file: string, text: string) => {
    const id = await start(title);
    commit(id, file, text);
    await show(id);
    return id;
  };
  const read = (id: string, file: string): string | undefined =>
    existsSync(join(dirOf(id), file)) ? readFileSync(join(dirOf(id), file), "utf8") : undefined;
  const heard = (id = leadId): string => {
    const session = sessionOf(id);
    return [...session.promptCalls.slice(1), ...session.steer.mock.calls.map((call) => String(call[0]))].join("\n");
  };
  const isMainAsItWas = (): boolean => gitIn(project.dir, "rev-parse", "main") === main;
  const status = (id = leadId): string => gitIn(dirOf(id), "status", "--porcelain");
  const merge = (task: string) => tools.merge({ task });
  await end(leadId, "I plan.");
  return { ...h, validateLocalStory, project, repo, main, leadId, lead, tools, toolsOf, start, commit, show, work, end, merge, dirOf, branchOf, cardOf, read, heard, isMainAsItWas, status, sessions, sessionOf };
}
