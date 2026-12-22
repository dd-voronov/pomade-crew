// `pomade-crew project`: a group's first mate prepares a new project, which Crew then asks the captain for on a card.

import type { JsonValue } from "pomade-kit/protocol";

import { AxiError } from "../process/local/axiSdk.ts";
import type { AxiCommand } from "../process/ported/core/axi/cli.ts";
import { type FolderKind, type PrepareProjectRequest, PROJECT_METHODS } from "../projects/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import { ownCommandOf, type Reached } from "./line.ts";

const PROJECT = "project <create|add> --name <name> --folder <path> --why <one line>";
const DESCRIPTION =
  "For a group's first mate: prepare a new project of its group. create is for a folder that is not there yet, add for one that is. It creates nothing: Crew asks the captain on a card with the name, the folder, the group, git and your reason, creates the project on their press and tells you what came of it.";
const FLAGS = {
  "--name": { kind: "value", help: "the project's name, one no project has" },
  "--folder": { kind: "value", help: "its folder, as the path from the workspace's folder, such as Projects/quizlab" },
  "--no-git": { kind: "switch", help: "with create: no git repository. A crewmate then works there only once the captain opens the project for work" },
  "--git": { kind: "switch", help: "with add: start a git repository there, with all its files in the first commit. One the folder has already stays as it is" },
  "--why": { kind: "value", help: "what the project is for, one line; the captain reads it on the card as your words" },
} as const;
const NEEDED = ["--name", "--folder", "--why"] as const;

/** `not` is the flag of the other word. */
const WORDS: Readonly<Record<string, { kind: FolderKind; not: keyof typeof FLAGS }>> = { create: { kind: "new", not: "--git" }, add: { kind: "existing", not: "--no-git" } };

const wrong = (message: string): never => {
  throw new AxiError(message, "VALIDATION_ERROR", [`${TASK_COMMAND} ${PROJECT}`, ...Object.entries(FLAGS).map(([flag, { help }]) => `${flag}: ${help}`)]);
};

export const projectCommand = <Connection extends Reached>(): AxiCommand<Connection> =>
  ownCommandOf<Connection>(TASK_COMMAND)(PROJECT, DESCRIPTION, FLAGS, async ({ positional, flags }, { ask, caller }) => {
    const [word = "", ...more] = positional;
    const what = Object.hasOwn(WORDS, word) ? WORDS[word] : undefined;
    if (!what || more.length > 0) return wrong("project takes create or add, and the rest as flags");
    const { kind, not } = what;
    if (flags[not] !== undefined) wrong(`project ${word} does not take ${not}`);
    const missing = NEEDED.find((flag) => typeof flags[flag] !== "string" || flags[flag].trim() === "");
    if (missing !== undefined) wrong(`project ${word} needs ${missing}`);
    const [name, folder, why] = NEEDED.map((flag) => String(flags[flag])) as [string, string, string];
    const git = kind === "new" ? flags["--no-git"] === undefined : flags["--git"] !== undefined;
    const request: PrepareProjectRequest = { caller, params: { kind, name, folder, git, why } };
    const made = (await ask(PROJECT_METHODS.prepare, request as unknown as JsonValue)) as CrewmateAnswer;
    if (made.status === "answered") return { result: made.text };
    throw new AxiError(made.status === "refused" ? made.refusal : made.message, made.status === "refused" ? "REFUSED" : "VALIDATION_ERROR");
  });
