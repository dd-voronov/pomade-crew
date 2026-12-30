// Small texts of the Group Leader's screen: times, tokens, models and a project's letters.

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { StartingAgent } from "../../tasks/onScreen";

const MINUTE = 60_000;

/** `2 d 4 h`, `1 h 12 min`, `8 min`: the two largest units, whole minutes. */
export function timeWords(ms: number): string {
  const minutes = Math.floor(ms / MINUTE);
  const [days, hours, left] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60];
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return left > 0 ? `${hours} h ${left} min` : `${hours} h`;
  return `${left} min`;
}

export const tokenWords = (tokens: number): string => (tokens < 1000 ? String(tokens) : `${Math.round(tokens / 1000)}k`);

/** A share of the context as Inside and the line of a session have it: `54%`, `7.4%`. */
export function shareWords(tokens: number, max: number): string {
  const percent = max > 0 ? (tokens / max) * 100 : 0;
  return tokens > 0 && percent < 0.1 ? "<0.1%" : `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

/** From where on a context is nearly full, and from where it is about to be summed up. */
export const levelOf = (percent: number): "raised" | "high" | undefined => (percent >= 85 ? "high" : percent >= 70 ? "raised" : undefined);

/** `$50`, `$37.90`. */
export const dollarWords = (usd: number): string => `$${usd.toFixed(2).replace(/\.00$/, "")}`;

/** `$50.00`, `$37.90`: where sums stand beside each other. */
export const exactDollars = (usd: number): string => `$${usd.toFixed(2)}`;

export const planWords = (plan: { done: number; of: number } | undefined): string => (plan ? `${plan.done} of ${plan.of} done` : "No plan yet");

/** A specialist's role by its folder's name: `tax-advisor` as "Tax advisor". */
export const roleWords = (specialist: string): string => specialist.replace(/[-_]+/g, " ").trim().replace(/^./, (first) => first.toUpperCase());

/** A Claude model's full id as its name, `claude-opus-5-6` as "Opus 5.6"; another's id stays as it is. */
export function fullModelName(id: string): string {
  const [, family, major, minor] = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?(?:\[.*\])?$/.exec(id) ?? [];
  if (family === undefined || major === undefined) return id;
  return `${family.slice(0, 1).toUpperCase()}${family.slice(1)} ${major}${minor === undefined ? "" : `.${minor}`}`;
}

/** Why there is no terminal of an agent's to show; undefined with a tab, also one whose agent does not run: Pomade brings a tab that waits after a restart back when a popup shows it. */
export function noTerminal({ hasTab, started }: { hasTab: boolean; started: boolean }): string | undefined {
  if (hasTab) return undefined;
  return started ? "Its session is not open in any tab" : "It has not started";
}

/** Who started an agent or wrote its task down: a task by its key, a program by its title. */
export const agentName = ({ is, task }: StartingAgent): string => (is === "owner" ? "you" : is === "mate" ? "Group Leader" : is === "program" ? withoutCodeMarks(task?.title ?? "a program") : (task?.key ?? (is === "lead" ? "a team lead" : "a crewmate")));

/** Two letters of a project's name: of its first two words, else its first two. */
export function lettersOf(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
  const [first = "", second] = words;
  return (second === undefined ? first.slice(0, 2) : `${first.slice(0, 1)}${second.slice(0, 1)}`).toUpperCase();
}
