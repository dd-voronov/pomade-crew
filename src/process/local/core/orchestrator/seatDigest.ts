// Crew's stand-in for the turn digest type the ported notice wakes read from upstream
// `src/core/orchestrator/seatDigest.ts`.

export type SeatDigestTurn = {
  trigger: "captain" | "operation";
  asked?: string;
  tools: string[];
  said?: string;
  failed?: boolean;
};
