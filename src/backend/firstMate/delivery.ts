// How a request reaches the leader of a group. The group's engine is behind it.

import type { GroupName } from "./record.ts";

/** `askId` names the message in that engine for good: handed over again under the same one, it is not a second message. */
export type Handover = { askId: string; group: GroupName; text: string };
/** `waits`: the engine did not get it yet, a sentence for the Owner. */
export type HandedOver = "there" | { waits: string };

export type Delivery = { handOver: (message: Handover) => Promise<HandedOver> };
