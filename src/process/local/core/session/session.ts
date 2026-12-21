// Crew's stand-in for the renewal types the ported messages read from upstream
// `src/core/session/session.ts`, the agent session's mechanism.

/** What moved inside a renewed conversation's prompt, when its record could tell. */
export type RenewalParts = { update?: boolean; tools?: true; words?: true };

/** Why a crewmate's conversation was renewed. */
export type SessionRenewal = {
  from: string;
  changed: readonly ("prompt" | "instructions")[];
  parts?: RenewalParts;
};
