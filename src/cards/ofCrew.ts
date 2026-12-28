// Which cards the screen of a group's leader shows, so that its list and the number on its row count the same ones.

import type { CardOwner } from "pomade-kit/cards";

import type { CardRow } from "./api.ts";

type Row = Extract<CardRow, { status: "ok" }>;
type OwnedBy<Kind extends CardOwner["kind"]> = { owner: Extract<CardOwner, { kind: Kind }> };
/** A card put up for a task, or the Group Leader's own: Crew makes a group the owner of a card only for the session it knows as that Group Leader. */
export type CardOfCrew = (Row & OwnedBy<"project"> & { taskId: string }) | (Row & OwnedBy<"group">);

/** One of the Owner's own agent, and one Crew cannot read, are not of a crew. */
export const isOfCrew = (row: CardRow): row is CardOfCrew => row.status === "ok" && (row.owner?.kind === "group" || (row.taskId !== null && row.owner?.kind === "project"));

/** It waits on the Owner. */
export const isWaiting = ({ state }: CardOfCrew): boolean => state === "open";

const GROUP_SCOPE = "group:";
/** Stands for a project's id where a call names whose card it is: the group whose Group Leader put it up. */
export const groupScope = (groupId: string): string => `${GROUP_SCOPE}${groupId}`;
/** The group that such an id stands for; undefined for a project's. */
export const groupOfScope = (projectId: string): string | undefined => (projectId.startsWith(GROUP_SCOPE) ? projectId.slice(GROUP_SCOPE.length) : undefined);
