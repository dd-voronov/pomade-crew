// How the settings name an agent's models.

import { claudeAgents, type ProjectRoster } from "../../tasks/projectRoster";

export const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** What the user calls the model; one no agent has goes by its id. */
export const modelName = (roster: ProjectRoster | undefined, model: string): string =>
  (roster ? claudeAgents(roster) : []).flatMap(({ models }) => models ?? []).find((each) => each.model === model)?.name ?? capital(model);
