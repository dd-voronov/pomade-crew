// Crew's stand-in for the placement types the ported start wakes read from upstream
// `src/shared/placement.ts`, which upstream derives from zod schemas.

import type { DeviceChip } from "./devices.ts";

export type WorkSystem = "macos" | "linux" | "windows";
export type PlacementSystem = "macos" | "linux";

export type PlacementRequirements = {
  systems?: PlacementSystem[];
  chips?: DeviceChip[];
  tools?: string[];
  profile?: string;
};
