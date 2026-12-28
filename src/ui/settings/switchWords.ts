// What the settings say of a switch of the crew's way of working.

import type { Sessions } from "../../engine/api";
import type { SwitchHold, SwitchHolder, SwitchLook, SwitchMate, SwitchWork } from "../../engine/switchApi";

export const WAY_NAME: Record<Sessions, string> = { terminals: "Pomade’s terminals", own: "Crew’s own sessions" };
export const WAY_ABOUT: Record<Sessions, string> = {
  terminals: "Each Group Leader and crewmate is an agent in a terminal tab.",
  own: "Each works inside Crew, on one Claude account. You follow it on Crew’s screens.",
};
export const HOLD_WORDS: Record<SwitchHold, string> = { working: "Working", command: "Its command is running", landing: "Its merge is landing" };

type Count = SwitchLook["waits"];
const count = (many: number, what: string, space = " "): string => `${many}${space}${what}${many === 1 ? "" : "s"}`;
const parts = ({ tasks, cards }: Count, space?: string): string[] => [...(tasks > 0 ? [count(tasks, "task", space)] : []), ...(cards > 0 ? [count(cards, "card", space)] : [])];
const isOne = ({ tasks, cards }: Count): boolean => tasks + cards === 1;
/** "Shop, School and Home" */
const listed = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`);
const owner = (name: string): string => (/s$/i.test(name) ? `${name}’` : `${name}’s`);
const matesOf = (mates: readonly SwitchMate[]): string => `The Group Leader${mates.length === 1 ? "" : "s"} of ${listed(mates.map(({ name }) => name))}`;

/** "5 tasks and 2 cards wait there"; undefined when nothing does. */
export const waitsWords = (waits: Count): string | undefined => (waits.tasks + waits.cards === 0 ? undefined : `${listed(parts(waits))} ${isOne(waits) ? "waits" : "wait"} there`);

export const workWords = (work: SwitchWork): string => parts(work).join(", ");

/** Said over the groups; undefined when nothing stays. */
export function staysWords(stays: readonly SwitchWork[], on: Sessions): string | undefined {
  const all = { tasks: stays.reduce((sum, { tasks }) => sum + tasks, 0), cards: stays.reduce((sum, { cards }) => sum + cards, 0) };
  if (stays.length === 0) return undefined;
  // A number stays with its word.
  return `${listed(parts(all, "\u00a0"))} ${isOne(all) ? "stays" : "stay"} in ${WAY_NAME[on]} until you switch back:`;
}

export function heldWords(holders: readonly SwitchHolder[]): { title: string; text: string } {
  const many = holders.length;
  return {
    title: `Not now: ${many === 1 ? "a crewmate is" : `${many} crewmates are`} at work`,
    text: `You can switch once ${many === 1 ? "it is" : many === 2 ? "both are" : "all are"} done. A crewmate you pause doesn’t hold the switch.`,
  };
}

export function mateWords(mates: readonly SwitchMate[]): string {
  if (mates.length === 0) return "New Group Leaders begin with your next message, in a clean conversation.";
  const ends = mates.length === 1 ? `${matesOf(mates)} ends. A new one begins with your next message, in a clean conversation. The old conversation stays under Past conversations.` : `${matesOf(mates)} end. New ones begin with your next message, in a clean conversation. The old conversations stay under Past conversations.`;
  const busy = mates.filter(({ onTurn }) => onTurn);
  if (busy.length === 0) return ends;
  return `${ends} ${busy.length === 1 ? `${owner(busy[0]?.name ?? "")} Group Leader is` : `${matesOf(busy)} are`} on a turn, which is cut off.`;
}
