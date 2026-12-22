// What Crew's backend answers about the settings a group's first mate changes when the Owner asks (the manifest's `api`).
// The Owner changes them on Crew's screen, or in a project's `.crew/settings.json`. Types and names only.

import type { Caller } from "../cards/api.ts";
import type { Access, ProjectAccess } from "../groups/api.ts";
import type { Level } from "../tasks/models.ts";
import type { TaskDelivery, TaskRigor } from "../tasks/record.ts";

export const SETTINGS_METHODS = {
  /** `{ caller }` → `SettingsAnswer`. */
  read: "settings.read",
  /** `ChangeSettingsRequest` → `CrewmateAnswer`. */
  change: "settings.change",
} as const;

/** `from`: where the Owner asked for it, `message:<id>` or the id of a card they answered. */
export type SettingsChange =
  | { what: "project"; project: string; from: string; rigor?: TaskRigor; delivery?: TaskDelivery; access?: Access }
  | { what: "models"; level: Level; from: string; model?: string; effort?: string };
export type ChangeSettingsRequest = { caller: Caller; params: SettingsChange };

/** A project that works in its own folder ships nothing, so it has no rigor and no delivery. `problem`: its settings cannot be read. */
export type ProjectSettings = { id: string; name: string; access: Access; worksIn: ProjectAccess["worksIn"]; rigor?: TaskRigor; delivery?: TaskDelivery; problem?: string };
export type LevelSettings = { level: Level; name: string; model: string; effort: string };
/** `models` hold for every group. */
export type SettingsAnswer = { status: "ok"; projects: ProjectSettings[]; models: LevelSettings[] } | { status: "refused"; refusal: string };
