// Hands requests over to their groups, each leg that is `sending` in the record. One round goes after the other, and none
// waits for a run of the model: what the Owner chose goes at once.

import type { Delivery } from "./delivery.ts";
import { namesOf, toHand } from "./files.ts";
import type { Requests } from "./record.ts";
import { isNothing, type Request, sentText } from "./shapes.ts";

export type Handing = {
  /** A round: what is `sending`, the oldest first. */
  all: () => Promise<void>;
  /** The same, for one who does not wait for it. */
  now: () => void;
  /** Settles once its engine is not being handed this one any more. */
  settled: (askId: string) => Promise<unknown>;
  /** Why it has not reached its leader. */
  waits: (askId: string) => string | undefined;
  forget: (askId: string) => void;
};

export type HandingOptions = { record: Requests; delivery: Pick<Delivery, "handOver">; signal: AbortSignal; startedAt: number; changed: () => void; say: (words: string) => void };

export function handingOf({ record, delivery, signal, startedAt, changed, say }: HandingOptions): Handing {
  const waits = new Map<string, string>();
  /** Those an engine is being handed this moment. */
  const onItsWay = new Map<string, Promise<unknown>>();
  /** Behind one that waits, the others to the same group wait too: a leader hears the Owner in the order they wrote. */
  const round = async (): Promise<void> => {
    const legs = record.requests().flatMap((request) => request.legs.flatMap((leg) => (leg.state === "sending" ? [{ request, leg }] : [])));
    const blocked = new Map<string, string>();
    /** By the Owner's last word on where it goes, or on it at all. */
    const isLeft = ({ request, leg }: (typeof legs)[number]): boolean => (leg.by === "owner" ? leg.at : request.at) < startedAt;
    const writtenTo = new Set(legs.filter((each) => !isLeft(each)).map(({ leg }) => leg.group));
    const presentLeg = (id: string, askId: string): Request["legs"][number] | undefined => record.request(id)?.legs.find((each) => each.askId === askId);
    for (const { request, leg } of legs.sort((a, b) => a.leg.at - b.leg.at)) {
      if (signal.aborted) return;
      // It may have come back while those before it were handed over.
      if (presentLeg(request.id, leg.askId)?.state !== "sending") continue;
      let why = blocked.get(leg.group);
      if (why === undefined) {
        try {
          const handing = delivery.handOver({ askId: leg.askId, group: { id: leg.group, name: leg.groupName }, text: sentText(request), files: () => toHand(record.copies, request.files ?? []), isLeft: !writtenTo.has(leg.group) });
          onItsWay.set(leg.askId, handing);
          const end = await handing.finally(() => onItsWay.delete(leg.askId));
          // It may have moved on by itself meanwhile: the leader can be quicker than this answer.
          if (end === "there" && presentLeg(request.id, leg.askId)?.state === "sending") record.leg(leg.askId, { state: "there" });
          if (end !== "there" && "waits" in end) why = end.waits;
          if (end !== "there" && "gone" in end && presentLeg(request.id, leg.askId)?.state === "sending") {
            // The copies never come back. The Owner says whether it goes without them, and no other request waits for that.
            const left = (request.files ?? []).filter((file) => !end.gone.includes(file));
            const words = `Crew’s copy of ${namesOf(end.gone)} is gone, so nothing went to ${leg.groupName}. ${isNothing({ ...request, files: left }) ? "Nothing else was in this request: send the files again." : "Pick a group to send the rest, or write anew with the files."}`;
            record.goesOn(request.id, { asks: { likely: [leg.group], why: words } }, { ends: words, loses: end.gone });
          }
        } catch (error) {
          why = `It could not be handed over: ${error instanceof Error ? error.message : String(error)}`;
        }
      }
      if (why === undefined) waits.delete(leg.askId);
      else {
        blocked.set(leg.group, why);
        if (waits.get(leg.askId) !== why) {
          waits.set(leg.askId, why);
          changed();
        }
      }
    }
  };
  let handing: Promise<void> = Promise.resolve();
  const all = (): Promise<void> => (handing = handing.then(round, round));
  return {
    all,
    now: () => void all().catch((error: unknown) => say(`a request was not handed over: ${String(error)}`)),
    settled: async (askId) => onItsWay.get(askId)?.catch(() => undefined),
    waits: (askId) => waits.get(askId),
    forget: (askId) => void waits.delete(askId),
  };
}

