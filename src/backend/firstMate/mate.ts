// The workspace's First Mate as a whole: its record, its desk, and the ways between it and the groups' engines. While it
// is switched off it takes no message and asks no model, but what it took before goes on to its end.

import type { EnginePassedRequests } from "../../engine/contract.ts";
import type { GroupList } from "../../groups/api.ts";
import { FAILED_NEWS, HOLDS_NEWS, STARTED_NEWS } from "../engine/engines.ts";
import { deliveryTo, type DeliveryOptions } from "./delivery.ts";
import type { Answerer } from "./answer.ts";
import { type Desk, deskOf, type DeskOptions } from "./desk.ts";
import { type Leg, requestsIn } from "./record.ts";
import type { Router } from "./router.ts";

const OFF = "The First Mate is switched off.";
/** What says that something may go now that could not. */
const GOES_ON: readonly string[] = [STARTED_NEWS, HOLDS_NEWS, FAILED_NEWS];

export type WorkspaceMateOptions = DeliveryOptions & {
  workspace: string;
  isOn: boolean;
  router: Router;
  answerer: Answerer;
  groups: () => Promise<GroupList>;
  knows: DeskOptions["knows"];
  changed: () => void;
  say: (words: string) => void;
};

export type WorkspaceMate = Pick<Desk, "send" | "pick" | "callBack" | "look" | "groupsAre" | "stop"> & {
  isOn: boolean;
  /** For `firstMate.read`; undefined while it is off. */
  messages: { lines: Desk["lines"]; problem: () => string | undefined } | undefined;
  hindrance: () => string | undefined;
  /** For a group's engine as it starts; undefined when no request can come to it. */
  passedOf: (groupId: string) => EnginePassedRequests | undefined;
  /** The messages a group's leader is told came this way: those it has not taken up yet. */
  openIn: (groupId: string) => string[];
  /** What an engine told (`EnginesOptions.news`). */
  heard: (groupId: string, channel: string) => void;
};

export function workspaceMate({ workspace, isOn, router, answerer, groups, knows, states, engineOf, changed, say }: WorkspaceMateOptions): WorkspaceMate {
  const record = requestsIn({ workspace, changed, say });
  const none = (): Promise<{ ok: false; why: string }> => Promise.resolve({ ok: false, why: OFF });
  const off: Router & Answerer = { sort: none, again: none, answer: none };
  const desk = deskOf({ record, router: isOn ? router : off, answerer: isOn ? answerer : off, delivery: deliveryTo({ states, engineOf }), groups, knows, changed, say });
  const legsIn = (groupId: string): Leg[] => record.requests().flatMap(({ legs }) => legs.filter(({ group }) => group === groupId));
  const isCalledBack = ({ state }: Leg): boolean => state === "calling-back" || state === "called-back";
  const isOpen = ({ state }: Leg): boolean => state === "sending" || state === "there";

  const passed = (groupId: string): EnginePassedRequests => ({
    state(id) {
      const leg = legsIn(groupId).find(({ askId }) => askId === id);
      if (leg?.state === "back") return "back";
      if (leg && isCalledBack(leg)) return "called-back";
      return leg && (isOpen(leg) || leg.state === "taken") ? "open" : undefined;
    },
    sendBack: desk.sentBack,
  });

  return {
    ...desk,
    isOn,
    send: (text) => (isOn ? desk.send(text) : { status: "refused", reason: OFF }),
    pick: (...given) => (isOn ? desk.pick(...given) : Promise.resolve({ status: "refused", reason: OFF })),
    callBack: (...given) => (isOn ? desk.callBack(...given) : Promise.resolve({ status: "refused", reason: OFF })),
    messages: isOn ? { lines: desk.lines, problem: record.problem } : undefined,
    hindrance: () => (isOn ? desk.hindrance() : undefined),
    passedOf: (groupId) => (isOn || legsIn(groupId).some((leg) => isOpen(leg) || leg.state === "calling-back") ? passed(groupId) : undefined),
    openIn: (groupId) => legsIn(groupId).filter(isOpen).map(({ askId }) => askId),
    heard(groupId, channel) {
      if (GOES_ON.includes(channel)) desk.look();
      else desk.heard(groupId);
    },
  };
}
