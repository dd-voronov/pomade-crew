// Crew's stand-in for the after-merge step types the ported wakes read from upstream
// `src/shared/afterMerge.ts`.

export type AfterMergeDoer = "crewmate" | "firstmate";

export type FiledAfterMergeStep = {
  key: string;
  title: string;
  skipped?: string;
  holds?: string[];
};

export type FirstmateAfterMergeStep = { title: string; goal: string; why?: string; key?: string };

export type RaisedRequiredAction = { key: string; title: string };

export type AfterMergeShown = {
  title: string;
  goal?: string;
  key?: string;
  waitsFor?: string[];
  doer?: AfterMergeDoer;
  uses?: string;
};
