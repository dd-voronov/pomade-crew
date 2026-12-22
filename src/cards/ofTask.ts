// Which cards the screen of a group's first mate shows, so that its list and the number on its row count the same ones.

import type { CardOwner } from "pomade-kit/cards";

import type { CardRow } from "./api.ts";

export type CardOfTask = Extract<CardRow, { status: "ok" }> & { owner: Extract<CardOwner, { kind: "project" }>; taskId: string };

/** A card put up for a task. One of the Owner's own agent, and one Crew cannot read, are not of a crew. */
export const isOfTask = (row: CardRow): row is CardOfTask => row.status === "ok" && row.taskId !== null && row.owner?.kind === "project";

/** It waits on the Owner. */
export const isWaiting = ({ state }: CardOfTask): boolean => state === "open";
