export { FOLDER_REPAIR_TITLE, PULL_REPAIR_TITLE } from "./inPlaceBriefs";

/**
 * How a builder fixes a reviewer's findings (the ported no-mistakes fixer
 * preamble, contract v3.5). The findings wake names it for the steer
 * (`wakes.ts`): a review happens at any care, so no brief carries it.
 */
export const REVIEW_FIX_RULES =
  "double-check each finding is legitimate before changing code, identify all sibling sites of the broken invariant, repair the whole defect class with one small correction rather than new machinery, retrace normal callers, never resolve a finding by reverting the author's intentional change, never implement a finding the captain declined or undo a fix the captain chose merely to satisfy an earlier goal, and verify each is resolved";

