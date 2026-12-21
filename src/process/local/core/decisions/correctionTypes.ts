// Crew's stand-in for the correction types the ported notice wakes read from upstream
// `src/core/decisions/correctionTypes.ts`, which upstream derives from zod schemas.

export type CorrectionSource = {
  key: string;
  kind: "composer" | "card" | "crewmate-tab";
  at: number;
  taskId?: string;
  cardId?: string;
  observationId?: string;
  askId?: string;
  inboxId?: number;
};

type CorrectionOffer = {
  cardId: string;
  cardOfferId?: string;
  directionId: string;
  projectId: string;
  text: string;
  keepActionId: string;
  declineActionId: string;
  second?: { projectId: string; keepActionId: string };
  expectedRevision?: number;
  savedRevision?: number;
  until?: { taskId: string; key: string };
};

export type CorrectionInput = {
  kind: "correction-input";
  source: CorrectionSource;
  state: { facts: Record<string, unknown>; adapterText?: string };
  offer?: CorrectionOffer;
  previousOffers?: CorrectionOffer[];
  choiceOfferId?: string;
  explicitSourceId?: string;
};

export type CorrectionReview = {
  kind: "correction-review";
  inputId: number;
  source: CorrectionSource;
  saved?: true;
  selected?: true;
  retry?: true;
};
