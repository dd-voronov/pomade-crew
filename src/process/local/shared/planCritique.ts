// Crew's stand-in for the finding type the ported plan critique words read from upstream
// `src/shared/planCritique.ts`, whose schema and verdict reading are the report intake's mechanism.

export type PlanCritiqueFinding = {
  id: string;
  seriousness: "serious" | "worth-raising";
  where: string;
  sentence: string;
  instead: string;
  way: "change-plan" | "ask-captain";
  evidence: string;
};
