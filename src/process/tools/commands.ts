// Every command the ported process names, by the name an agent calls it: Infinitary's, renamed by the
// word map, and where each comes from. A test holds the list to the upstream copies and to every
// mention in the ported text, so a text can name no command that is not here.

import type { PlanStep } from "./types.ts";

export type CommandEntry = {
  readonly name: string;
  /** Infinitary's name for it. */
  readonly upstream: string;
  /** What it is, in one line. */
  readonly what: string;
  /** The step of the plan that builds it (`PlanStep`); the manifest installs what is built. */
  readonly step: PlanStep;
};

export const COMMAND_INVENTORY: readonly CommandEntry[] = [
  { name: "pomade-crew", upstream: "infinitary-crew-axi", what: "The first mate's command on its crewmates: starts one, sends it a text, reads its state.", step: 4 },
  { name: "pomade-crew-task", upstream: "infinitary-task-axi", what: "The command on tasks: a crewmate's report, progress, follow-ups and task query, and the first mate's verbs that file, change, link and settle a task.", step: 4 },
  { name: "pomade-crew-card", upstream: "infinitary-card-axi", what: "Puts cards up and reads them.", step: 2 },
  { name: "pomade-crew-change", upstream: "infinitary-change-axi", what: "A change's story, its pull request, its checks and its merge card.", step: 9 },
  { name: "pomade-crew-app", upstream: "infinitary-app-axi", what: "The first mate's command on the app: its state, a project's place, schedules, integrations.", step: 5 },
  { name: "pomade-crew-project", upstream: "infinitary-project-axi", what: "The first mate's reads of a project's folder.", step: 5 },
  { name: "pomade-crew-captain", upstream: "infinitary-axi", what: "The captain's own command, run by a person from any shell.", step: "none" },
  { name: "pomade-crew-inbox", upstream: "infinitary-inbox-axi", what: "The older name of the captain's own command, for its inbox.", step: "none" },
  { name: "pomade-crew-knowledge", upstream: "infinitary-knowledge-axi", what: "Searches and records the captain's knowledge.", step: "none" },
  { name: "pomade-crew-integrations", upstream: "infinitary-integrations-axi", what: "Lists the captain's integrations and runs their actions.", step: "none" },
  { name: "pomade-crew-secrets", upstream: "infinitary-secrets-axi", what: "Asks to use a secret the captain keeps.", step: "none" },
  { name: "pomade-crew-browser", upstream: "infinitary-browser-axi", what: "Drives the task's own browser.", step: "none" },
  { name: "pomade-crew-files", upstream: "infinitary-files-axi", what: "Copies a file from another of the captain's computers.", step: "none" },
  { name: "pomade-crew-load", upstream: "infinitary-load-axi", what: "Runs heavy work in the line for the computer's processors and memory.", step: "none" },
  { name: "pomade-crew-stops", upstream: "infinitary-stops-axi", what: "Registers how to stop what a task leaves running.", step: "none" },
  { name: "pomade-crew-panel", upstream: "infinitary-panel-axi", what: "Checks, places and captures a panel of the personal workspace.", step: "none" },
  { name: "pomade-crew-feedback", upstream: "infinitary-feedback-axi", what: "Files feedback on the app itself.", step: "none" },
];
