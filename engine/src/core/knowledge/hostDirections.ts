import type { KnowledgeDirectionHeard } from "@shared/knowledge";

/**
 * Standing directions the host keeps, such as in files a person edits
 * (`FileDirections`). Which change is allowed, and whose words made one the
 * captain's, is the host's rule; the core reads, serves and asks.
 */

/** Whom a direction reaches. The first mate reads every one. */
export type HostReach =
  | { to: "everywhere" }
  /** Every crewmate of this first mate. */
  | { to: "group" }
  | { to: "first-mate" }
  /** One project's crewmates, by its folder; null when the host knows no such project. */
  | { to: "project"; path: string | null; name: string };

export type HostDirection = {
  /** Stays through a change the host made, and never names another direction later. */
  id: string;
  text: string;
  reach: HostReach;
  /** Suggested by the crew: advice at once, and no yes until the captain approves it. */
  isNew: boolean;
  /** Where the captain's words for exactly this text were heard, by the host's own record. */
  heard?: KnowledgeDirectionHeard;
  /** Another number whenever its words, reach or approval changed. */
  revision: number;
  createdAt: number;
  updatedAt: number;
  /** Newest first. */
  history: {
    revision: number;
    op: "publish" | "revise";
    text: string;
    reason: string;
    at: number;
    heard?: KnowledgeDirectionHeard;
  }[];
};

export type HostDirectionChange = { reason: string; heard?: KnowledgeDirectionHeard } & (
  | { op: "add"; id?: string; text: string; reach: HostReach }
  | { op: "revise"; id: string; text: string; reach?: HostReach }
  | { op: "retire"; id: string }
);

export type HostDirections = {
  /** Every current direction, read afresh; throws when they cannot be read. */
  read: () => HostDirection[];
  /** Makes the change and gives the direction's id, or says why it is refused. */
  change: (change: HostDirectionChange) => { id: string } | { refusal: string };
  /** Hears that the directions may have changed, by whatever hand. */
  onChange: (hear: () => void) => void;
  /** What the first mate is told with them of how they are kept. */
  words: string;
};
