// Crew's stand-in for the comment fact type the ported delivery wakes read from upstream
// `src/shared/pullComments.ts`.

export type PullCommentFact = {
  id: number;
  kind: "comment" | "line" | "review";
  author: string;
  relation: string;
  path?: string;
  line?: number;
  replyTo?: number;
};
