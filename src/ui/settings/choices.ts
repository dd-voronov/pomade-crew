// What the settings offer to choose from, out of the Agents app's answer: the agents that may be crewmates,
// their models, and the reasoning efforts of a model.

import { LEVELS, type Level, type ModelPick, type ModelTable } from "../../tasks/models";
import type { ProjectRoster, RosterAgentOption, RosterModel } from "../../tasks/projectRoster";

/** Lightest first. */
const EFFORTS: readonly string[] = ["low", "medium", "high", "xhigh", "max"];

export const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** Crewmates are Claude agents: Codex has no model of the table. */
export const claudeAgents = (roster: ProjectRoster): RosterAgentOption[] => roster.agents.filter(({ provider }) => provider === "claude");

/** The ticked agents the roster has. */
export const tickedAgents = (roster: ProjectRoster, ticked: readonly string[]): RosterAgentOption[] => claudeAgents(roster).filter(({ agent }) => ticked.includes(agent));

/** What the user calls the model; one no agent has goes by its id. */
export const modelName = (roster: ProjectRoster | undefined, model: string): string =>
  (roster ? claudeAgents(roster) : []).flatMap(({ models }) => models ?? []).find((each) => each.model === model)?.name ?? capital(model);

/**
 * The models to choose from, each once: those of the ticked agents, or of every Claude agent while none of the
 * ticked ones is there. `complete`: every one of these agents told its models, so one not among them is missing.
 */
export function modelsToChoose(roster: ProjectRoster, ticked: readonly string[]): { models: RosterModel[]; complete: boolean } {
  const chosen = tickedAgents(roster, ticked);
  const agents = chosen.length > 0 ? chosen : claudeAgents(roster);
  const models = new Map<string, RosterModel>();
  for (const each of agents.flatMap((agent) => agent.models ?? [])) if (!models.has(each.model)) models.set(each.model, each);
  return { models: [...models.values()], complete: agents.length > 0 && agents.every((agent) => agent.models !== null) };
}

/** The effort a newly picked model gets: the one that was set, else the nearest it takes, the lighter of two. */
export function effortFor(efforts: readonly string[] | null, wanted: string): string {
  if (!efforts || efforts.length === 0 || efforts.includes(wanted)) return wanted;
  const rank = (effort: string): number => EFFORTS.indexOf(effort);
  const far = (effort: string): number => (rank(effort) < 0 || rank(wanted) < 0 ? EFFORTS.length : Math.abs(rank(effort) - rank(wanted)));
  return efforts.reduce((best, each) => (far(each) < far(best) ? each : best));
}

/** The table to save after a pick. What a level keeps after its first model stays. */
export const withPick = (table: ModelTable, level: Level, pick: ModelPick): Record<string, ModelPick[]> =>
  Object.fromEntries(LEVELS.map((each) => [each, each === level ? [pick, ...table[each].slice(1)] : [...table[each]]]));
