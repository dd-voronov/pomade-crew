// What Crew's backend answers about new projects (the manifest's `api`), and the button that creates one. Types and names only.

import type { Caller } from "../cards/api.ts";

export const PROJECT_METHODS = {
  /** `PrepareProjectRequest` → `CrewmateAnswer`: a group's first mate asks for a project, and Crew puts up the card that asks the Owner. */
  prepare: "projects.prepare",
} as const;

/** The button of Crew's card whose press creates the project. No agent's card may have it. */
export const NEW_PROJECT_BUTTON = "crew-creates-project";

/** `new`: the folder is made with the project; `existing`: it is there already. */
export type FolderKind = "new" | "existing";

/** `folder` is relative to the workspace. `git`: start a repository there. `why` is the first mate's, one line. */
export type PrepareProject = { kind: FolderKind; name: string; folder: string; git: boolean; why: string };
export type PrepareProjectRequest = { caller: Caller; params: PrepareProject };
