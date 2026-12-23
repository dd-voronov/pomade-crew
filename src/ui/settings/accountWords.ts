// The crew's account in the settings' words.

import type { AccountLimitState, AccountState } from "../../engine/api";
import { untilTime } from "../core/time";
import { capital } from "./choices";

type SignedIn = Extract<AccountState["login"], { status: "signed-in" }>;

/** "Claude Max", and the organisation unless its name only repeats the e-mail. */
export function planWords({ plan, organization, email }: SignedIn): string {
  const org = organization && !(email && organization.toLowerCase().includes(email.toLowerCase())) ? organization : undefined;
  return [plan ? `Claude ${plan}` : "Claude", org].filter(Boolean).join(" · ");
}

/** A limit used to this share of one is worth a line. */
const NEAR = 0.9;

/** Which limit it is, as Claude's own names for them say. */
function limitName(about: string): string {
  if (about === "five_hour") return "5-hour limit";
  if (about === "seven_day") return "weekly limit";
  const model = /^(?:seven_day_|model:)([a-z]+)/.exec(about)?.[1] ?? /^claude-([a-z]+)/.exec(about)?.[1];
  return model ? `limit of ${capital(model)}` : "limit";
}

/** What of the limits holds the crew back, or soon will. One that ended the login is the sign-in's own state. */
export function limitWords(limits: readonly AccountLimitState[], now: number): { text: string; used: boolean }[] {
  const words = limits.flatMap(({ kind, about, refused, resetsAt, used }) => {
    if (kind === "cut-off" && about === "signed_out") return [];
    const until = resetsAt === undefined ? "" : ` until ${untilTime(resetsAt, now)}`;
    if (kind === "cut-off" && about === "refused") return [{ text: `Claude refuses this account${until}`, used: true }];
    if (refused) return [{ text: `The ${limitName(about)} is used up${until}`, used: true }];
    return used !== undefined && used >= NEAR ? [{ text: `${Math.floor(used * 100)}% of the ${limitName(about)} is used${resetsAt === undefined ? "" : `, back at ${untilTime(resetsAt, now)}`}`, used: false }] : [];
  });
  // A cut-off and a reading may tell of the same limit.
  return words.filter(({ text }, index) => words.findIndex((each) => each.text === text) === index);
}

export const stopWords = (crewmates: number): string =>
  crewmates === 0 ? "The crew then waits until you sign in again." : crewmates === 1 ? "1 crewmate stops at once. Its work is kept." : `${crewmates} crewmates stop at once. Their work is kept.`;

/** Why a sign-in failed once the code was given. Only Claude Code's own words tell a bad code from, say, a lost network. */
export const failedWords = (said: string): string =>
  /\b(invalid|expired)\b/i.test(said) ? "Claude did not take this code. A code works once, for a few minutes." : "The sign-in did not work. Get a new code and try again.";
