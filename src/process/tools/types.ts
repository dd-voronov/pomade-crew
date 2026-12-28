// The shapes Crew reads the ported tools in: a tool's data as a ported file holds it, the tools
// each kind of agent is served, and the inventory of every tool the ported process names.

import type { TObject } from "../local/typebox.ts";
import type { AppToolWordsMode } from "../ported/core/axi/appToolWords.ts";

/** Who is served a tool: Infinitary's two kinds of agent. */
export type Seat = "first mate" | "crewmate";

/** A tool's data as a ported file's `PORTED_TOOLS` holds it: upstream's own fields, unchanged. */
export type ToolData = {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly parameters: TObject;
};

/** One entry of a ported file's `PORTED_TOOLS`: the data, or the data in the words mode it reads. */
export type ToolEntry = ToolData | ((mode: AppToolWordsMode) => ToolData);

/** What an agent is served of a tool, in one words mode. */
export type ToolWords = {
  readonly name: string;
  /** The runtime's label; absent where its declaration is not ported. */
  readonly label?: string;
  readonly description: string;
  /** Absent where its parameters are not Crew's to hold (`parametersNote` says why). */
  readonly parameters?: TObject;
};

/** One tool one seat is served, with where its words come from. */
export type ServedTool = {
  readonly name: string;
  readonly seat: Seat;
  /** The upstream module that declares it. */
  readonly upstream: string;
  /** When the seat is served it, if not in every session. */
  readonly when?: string;
  /** Why its words, or its parameters, are not all held, when they are not. */
  readonly note?: string;
  /** Its words in `mode`, `"tools"` when absent; absent when none are ported (`note` says why). */
  readonly words?: (mode?: AppToolWordsMode) => ToolWords;
};

/**
 * The step of the plan (pomade P-038) that delivers a tool to Crew's agents: 2 cards, 4 the Crew
 * command, 5 Group Leaders, 6 limits and model choice, 8 own agent sessions, 9 strict steps, 10 other
 * providers through Pi; `none` when no step does.
 */
export type PlanStep = 2 | 4 | 5 | 6 | 8 | 9 | 10 | "none";

/** One tool the ported process names. */
export type InventoryEntry = {
  readonly name: string;
  /** The seats served it at the pin; empty for a tool only named. */
  readonly servedTo: readonly Seat[];
  /** What it does, in one line. */
  readonly does: string;
  readonly step: PlanStep;
  /** What an agent uses in its place, for a tool Crew does not port: no ported text names it. */
  readonly replacedBy?: string;
  /** Why the step, where it is a judgment, or what else to know about it. */
  readonly note?: string;
};
