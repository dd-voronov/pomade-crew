// Crew's words about a new project: the card that asks the Owner for it, why there is none, and what the Group Leader is
// told. Node only: the ported text reads Node's modules.

import type { EmitCardParams } from "pomade-kit/cards";
import type { ErrorCode } from "pomade-kit/protocol";

import { CARD_COMMAND } from "../cards/cardCall.ts";
import type { ProjectAccess } from "../groups/api.ts";
import { escapeCardText } from "../process/ported/core/orchestrator/cardText.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import { type FolderKind, NEW_PROJECT_BUTTON } from "./api.ts";

/** What a press creates. `path` is relative to the workspace. */
export type NewProject = { kind: FolderKind; name: string; path: string; git: boolean };

/** What git is to a folder that is there: it has a repository of its own, is tracked by the one named, or neither. */
export type FolderGit = { own: boolean; trackedBy?: string | undefined };

const sentence = (words: string): string => (/[.!?]$/.test(words) ? words : `${words}.`);
const press = (kind: FolderKind): string => (kind === "new" ? "Create project" : "Add project");

/** The card's words on git in the project's folder. */
export function gitWords({ kind, git }: NewProject, { own, trackedBy }: FolderGit): string {
  if (own) return "It has a repository already, which stays as it is";
  if (git) return kind === "new" ? "A new repository with a first commit" : "A new repository, with every file of the folder in its first commit";
  return trackedBy === undefined ? "None" : `None of its own: the folder is part of the repository ${trackedBy}`;
}

/** The card, all of it Crew's words but for the reason, which stands as the Group Leader's. */
export function newProjectCard(project: NewProject, { group, why, folderGit }: { group: string; why: string; folderGit: FolderGit }): Required<Pick<EmitCardParams, "title" | "body" | "actions">> {
  const { kind, name, path, git } = project;
  const isNew = kind === "new";
  const rows: [string, string][] = [
    ["Name", escapeCardText(name)],
    ["Folder", `<code>${escapeCardText(path)}</code>${isNew ? ", a new one" : ", which is there already"}`],
    ["Group", escapeCardText(group)],
    ["Git", escapeCardText(gitWords(project, folderGit))],
    ["The crew", folderGit.own || git ? "May work there" : "The Group Leader can read its files. No crewmate works there until you open it"],
  ];
  return {
    title: `${isNew ? "Create" : "Add"} the project “${name}”?`,
    body: [
      `<p>${isNew ? "Crew creates this project" : "Crew adds this folder as a project"} when you press <strong>${press(kind)}</strong>, exactly as it stands here.</p>`,
      `<table>${rows.map(([head, words]) => `<tr><th scope="row">${head}</th><td>${words}</td></tr>`).join("")}</table>`,
      `<p>Why, in the Group Leader's words:</p><blockquote>${escapeCardText(why)}</blockquote>`,
    ].join(""),
    actions: [
      { id: NEW_PROJECT_BUTTON, label: press(kind), default: true },
      { id: "not-now", label: "Not now", declines: true },
    ],
  };
}

const NOTHING = "Nothing was prepared.";

/** Why the Group Leader's command puts up no card. */
export const PREPARE_REFUSALS = {
  notTheMate: `${NOTHING} Only a group's first mate prepares a project by command. The captain creates one in Pomade themselves, or asks the first mate of the group.`,
  noPomade: `${NOTHING} Crew is not connected to Pomade. Try again in a moment.`,
  oldPomade: `${NOTHING} This Pomade cannot create a project for Crew. Tell the captain to update Pomade, or to create the project in Pomade themselves.`,
  noGroup: `${NOTHING} Pomade does not have your group now, so there is no group for the project.`,
  askedAlready: (path: string, cardId: string): string =>
    `${NOTHING} The card ${cardId} asks the captain for a project in ${path} already. Wait for their answer, or take the card back with \`${CARD_COMMAND} close --card-id ${cardId}\` and run this again.`,
  because: (problems: readonly string[]): string => `${NOTHING} ${problems.join(" ")}`,
} as const;

/** What is wrong with a project as it was asked for, a sentence or two each, with what to do. */
export const PROBLEMS = {
  noName: "The project has no name: give one with --name.",
  longName: (max: number): string => `The name is over ${max} characters. Give a shorter one.`,
  hiddenIn: (field: string): string => `The ${field} has a line break or a character that cannot be seen. Leave it out.`,
  noWhy: "Say in one line with --why what the project is for: the captain reads it on the card.",
  longWhy: (max: number): string => `The reason is over ${max} characters. Say it in one line.`,
  noFolder: "Name the folder with --folder, as its path from the workspace's folder, such as Projects/quizlab.",
  home: (folder: string): string => `"${folder}" starts with "~". Give the folder's path from the workspace's folder, such as Projects/quizlab.`,
  outside: (folder: string): string => `"${folder}" is not inside the workspace. Give the folder's path from the workspace's folder, such as Projects/quizlab.`,
  pomades: (folder: string): string => `"${folder}" is in Pomade's own folder .pomade. Name another one.`,
  root: "The workspace's own folder is the Workspace project's. Name a folder in it.",
  thereAlready: (path: string): string => `${path} is there already. To make a project of a folder that is there, use \`${TASK_COMMAND} project add\`; for a new one, name another folder.`,
  missing: (path: string): string => `There is no folder ${path}. Check the path, or use \`${TASK_COMMAND} project create\` for a new folder.`,
  noFolderThere: (path: string): string => `${path} is a file, not a folder. Name a folder.`,
  underFile: (path: string, file: string): string => `${path} cannot be made, because ${file} is a file. Name another folder.`,
  tracked: (path: string, repository: string): string => `${path} is part of the repository ${repository}, so it gets none of its own. Leave --git out.`,
  /** Pomade's rule on names and folders that are taken, in the kit's words. */
  taken: (message: string): string => `${sentence(message)} Choose another, or work in the project there is.`,
} as const;

/** To the Group Leader, once the card is up. */
export const preparedText = (cardId: string, title: string): string =>
  `The card "${title}" (${cardId}) asks the captain now. Nothing is created yet: Crew does that on their press, and tells you what came of it, with the project's id. Put up no card of your own for it, and start nothing there before. To change what it asks for, take it back with \`${CARD_COMMAND} close --card-id ${cardId}\` and run the command again.`;

/** Why a press on the card creates nothing now, for the Owner. */
export const PRESS_REFUSALS = {
  notCrews: "Crew did not put this card up, or no longer knows what it asked for, so nothing was created. Press another button, and ask the Group Leader to prepare the project again.",
  changed: "This card is not as Crew put it up: somebody changed it since. Nothing was created. Press Not now, and ask the Group Leader to prepare the project again.",
  underWay: "Crew is already creating this project.",
  madeAlready: (name: string): string => `Crew created the project “${name}” from this card already. Nothing more was created.`,
  noPomade: "Crew is not connected to Pomade, so nothing was created. Press again in a moment.",
} as const;

/** Why an agent's card is refused. */
export const EMIT_REFUSALS = {
  button: `Card refused: the button ${NEW_PROJECT_BUTTON} is Crew's own. A group's first mate prepares a project with \`${TASK_COMMAND} project create\` or \`${TASK_COMMAND} project add\`, and Crew puts up the card. Nothing was shown.`,
  card: (cardId: string): string => `Card refused: ${cardId} is Crew's own card for a new project, and it stays as Crew wrote it. To change what it asks for, take it back with \`${CARD_COMMAND} close --card-id ${cardId}\` and prepare the project again. Nothing was changed.`,
} as const;

const HINTS: Partial<Record<ErrorCode, string>> = {
  "unknown-method": "This Pomade cannot create projects for Crew. Update Pomade.",
  "capability-denied": "Pomade does not let Crew create it.",
};
/** Why Pomade did not create it, for the Owner. */
export const pomadeRefused = (code: ErrorCode, message: string): string => [HINTS[code], sentence(message)].filter(Boolean).join(" ");

/** What came of the press, under the card and to the Group Leader. */
export const outcomeTexts = {
  waits: "Pomade did not answer, so Crew does not know yet whether the project was created. It looks again by itself, and says here what it found.",
  made: ({ kind, name, path }: NewProject, gitProblem: string | undefined): string =>
    `The project “${name}” is in the group now, in the folder ${path}${kind === "new" ? "" : ", which was there already"}.${gitProblem === undefined ? "" : ` Its git repository is not ready: ${sentence(gitProblem)}`}`,
  refused: (why: string): string => `Nothing was created. ${why} Press again once that is put right, or press Not now.`,

  madeForMate({ name, path }: NewProject, { id, access, gitProblem }: { id: string; access: ProjectAccess; gitProblem?: string | undefined }): string {
    const may =
      gitProblem !== undefined
        ? `Its git repository is not ready: ${sentence(gitProblem)} Tell the captain, and start nobody there until it is put right.`
        : access.worksIn === "folder"
          ? `It has no git repository of its own, so it is ${access.access === "open" ? "open, and one crewmate at a time works in the folder itself" : "read-only for the crew: you can read its files, and no crewmate works there until the captain opens it for work"}.`
          : `It has a git repository and is ${access.access === "open" ? `open for work: start a crewmate there with \`${TASK_COMMAND} start --project ${id}\`` : "read-only for the crew"}.`;
    return `Crew created the project "${name}" in your group, in the folder ${path}. Its id is ${id}. ${may}`;
  },
  refusedForMate: (why: string): string =>
    `Crew created nothing. ${why} The card asks the captain again, and creates the project if they press once that is put right. When it cannot work as the card has it, take the card back and prepare the project again.`,
};
