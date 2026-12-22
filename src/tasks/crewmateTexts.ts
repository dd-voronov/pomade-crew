// What a crewmate is given to read: its instructions and its brief, both Infinitary's words from the ported
// builders in the order upstream `src/core/orchestrator/crewBrief.ts` (`mintInWords`) puts them, with one
// passage of Crew's own at the brief's end; the prompt it starts with, which names the two files; and the
// opening of a text sent to it later.

import { CARD_COMMAND } from "../cards/cardCall.ts";
import manifest from "../../app/manifest.json" with { type: "json" };
import { withAppToolWords } from "../process/ported/core/axi/appToolWords.ts";
import {
  deliverableFor,
  renderAnswerShapeSection,
  renderFiledAtLine,
  renderFollowupBrief,
  renderIntentBrief,
  renderOperationShapeSection,
  renderResultShapeSection,
  renderRigorSection,
} from "../process/ported/core/orchestrator/intentBrief.ts";
import { buildCrewmateSystemPrompt } from "../process/ported/core/pi/piResources.ts";
import { COMMAND_INVENTORY } from "../process/tools/commands.ts";
import type { TaskRecord } from "./record.ts";
import { TASK_COMMAND } from "./taskCall.ts";

type Briefed = Pick<TaskRecord, "key" | "title" | "intent" | "ticket" | "rigor" | "delivery" | "resultSchema" | "createdAt">;

/** A crewmate's instructions: Infinitary's crewmate prompt for Claude Code, its app's tools named as commands. */
export function crewmateInstructions({ intent, delivery, rigor }: Briefed, mainBranch: string): string {
  // Work that ships nothing passes no gate.
  const gated = deliverableFor(intent, undefined) === "change";
  return withAppToolWords("commands", () =>
    buildCrewmateSystemPrompt(
      "claude",
      undefined,
      undefined,
      undefined,
      gated ? { delivery, rigor } : { delivery: "none", rigor: "none" },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      mainBranch,
      { tool: "WebSearch", loadsBy: "ToolSearch" },
    ),
  );
}

/** The commands the ported texts name that Crew has not built. */
export const MISSING_COMMANDS: readonly string[] = COMMAND_INVENTORY.map(({ name }) => name).filter((name) => !manifest.commands.some((command) => command.name === name));

/** Absolute paths. */
export type BriefPlaces = { project: string; worktree: string; branch: string };

/** What a crewmate does with finished work, by how it is delivered. */
const LOCAL_CARD = `- When the work is finished and committed, show its merge card with \`${CARD_COMMAND} emit\`, then report and end your turn. The card is for the version your branch has at that moment. On Merge, Crew ends this session, puts that version on main as one commit, and removes the branch and this worktree; \`--squash-subject\` and \`--squash-body\` give that commit's message. After any later commit the card has no Merge until you show it again under the same id. If the merge fails, this session comes back with the reason.`;
const PULL_REQUEST_CARD = [
  `- When the work is finished and committed, show its merge card with \`${CARD_COMMAND} emit\`, then report and end your turn. Showing the card is all of the delivery: Crew pushes the version your branch has at that moment as one commit, opens the pull request, and puts the card up. Give \`--squash-subject\` and \`--squash-body\`: they are the pull request's title and description and the merged commit's message.`,
  "- Do not wait for the pull request's checks before the card. On the captain's Merge Crew ends this session, waits for them, merges the pull request on GitHub as one commit, and removes the branch and this worktree. When a check fails, a review is missing or GitHub's main branch conflicts, this session comes back with the reason.",
  "- After any later commit the card has no Merge until you show it again under the same id, which adds that version to the pull request. To bring in what is new on GitHub's main branch, run `git fetch` and merge it from the remote into your branch.",
].join("\n");

/** Crew's own passage: where the crewmate works, what of Infinitary's instructions Crew does itself, and what is not there. */
function crewPassage({ intent, ticket, delivery }: Briefed, { project, worktree, branch }: BriefPlaces): string {
  const change = deliverableFor(intent, undefined) === "change";
  return [
    "How this task runs in Crew. Where your instructions say otherwise, this holds:",
    `- Your worktree is ${worktree}, on branch ${branch}. Write there and nowhere else.`,
    `- The project's main folder is ${project}. The files git ignores, such as those in \`private/\`, are there and not in your worktree. Read there what this brief names. When something outside your worktree has to change, do not change it: hand the text back in your report.`,
    `- ${change ? "Commit your work on your branch. " : ""}Never push, open a pull request or merge: Crew does that itself.`,
    ...(change ? [delivery === "direct-pr" ? PULL_REQUEST_CARD : LOCAL_CARD] : []),
    `- You may use sub-agents of your own. Start no crewmates: \`${TASK_COMMAND}\` is the first mate's.`,
    ...(MISSING_COMMANDS.length > 0
      ? [`- These commands your instructions name are not installed: ${MISSING_COMMANDS.map((name) => `\`${name}\``).join(", ")}. Go on without them, and say in your report what that leaves open.`]
      : []),
    ...(ticket !== undefined ? [`- This task serves the ticket ${ticket}.`] : []),
  ].join("\n");
}

/** The task whose crewmate found this one and filed it, and why it is needed. */
export type FoundIn = { why: string; originKey: string; originTitle: string };

/** A crewmate's brief: the user's words, the goal, the constraints and the delivery, then what the host adds. */
export function crewmateBrief(task: Briefed, places: BriefPlaces, found?: FoundIn): string {
  const { intent, delivery, rigor, resultSchema, createdAt } = task;
  const deliverable = deliverableFor(intent, undefined);
  return withAppToolWords("commands", () =>
    [
      found ? renderFollowupBrief({ goal: intent.goal, why: found.why, filedBy: "a crewmate", originTitle: found.originTitle, originKey: found.originKey }, delivery) : renderIntentBrief(intent, delivery),
      ...(deliverable === "change" ? [renderRigorSection(rigor)] : []),
      ...(intent.userWords !== "" ? [renderFiledAtLine(createdAt)] : []),
      ...(deliverable === "answer" ? [renderAnswerShapeSection()] : []),
      ...(deliverable === "operation" ? [renderOperationShapeSection()] : []),
      ...(resultSchema ? [renderResultShapeSection(resultSchema)] : []),
      crewPassage(task, places),
    ].join("\n\n"),
  );
}

/** The prompt a crewmate starts with: one short line, since its texts are too long for one and are kept as files. */
export function launchPrompt({ key, title }: Pick<TaskRecord, "key" | "title">, files: { instructions: string; brief: string }): string {
  return `You are the crewmate of task ${key}, "${title}". Before anything else read two files whole and follow them: your instructions, ${files.instructions}, then your brief, ${files.brief}.`;
}

/**
 * A text sent to a crewmate later. An agent may take a pasted text for one that came from elsewhere, so the
 * first line says whose it is; it also keeps a text from starting with "/", which an agent would run.
 */
export function messageText({ key }: Pick<TaskRecord, "key">, text: string): string {
  return `This is the first mate's message on your task ${key}. Crew sends it to you.\n\n${text.trim()}`;
}
