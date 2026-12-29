// The workspace's First Mate as a whole: its record, its desk, and the ways between it and the groups' engines. While it
// is switched off it takes no message and begins no run of a model. A run that goes on ends, what groups have goes on to its
// end and can be called back, and all that waits is there when it is on again.

import { relative } from "node:path";

import type { EnginePassedRequests } from "../../engine/contract.ts";
import type { DoneAnswer, FileAnswer, FilesAnswer } from "../../firstMate/api.ts";
import type { GroupList } from "../../groups/api.ts";
import { FAILED_NEWS, HOLDS_NEWS, STARTED_NEWS } from "../engine/engines.ts";
import { deliveryTo, type DeliveryOptions } from "./delivery.ts";
import type { Answerer } from "./answer.ts";
import { type Desk, deskOf, type DeskOptions } from "./desk.ts";
import { folderFiles } from "./folder.ts";
import type { Lines } from "./lines.ts";
import { lookedUp, type Mention, mentionsIn, sameNumber } from "./mentions.ts";
import { requestsIn } from "./record.ts";
import type { Router } from "./router.ts";
import { type Leg, sentText } from "./shapes.ts";

const OFF = "The First Mate is switched off.";
/** The most a leader is given to read beside one request. */
const BESIDE_MAX = 8000;
/** What says that something may go now that could not. */
const GOES_ON: readonly string[] = [STARTED_NEWS, HOLDS_NEWS, FAILED_NEWS];

export type WorkspaceMateOptions = DeliveryOptions & {
  workspace: string;
  isOn: () => boolean;
  router: Router;
  answerer: Answerer;
  groups: () => Promise<GroupList>;
  knows: DeskOptions["knows"];
  waiting: DeskOptions["waiting"];
  changed: () => void;
  say: (words: string) => void;
};

export type WorkspaceMate = Pick<Desk, "send" | "pick" | "addFiles" | "callBack" | "switchTo" | "draft" | "sendDraft" | "dropDraft" | "look" | "groupsAre" | "stop"> & {
  isOn: () => boolean;
  /** It was switched on or off. */
  turned: () => void;
  /** What it keeps, for the screens. */
  kept: Lines & { problem: () => string | undefined; /** A file of the Owner's, with its bytes when it is a picture. */ file: (id: string) => FileAnswer; /** What lies in the folder of the Owner's files. */ files: () => FilesAnswer };
  /** The Owner takes a file out of that folder. */
  deleteFile: (name: string) => DoneAnswer;
  hindrance: () => string | undefined;
  /** For a group's engine as it starts. */
  passedOf: (groupId: string) => EnginePassedRequests;
  /** The messages a group's leader is told came this way: those it has not taken up yet. */
  openIn: (groupId: string) => string[];
  /** What those messages mention, and the conversations they were written in, for the leader to know; "" without any. */
  besideIn: (groupId: string) => string;
  /** What an engine told (`EnginesOptions.news`). */
  heard: (groupId: string, channel: string) => void;
};

export function workspaceMate({ workspace, isOn, router, answerer, groups, knows, waiting, states, engineOf, changed, say }: WorkspaceMateOptions): WorkspaceMate {
  const record = requestsIn({ workspace, changed, say });
  const none = (): Promise<{ ok: false; why: string }> => Promise.resolve({ ok: false, why: OFF });
  /** What begins runs, while it is on. */
  const asked: Router & Answerer = {
    sort: (...given) => (isOn() ? router.sort(...given) : none()),
    again: (...given) => (isOn() ? router.again(...given) : none()),
    answer: (...given) => (isOn() ? answerer.answer(...given) : none()),
  };
  const desk = deskOf({ record, router: asked, answerer: asked, delivery: deliveryTo({ states, engineOf }), groups, knows, waiting, changed, say });
  const legsIn = (groupId: string): Leg[] => record.requests().flatMap(({ legs }) => legs.filter(({ group }) => group === groupId));
  const isCalledBack = ({ state }: Leg): boolean => state === "calling-back" || state === "called-back";
  const isOpen = ({ state }: Leg): boolean => state === "sending" || state === "there";

  const beside = (askId: string): string => {
    const request = record.requests().find(({ legs }) => legs.some((leg) => leg.askId === askId));
    if (!request) return "";
    const from: Mention[] = request.from ? [{ kind: "conversation", number: request.from.number }] : [];
    const mentions = [...from, ...mentionsIn(sentText(request)).filter((each) => !sameNumber(each, "request", request) && !from.some((other) => sameNumber(each, "conversation", other)))];
    return mentions.length === 0 ? "" : `Beside message ${askId}:\n${lookedUp(record, mentions, BESIDE_MAX, "First Mate")}`;
  };
  const openIn = (groupId: string): string[] => legsIn(groupId).filter(isOpen).map(({ askId }) => askId);
  const file = (id: string): FileAnswer => {
    const found = record.file(id);
    const path = found && record.copies.pathOf(found);
    if (!found || path === undefined) return { status: "missing" };
    const { type } = found;
    const data = type === undefined ? undefined : record.copies.read(found)?.toString("base64");
    return { status: "ok", file: found, path: relative(workspace, path), ...(type !== undefined && data !== undefined ? { picture: { type, data } } : {}) };
  };
  const isOff: { status: "refused"; reason: string } = { status: "refused", reason: OFF };

  const passedOf = (groupId: string): EnginePassedRequests => ({
    isServed: () => isOn() || legsIn(groupId).some((leg) => isOpen(leg) || leg.state === "calling-back"),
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
    send: (...given) => (isOn() ? desk.send(...given) : isOff),
    pick: (...given) => (isOn() ? desk.pick(...given) : Promise.resolve(isOff)),
    switchTo: (...given) => (isOn() ? desk.switchTo(...given) : Promise.resolve(isOff)),
    addFiles: (...given) => (isOn() ? desk.addFiles(...given) : isOff),
    draft: (...given) => (isOn() ? desk.draft(...given) : isOff),
    sendDraft: (...given) => (isOn() ? desk.sendDraft(...given) : isOff),
    dropDraft: (...given) => (isOn() ? desk.dropDraft(...given) : isOff),
    turned() {
      desk.look();
      changed();
    },
    kept: { ...desk.lines, problem: record.problem, file, files: () => folderFiles(record) },
    deleteFile(name) {
      try {
        record.deletes(name);
        return { status: "done" };
      } catch (error) {
        return { status: "refused", reason: `${name} was not deleted: ${error instanceof Error ? error.message : String(error)}` };
      }
    },
    hindrance() {
      const why = desk.hindrance();
      // Right after it was switched on, the last look still says that it is off.
      return isOn() && why !== OFF ? why : undefined;
    },
    passedOf,
    openIn,
    besideIn: (groupId) => openIn(groupId).map(beside).filter((text) => text !== "").join("\n\n"),
    heard(groupId, channel) {
      if (GOES_ON.includes(channel)) desk.look();
      else desk.heard(groupId);
    },
  };
}
