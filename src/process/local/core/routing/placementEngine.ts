// Crew's stand-in for the left-out reason the ported start wakes read from upstream
// `src/core/routing/placementEngine.ts`, the placement mechanism.

import type { DeviceChip } from "../../shared/devices.ts";
import type { PlacementSystem, WorkSystem } from "../../shared/placement.ts";

export type LeftOutReason =
  | { kind: "system"; runs: PlacementSystem; heldTo: WorkSystem[] }
  | { kind: "chip"; runs: DeviceChip; heldTo: DeviceChip[]; heldOn?: WorkSystem }
  | { kind: "programs"; missing: string[] }
  | { kind: "project" };
