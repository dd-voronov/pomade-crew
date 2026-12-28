// Crew's stand-in for the pause class the ported notice wakes read from upstream
// `src/core/orchestrator/seat.ts`, the Group Leader's seat mechanism.

import type { CutOffClass } from "../../shared/authFailure.ts";

export type SeatPauseClass = CutOffClass | "client" | "unavailable";
