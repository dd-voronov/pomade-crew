// What Crew's backend answers about standing directions (the manifest's `api`): the names and shapes its screen and
// its command share with it. Types and names only, so any side may read it.

import type { Caller } from "../cards/api.ts";

export const DIRECTION_METHODS = {
  /** `DirectionsRequest` → `DirectionsAnswer`: the lines for every group and those of one group, as one list. */
  list: "directions.list",
  /** `DirectionRequest` → `ReviewedAnswer`: the Owner approves a new line. */
  keep: "directions.keep",
  /** `DirectionRequest` → `ReviewedAnswer`: the Owner turns a new line down; it is gone and remembered. */
  dismiss: "directions.dismiss",
  /** `DirectionRequest` → `ReviewedAnswer`: the Owner deletes any line; it is remembered. */
  delete: "directions.delete",
  /** `EditRequest` → `EditedAnswer`: the Owner's words for a line, which is approved by that. */
  edit: "directions.edit",
  /** `MoveRequest` → `EditedAnswer`: the Owner puts a line into the other list, which approves it. */
  move: "directions.move",
  /** `ChangeRequest` → `CrewmateAnswer`: the Group Leader adds, replaces or removes a line. */
  change: "directions.change",
  /** `{ caller }` → `ServedAnswer`: the Group Leader reads the lines, and those it is not to suggest again. */
  read: "directions.read",
} as const;

/** Published when a line of any list may have changed, by Crew or by hand; the payload is `{}`. */
export const DIRECTIONS_CHANGED = "directions.changed";

/** Whom a line reaches; the Group Leader reads every one. */
export type Reach =
  /** Every crewmate, whatever its group. */
  | { to: "everywhere" }
  /** Every crewmate of the group. */
  | { to: "group" }
  /** The crewmates of one project. `id` is null when there is no such project, and the line then reaches no crewmate. */
  | { to: "project"; id: string | null; name: string }
  | { to: "first-mate" };

export type Direction = {
  /** Made of the line's list, reach and words: a line that was changed is another one. */
  id: string;
  text: string;
  reach: Reach;
  /** The list it is in: the one for every group, or the group's own. */
  list: "everywhere" | "group";
  /** Nobody has approved it yet: guidance, and no permission. */
  isNew: boolean;
  /** Of a new line: who suggested it, "the Group Leader" or "the crewmate of QUIZ-3", and why. */
  suggestedBy?: string;
  why?: string;
};

export type DirectionsRequest = { groupId: string };
/** `lines`: the new ones first, else in the order of the lists. `files` are relative to the workspace. */
export type DirectionsAnswer = { status: "ok"; lines: Direction[]; newCount: number; files: { everywhere: string; group: string } } | { status: "missing" };

export type DirectionRequest = { groupId: string; id: string };
export type ReviewedAnswer =
  | { status: "done" }
  /** The line is not there as it was read: it was changed or taken away meanwhile. */
  | { status: "gone" }
  /** Dismiss is for a new line. */
  | { status: "refused"; refusal: string }
  /** Pomade has no such top-level group. */
  | { status: "missing" };

/** `seen`: the ids of all the lines the Owner had before them. By them a line that was changed by hand meanwhile is found. */
export type EditRequest = DirectionRequest & { text: string; seen: string[] };
/** Only a line for a whole group or for every group moves; one for a project or the Group Leader alone is refused. */
export type MoveRequest = DirectionRequest & { to: Direction["list"]; seen: string[] };
/** `refused` is a sentence for the Owner. */
export type EditedAnswer =
  /** The id the line has now. */
  | { status: "done"; id: string }
  /** The line is not there as it was read, and nothing was written; `now`: what became of it, as far as Crew can tell. */
  | { status: "gone"; now?: Direction }
  | { status: "refused"; refusal: string }
  | { status: "missing" };

/** The scope words of the command: `everywhere`, `group`, `captain`, or a project's id or name. */
export type DirectionChange =
  | { op: "add"; text: string; scope: string; from?: string; why?: string; suggested_by?: string }
  | { op: "replace"; id: string; text: string; scope?: string; from?: string; why?: string; suggested_by?: string }
  | { op: "remove"; id: string; from?: string };
export type ChangeRequest = { caller: Caller; params: DirectionChange };

/**
 * Where the Owner's own words for a line were heard, by Crew's record; `window` is the Owner's hand in the list on
 * Crew's screen: Keep, an edit or a move. An
 * engine's Group Leader also hears them in the message of its `turn`, in a task's `crewmate-tab`, and in the Owner's
 * `standing` reply on a task.
 */
export type Heard = { from: "card"; card: string } | { from: "message"; message: string } | { from: "window" } | { from: "turn" } | { from: "crewmate-tab" | "standing"; task: string };

/** A line the Owner turned down, deleted, or had taken away. */
export type TurnedDown = { text: string; at: number; how: "dismissed" | "deleted" | "removed" };
/** `heard` is absent on a line nobody approved, and on one that stands as approved in the file alone. */
export type ServedAnswer = { status: "ok"; lines: (Direction & { heard?: Heard })[]; turnedDown: TurnedDown[] } | { status: "refused"; refusal: string };
