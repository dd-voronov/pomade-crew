// Crew's stand-in for the forge types the ported messages read from upstream `src/core/forge/`:
// where a project lives and what a host answered. Reading a host is mechanism; the messages take
// its facts as inputs.

import type { ForgeKind } from "../../../ported/shared/forge.ts";

/** The project's host, as a message names it. */
export type Forge = {
  readonly kind: ForgeKind;
  /** The host in a person's words ("GitHub"), or null when the project names none. */
  readonly place: string | null;
};

/** What the host read when it refused to open a change. */
export type OpenRefusalFacts = {
  /** Whether the branch is on the repository the change reads it from. */
  branchThere: boolean;
  /** Whether the sign-in may push to the project; absent when unread. */
  canPush?: boolean;
  /** When it cannot push: its open pull requests in the project, drafts counted apart. */
  open?: { login: string; project: string; pulls: number; drafts: number };
};

/** Whether the host reads a change as ready to merge. */
export type ForgeReadiness = "clean" | "conflict" | "behind" | "blocked" | "computing" | "draft";
