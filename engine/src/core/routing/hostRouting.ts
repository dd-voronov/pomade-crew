import type { Slot } from "@shared/quota";
import type { ThinkingLevel } from "../session/session";

/**
 * The host's hand in which model work runs on. The levels themselves are in
 * the slot record, where the host writes them (`ModelSlots.setSlotMembership`).
 */
export type HostRouting = {
  /**
   * Settles before each time models are weighed, once what the host knows of
   * them now is in the slot record and the quota readings. Never rejects.
   */
  ready: () => Promise<void>;
  /** Why no work may start on any model now, in words the first mate reads; asked after `ready`. */
  refuses: () => string | undefined;
  /** The levels tried for one, in order, itself first. */
  levels: (asked: Slot) => readonly Slot[];
  /** The effort of the first mate's answer to the captain, asked at each turn. */
  firstmateEffort: () => ThinkingLevel | undefined;
};
