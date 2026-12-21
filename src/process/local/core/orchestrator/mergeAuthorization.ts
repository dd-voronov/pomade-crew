// Crew's stand-in for the merge approval reader the ported merge gate's words call from upstream
// `src/core/orchestrator/mergeAuthorization.ts`, whose words are ported beside it. Upstream reads
// the newest version an approval covers through the task graph; Crew reads the same two facts.

import type { MergeAuthorization } from "../storage/taskRecords.ts";

/** The newest version the approval covers: the last it moved on to, else the one approved. */
export function candidateHead(authorization: MergeAuthorization): string {
  return authorization.lineage?.at(-1)?.toHead ?? authorization.approvedHead ?? "";
}
