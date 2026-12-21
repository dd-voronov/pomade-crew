import { z } from "../../local/zod.ts";

/** Speed is separate from intelligence, reasoning, account choice and care. */
export const crewSpeedSchema = z.enum(["standard", "fast", "ultrafast"]);
export type CrewSpeed = z.infer<typeof crewSpeedSchema>;
export const SPEED_NAMES: Record<CrewSpeed, string> = {
  standard: "Standard",
  fast: "Fast",
  ultrafast: "Ultrafast",
};
