// A complete context says once how a later one reads, so the per-turn "changes" line stays a
// word (INF-10098); every context after a fold or a restart is complete again.
export const DELIVERY_COMPLETE =
  "complete: every saved section as it stands now; a section not listed is empty. A later context with delivery changes carries only what changed since the last context you read: a section or row not listed there is unchanged; changed rows replace the earlier row with the same id; removed names ids no longer current; removed_sections names sections now empty.";
export const DELIVERY_CHANGES = "changes";

