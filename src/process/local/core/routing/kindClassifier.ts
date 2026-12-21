// Crew's stand-in for the work a kind question reads, from upstream `src/core/routing/kindClassifier.ts`,
// the seam between task classification and its classifiers: what the question is asked about.

import type { Deliverable } from "../../../ported/shared/routingPolicy.ts";

export type KindInput = {
  taskId: string;
  title: string;
  goal: string;
  userWords: string;
  deliverable?: Exclude<Deliverable, "operation">;
  constraints?: string;
  repoName?: string;
  delivery?: string;
  basis?: { key: string; title: string; outcomeHead: string };
};
