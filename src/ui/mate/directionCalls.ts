// The screen's calls to Crew's backend about a group's standing directions, and the lists read again as they change.

import type { HostClient } from "pomade-kit/sdk";
import { useCallback } from "react";

import { APP_ID } from "../../app";
import { DIRECTION_METHODS, type DirectionRequest, DIRECTIONS_CHANGED, type DirectionsAnswer, type DirectionsRequest, type ReviewedAnswer } from "../../directions/api";
import { GROUPS_CHANGED } from "../../groups/api";
import { type Loaded, useLoaded } from "../core/backend";
import { act } from "./crewCalls";

const never = () => false;
/** A project's name and its group are part of what a line says. */
const EVENTS = [DIRECTIONS_CHANGED, GROUPS_CHANGED] as const;

export function useDirections(host: HostClient, groupId: string): { loaded: Loaded<DirectionsAnswer>; reload: () => void } {
  const load = useCallback(() => host.apps.call(APP_ID, DIRECTION_METHODS.list, { groupId } satisfies DirectionsRequest) as Promise<DirectionsAnswer>, [host, groupId]);
  return useLoaded(host, load, never, undefined, EVENTS);
}

const NOT = { keep: "The line was not kept", dismiss: "The line was not dismissed", delete: "The line was not deleted" } as const;
export type Review = keyof typeof NOT;

/** Answers why it was not done, or undefined once it is. */
export const review = (host: HostClient, how: Review, request: DirectionRequest): Promise<string | undefined> =>
  act(NOT[how], async () => {
    const said = (await host.apps.call(APP_ID, DIRECTION_METHODS[how], request)) as ReviewedAnswer;
    switch (said.status) {
      case "done":
        return undefined;
      case "gone":
        return `${NOT[how]}: it was changed or removed meanwhile. The list shows what there is now.`;
      case "refused":
        return `${NOT[how]}. ${said.refusal}`;
      case "missing":
        return `${NOT[how]}. Pomade does not have this group any more.`;
    }
  });
