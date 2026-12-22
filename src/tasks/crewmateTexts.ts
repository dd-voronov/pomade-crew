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
import { without } from "./portedTool.ts";
import { TASK_COMMAND } from "./taskCall.ts";

type Briefed = Pick<TaskRecord, "key" | "title" | "intent" | "ticket" | "rigor" | "delivery" | "resultSchema" | "createdAt" | "inFolder" | "startedBy">;

/** A crewmate's instructions: Infinitary's crewmate prompt for Claude Code, its app's tools named as commands. */
export function crewmateInstructions({ intent, delivery, rigor, inFolder }: Briefed, mainBranch?: string): string {
  // Work that ships nothing passes no gate.
  const gated = !inFolder && deliverableFor(intent, undefined) === "change";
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

/** Absolute paths. With no worktree the crewmate works in the project's folder itself. `group`: the group's shared document, when there is one. */
export type BriefPlaces = { project: string; projectName: string; worktree?: { folder: string; branch: string }; group?: { document: string }; /** The standing directions that hold for the task, as `src/directions/texts.ts` words them. */ directions?: string };

/** What a crewmate does with finished work, by how it is delivered. */
const LOCAL_CARD = `- When the work is finished and committed, show its merge card with \`${CARD_COMMAND} emit\`, then report and end your turn. The card is for the version your branch has at that moment. On Merge, Crew ends this session, puts that version on main as one commit, and removes the branch and this worktree; \`--squash-subject\` and \`--squash-body\` give that commit's message. After any later commit the card has no Merge until you show it again under the same id. If the merge fails, this session comes back with the reason.`;
const PULL_REQUEST_CARD = [
  `- When the work is finished and committed, show its merge card with \`${CARD_COMMAND} emit\`, then report and end your turn. Showing the card is all of the delivery: Crew pushes the version your branch has at that moment as one commit, opens the pull request, and puts the card up. Give \`--squash-subject\` and \`--squash-body\`: they are the pull request's title and description and the merged commit's message.`,
  "- Do not wait for the pull request's checks before the card. On the captain's Merge Crew ends this session, waits for them, merges the pull request on GitHub as one commit, and removes the branch and this worktree. When a check fails, a review is missing or GitHub's main branch conflicts, this session comes back with the reason.",
  "- After any later commit the card has no Merge until you show it again under the same id, which adds that version to the pull request. To bring in what is new on GitHub's main branch, run `git fetch` and merge it from the remote into your branch.",
].join("\n");

/** For the crewmate of a group's first mate: that one may merge where the Owner has said that no card is needed. */
const UNDER_DIRECTION = `- When a standing direction the captain approved lets this very change merge without asking, show no merge card: commit, and report with \`--finished\` and \`--risk\`, your honest rating of each dimension you can judge, naming the direction. The first mate then merges it, or asks you for the merge card. A direction with \`heard: false\` lets nothing merge. In doubt, show the card.`;

/** The passage on where a crewmate with a worktree works, and what Crew does with its branch. */
const worktreeLines = (project: string, { folder, branch }: NonNullable<BriefPlaces["worktree"]>, change: boolean, { delivery, startedBy }: Briefed): string[] => [
  `- Your worktree is ${folder}, on branch ${branch}. Write there and nowhere else.`,
  `- The project's main folder is ${project}. The files git ignores, such as those in \`private/\`, are there and not in your worktree. Read there what this brief names. When something outside your worktree has to change, do not change it: hand the text back in your report.`,
  `- ${change ? "Commit your work on your branch. " : ""}Never push, open a pull request or merge: Crew does that itself.`,
  ...(change ? [delivery === "direct-pr" ? PULL_REQUEST_CARD : LOCAL_CARD] : []),
  ...(change && startedBy?.mateOf !== undefined ? [UNDER_DIRECTION] : []),
];

/** The passage on where a crewmate without a worktree works, and how its work ends. */
const folderLines = (project: string, isAnswer: boolean, deliveryNote?: string): string[] => [
  `- You work in the project's folder itself, ${project}: there is no worktree and no branch. ${isAnswer ? "This task is an answer: read there, and change, add and delete nothing. Try things out in a temporary folder outside it." : "Write there and nowhere else. What you change is changed at once and nothing takes it back: before you replace or delete something your task does not ask you to, ask the captain on a card. When something outside the folder has to change, hand the text back in your report."}`,
  "- While your task is open no other crewmate starts in this folder. The captain or an agent of theirs may still change files there: read a file again right before you change it, and leave what is not yours.",
  `- There is nothing to merge or to discard: show no card with a merge or a discard. When the work is finished, show one note with \`${CARD_COMMAND} emit --answering\` and no actions, which says what ${isAnswer ? "you found" : "you changed, file by file, and how you checked it"}. Then report and end your turn. The captain's Done on that note ends this session and closes the task.`,
  ...(deliveryNote !== undefined ? [`- Asked for the delivery of this work: ${deliveryNote}`] : []),
];

/** Crew's own passage: where the crewmate works, what of Infinitary's instructions Crew does itself, and what is not there. */
function crewPassage(task: Briefed, { project, worktree, group }: BriefPlaces): string {
  const { intent, ticket } = task;
  const deliverable = deliverableFor(intent, undefined);
  return [
    "How this task runs in Crew. Where your instructions say otherwise, this holds:",
    ...(worktree ? worktreeLines(project, worktree, deliverable === "change", task) : folderLines(project, deliverable === "answer", intent.deliveryNote)),
    ...(group ? [`- What this project's group shares is in ${group.document}. Read it before you start: it holds for your work too. It is the captain's: do not change it, and hand back in your report what should change in it.`] : []),
    `- Name a file on a card as its path from the workspace's folder, in \`<code>\` in the body and in backticks in a reply, and never as a link: ${CARD_COMMAND} looks the path up, and the captain opens the file from the card. ${worktree ? "Write a file of your worktree with the path it has in the project's main folder." : ""}`.trimEnd(),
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
      found
        ? renderFollowupBrief({ goal: intent.goal, why: found.why, filedBy: "a crewmate", originTitle: found.originTitle, originKey: found.originKey }, places.worktree && delivery)
        : renderIntentBrief(intent, places.worktree && delivery, undefined, places.worktree ? undefined : { project: places.projectName, folder: places.project }),
      ...(deliverable === "change" && places.worktree ? [renderRigorSection(rigor)] : []),
      ...(intent.userWords !== "" ? [renderFiledAtLine(createdAt)] : []),
      ...(deliverable === "answer" ? [places.worktree ? renderAnswerShapeSection() : without(renderAnswerShapeSection(), "Your worktree is a laboratory", "The card and your report")] : []),
      ...(deliverable === "operation" ? [renderOperationShapeSection()] : []),
      ...(resultSchema ? [renderResultShapeSection(resultSchema)] : []),
      ...(places.directions !== undefined ? [places.directions] : []),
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

/** The same for words of the Owner's own, which they said past the first mate. */
export function ownersMessageText({ key }: Pick<TaskRecord, "key">, text: string): string {
  return `This is the captain's own message on your task ${key}, past the first mate. Crew sends it to you.\n\n${text.trim()}`;
}
