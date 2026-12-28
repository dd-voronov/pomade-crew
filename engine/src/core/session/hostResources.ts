import type { ProjectInstructions } from "./projectResources";

/** Who reads a project's instructions, by the name of the role's file. */
export type SessionRole = "crewmate" | "team-lead" | "specialist";

/**
 * What the host gives every coding session in place of what it would read of
 * its working copy by itself. One for the process, as the Claude Code folder
 * it names (`claude/hostFolder.ts`): every core in it works for one person.
 */
export type HostResources = {
  /** What a session in `cwd` reads as its project's instructions; asked at each attach. */
  instructions: (cwd: string, role: SessionRole) => ProjectInstructions | undefined;
  /** Folders of skills every session has, ahead of the working copy's own. */
  skillRoots: readonly string[];
};

let given: HostResources | undefined;

/** Named before the first core starts; with nothing named a session reads its working copy alone. */
export function nameHostResources(resources: HostResources | undefined): void {
  given = resources;
}

export function hostResources(): HostResources | undefined {
  return given;
}
