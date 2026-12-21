import { z } from "../../local/zod.ts";

/**
 * The work shape and the tier policy over it (captain-approved design
 * 2026-09-18, `fm3000-intelligence-bucket-routing-s1/report.md` sections
 * 3-5). The eight rules the captain locked are not eight model
 * preferences: they are ONE deterministic table over three facts about a
 * piece of work - what KIND it is, whether it is grounded in an
 * established spec or reproduction (`basis`), and whether a weaker
 * attempt already failed (`escalation`). This module is the shared home
 * of that vocabulary, the way `STARTER_SLOTS` is the shared home of the
 * slot seed: a later user-override record (deferred, S6) reads the same
 * definition.
 *
 * Nothing here reads a task's text and nothing here picks a model. The
 * kind arrives from a `KindClassifier` (`src/core/routing/kindClassifier.ts`),
 * the table lives in `src/core/routing/policy.ts`, and everything under
 * the tier - slots, the fallback ladder, the premium boundary, pins,
 * spend-priority ranking - is untouched.
 */

/**
 * What a piece of work IS. Retrieval - a fact, or a how or why, read from
 * what the app can already read - is separate from research and reproduction
 * (FI3-1238, widened by INF-1430). `review` is the host's alone (delivery rigor phase 2): an independent
 * read of another task's pull request, stamped `kind_source: host:review`
 * and never a classifier's answer.
 */
export const workKindSchema = z.enum([
  "plan",
  "research",
  "retrieval",
  "reproduce",
  "implement",
  "fix",
  "chore",
  "review",
  "unclear",
]);
export type WorkKind = z.infer<typeof workKindSchema>;


/** The kinds a classifier may actually assert; `unclear` is its abstention. */
export const CLASSIFIABLE_KINDS = [
  "plan",
  "research",
  "retrieval",
  "reproduce",
  "implement",
  "fix",
  "chore",
] as const satisfies ReadonlyArray<WorkKind>;

