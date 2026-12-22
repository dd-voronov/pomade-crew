// `pomade-crew settings`: a group's first mate reads the settings of its projects and the models by difficulty, and
// changes them when the captain asks.

import type { JsonValue } from "pomade-kit/protocol";

import { AxiError } from "../process/local/axiSdk.ts";
import type { AxiCommand } from "../process/ported/core/axi/cli.ts";
import { type ChangeSettingsRequest, type SettingsAnswer, SETTINGS_METHODS } from "../settings/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { LEVELS } from "../tasks/models.ts";
import { DELIVERIES, RIGORS } from "../tasks/record.ts";
import { TASK_COMMAND } from "../tasks/taskCall.ts";
import { ownCommandOf, type Reached } from "./line.ts";

const SETTINGS = "settings [project|models]";
const DESCRIPTION =
  "For a group's first mate: read the settings of its projects and the model of each level of difficulty, or change one when the captain asked for it. project changes a project's rigor, delivery or access; models changes a level's model or effort, in every group. An idea of your own goes on a card first.";
const FLAGS = {
  "--project": { kind: "value", help: "with project: the project's id" },
  "--rigor": { kind: "value", help: `with project: ${RIGORS.join(", ")}, for work that names none` },
  "--delivery": { kind: "value", help: `with project: ${DELIVERIES.join(", ")}, for work that names none` },
  "--access": { kind: "value", help: "with project: open lets the crew work there, also in a folder without git; read-only keeps it out" },
  "--level": { kind: "value", help: `with models: ${LEVELS.join(", ")}` },
  "--model": { kind: "value", help: "with models: the model of that level" },
  "--effort": { kind: "value", help: "with models: its reasoning effort" },
  "--from": { kind: "value", help: "where the captain asked for it: message:<id>, or the id of a card they answered" },
} as const;

type What = "project" | "models";
const TAKES: Readonly<Record<What, { needs: readonly string[]; some: readonly string[] }>> = {
  project: { needs: ["--project", "--from"], some: ["--rigor", "--delivery", "--access"] },
  models: { needs: ["--level", "--from"], some: ["--model", "--effort"] },
};
const isWhat = (word: string): word is What => Object.hasOwn(TAKES, word);
const ALLOWED: Readonly<Record<string, readonly string[]>> = { "--rigor": RIGORS, "--delivery": DELIVERIES, "--access": ["open", "read-only"], "--level": LEVELS };

const wrong = (message: string): never => {
  throw new AxiError(message, "VALIDATION_ERROR", [`${TASK_COMMAND} ${SETTINGS}`, ...Object.entries(FLAGS).map(([flag, { help }]) => `${flag}: ${help}`)]);
};

function listed(answer: SettingsAnswer): Record<string, unknown> {
  if (answer.status === "refused") throw new AxiError(answer.refusal, "REFUSED");
  return {
    projects: answer.projects.map(({ id, name, access, worksIn, rigor = "", delivery = "", problem = "" }) => ({ id, name, access, works_in: worksIn, rigor, delivery, problem })),
    models_in_every_group: answer.models.map(({ level, name, model, effort }) => ({ level, name, model, effort })),
  };
}

export const settingsCommand = <Connection extends Reached>(): AxiCommand<Connection> =>
  ownCommandOf<Connection>(TASK_COMMAND)(SETTINGS, DESCRIPTION, FLAGS, async ({ positional, flags }, { ask, caller }) => {
    const [what, ...more] = positional;
    if (what === undefined) {
      if (Object.keys(flags).length > 0) wrong("settings with no word reads them, and takes no flags");
      return listed((await ask(SETTINGS_METHODS.read, { caller })) as SettingsAnswer);
    }
    if (!isWhat(what) || more.length > 0) return wrong("settings takes project or models, or no word to read them");
    const { needs, some } = TAKES[what];
    const extra = Object.keys(flags).find((flag) => !needs.includes(flag) && !some.includes(flag));
    if (extra !== undefined) wrong(`settings ${what} does not take ${extra}`);
    const missing = needs.find((flag) => flags[flag] === undefined);
    if (missing !== undefined) wrong(`settings ${what} needs ${missing}`);
    if (!some.some((flag) => flags[flag] !== undefined)) wrong(`settings ${what} needs one of ${some.join(", ")}`);
    for (const [flag, words] of Object.entries(ALLOWED)) if (flags[flag] !== undefined && !words.includes(String(flags[flag]))) wrong(`${flag} is one of ${words.join(", ")}`);
    const params = { what, ...Object.fromEntries(Object.entries(flags).map(([flag, value]) => [flag.slice(2), value])) };
    const made = (await ask(SETTINGS_METHODS.change, { caller, params } as ChangeSettingsRequest as unknown as JsonValue)) as CrewmateAnswer;
    if (made.status === "answered") return { result: made.text };
    throw new AxiError(made.status === "refused" ? made.refusal : made.message, made.status === "refused" ? "REFUSED" : "VALIDATION_ERROR");
  });
