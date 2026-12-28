// What agents are told about a project's access, a task that works in the project's folder itself, and a project
// that went to another group. Crew's own words.

import type { ProjectAccess } from "../groups/api.ts";
import type { TaskRecord } from "./record.ts";
import { TASK_COMMAND } from "./taskCall.ts";
import { starterLine } from "./newsTexts.ts";

type Named = Pick<TaskRecord, "key" | "title">;

const sentence = (words: string): string => (/[.!?]$/.test(words) ? words : `${words}.`);
const OPENING = `Only the captain decides that: on Crew's screen, or by telling their group's first mate, who then opens it with \`${TASK_COMMAND} settings project --project <id> --access open --from message:<id>\`. Make the call again once it is open.`;

export const folderTexts = {
  readOnly: (project: string, { noGit, worksIn }: ProjectAccess): string =>
    worksIn === "worktree"
      ? `${project} is read-only for the crew: the captain has set it so. Ask the captain whether to open it for work. ${OPENING}`
      : `${project} is read-only for the crew. It has no git repository of its own, so a crewmate would work in its folder itself, one at a time, with no branch and no undo. ${sentence(noGit ?? "")} Ask the captain whether to open it for work that way, once for the project. ${OPENING}`,
  noPullRequest: "This project has no git repository of its own, so its work cannot be delivered as a pull request, and there is no main to pull. A crewmate there works in the project's folder itself. Make the call again without `--delivery` and `--main`.",

  /** For a filed task that is to be delivered as a pull request. */
  filedPullRequest: ({ key }: Named): string => `This project has no git repository of its own, so ${key} cannot be delivered as a pull request: its crewmate works in the project's folder itself. Give it \`--delivery local-only\` with \`${TASK_COMMAND} update ${key}\`, and start it again without \`--main\`.`,
  /** For a start of a task that has its place in the queue. */
  queuedAlready: ({ key }: Named, waits: string): string => `Nothing was started. ${key} is in the queue for its project's folder already, and Crew starts it by itself. ${waits}`,
  /** Why a crewmate's session is not opened again. */
  takenMeanwhile: (by: string): string => `One crewmate at a time works in the project's folder. ${by}`,

  heldBy: ({ key, title }: Named): string => `${key} "${title}" has the project's folder until its task closes or its crewmate is stopped.`,
  agentThere: (tabTitle: string): string => `An agent is at work in the project's folder, in the tab "${tabTitle}".`,
  behind: ({ key, title }: Named): string => `${key} "${title}" is before it in the queue for the project's folder.`,
  cutShort: "Crew is still finding out what became of an earlier start in the project's folder.",
  closedAgain: "The captain has set the project to read-only for the crew.",
  waits: "It waits for the project's folder.",
  waitsOn: (tasks: readonly Named[]): string => `It waits on ${tasks.map(({ key, title }) => `${key} "${title}"`).join(" and ")}.`,
  /** Where a discard leaves the work. */
  filesStay: "What was changed in the project's folder stays: there is no undo.",

  /** For a card with a merge or a discard, of a task that works in the project's folder itself. */
  nothingToMerge: "Card refused: this task works in the project's folder itself, so there is no branch to merge or to discard. Show one note with `--answering` and no actions: the captain's Done on it closes the task. To take work back, ask the captain on a card what to undo, and undo it yourself. Nothing was shown.",
  hasGitNow: "The project has a git repository of its own now, and this task was to work in its folder.",
  projectGone: "Pomade does not have its project any more.",
  notStarted: ({ key, title }: Named, why: string): string =>
    `${starterLine(key)}\n\nCrew could not start "${title}" when its turn in the queue came, and has taken it out of the queue. ${sentence(why)} The task stays, open and with no crewmate. Once what stood in the way is gone, start it with \`${TASK_COMMAND} update ${key} --start-now\`.`,

  /** To the agent that started tasks in projects that went to another group. */
  movedAway: (projects: readonly string[], to: string | null, tasks: readonly Named[]): string => {
    const one = tasks.length === 1;
    return `${starterLine(tasks[0]?.key ?? "")}\n\n${movedWords(projects, to)} ${one ? "Your task there stays yours until it closes, and its cards" : "Your tasks there stay yours until they close, and their cards"} with ${one ? "it" : "them"}: ${tasks.map(({ key, title }) => `${key} "${title}"`).join(", ")}. ${to === null ? "Start no new work there for your group." : `New work there is for the group ${to}.`}`;
  },
  /** To the Group Leader of one of the two groups; `isTo` when it is the group the projects came to. */
  movedFor: (group: string, projects: readonly string[], from: string | null, to: string | null, isTo: boolean): string =>
    `This is Crew's news of the group ${group}, whose first mate you are.\n\n${movedWords(projects, to)} ${
      isTo ? `New work there is yours. What is at work there already stays with the agent that started it${from === null ? "" : `, in the group ${from}`}, until it closes.` : "New work there is not yours any more."
    } Your list of tasks is \`${TASK_COMMAND} list\`.`,
};

function movedWords(projects: readonly string[], to: string | null): string {
  const one = projects.length === 1;
  return `The captain moved the ${one ? "project" : "projects"} ${projects.join(", ")} ${to === null ? "out of every group" : `to the group ${to}`}.`;
}
