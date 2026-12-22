// The typed index of the app-to-agent messages: every wake kind, by family, and every message
// worded outside the wakes. The compiler holds the wake index to every kind the ported wakes word.

import type { WakeIndex, WordEntry } from "./types.ts";
import { captainWakes } from "./wakes/captain.ts";
import { carrierWakes } from "./wakes/carrier.ts";
import { deliveryWakes } from "./wakes/delivery.ts";
import { idleWakes } from "./wakes/idle.ts";
import { jobWakes } from "./wakes/job.ts";
import { noticeWakes } from "./wakes/notice.ts";
import { outageWakes } from "./wakes/outage.ts";
import { quietLookWakes } from "./wakes/quietLook.ts";
import { reportWakes } from "./wakes/report.ts";
import { startWakes } from "./wakes/start.ts";
import { turnWakes } from "./wakes/turn.ts";
import { LIFTED_ENTRIES } from "./lifted.ts";
import { CREW_BRIEF_ENTRIES } from "./liftedBrief.ts";
import { DIRECTION_ENTRIES } from "./liftedDirections.ts";
import { FIRSTMATE_TASK_ENTRIES } from "./liftedFirstMate.ts";
import { CARD_PICTURE_ENTRIES } from "./liftedPictures.ts";
import { REPORT_INTAKE_ENTRIES } from "./liftedReport.ts";
import { TASK_CARD_ENTRIES } from "./liftedTaskCards.ts";
import { WORD_ENTRIES } from "./words.ts";

/** The wake families, each named by the ported module that words it. */
export const WAKE_FAMILIES = {
  wakes: carrierWakes,
  captainWakes,
  deliveryWakes,
  idleWakes,
  jobWakes,
  noticeWakes,
  outageWakes,
  quietLook: quietLookWakes,
  reportWakes,
  startWakes,
  turnWakes,
} as const;

/** Every wake kind, with who reads it, what occasions it, its plan step and made-up facts. */
export const WAKE_INDEX: WakeIndex = {
  ...carrierWakes,
  ...captainWakes,
  ...deliveryWakes,
  ...idleWakes,
  ...jobWakes,
  ...noticeWakes,
  ...outageWakes,
  ...quietLookWakes,
  ...reportWakes,
  ...startWakes,
  ...turnWakes,
};

/**
 * The messages worded outside the wakes: the word files, the refusals, the notes and the lifted
 * words, a crewmate's brief's among them.
 */
export const WORD_INDEX: readonly WordEntry[] = [
  ...WORD_ENTRIES,
  ...LIFTED_ENTRIES,
  ...REPORT_INTAKE_ENTRIES,
  ...CREW_BRIEF_ENTRIES,
  ...CARD_PICTURE_ENTRIES,
  ...TASK_CARD_ENTRIES,
  ...FIRSTMATE_TASK_ENTRIES,
  ...DIRECTION_ENTRIES,
];
