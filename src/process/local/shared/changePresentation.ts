// Crew's stand-in for upstream `src/shared/changePresentation.ts`, the change story's zod schemas.
// The ported forge tools pass them to `zodParameter`, which upstream turns into the parameter's JSON
// Schema. The story's format is not ported: each schema here stands for its shape by name only, and
// a parameter built from one holds its description, not its shape.

/** A zod schema of the change story, named, with no shape. */
export type StoryShape = { readonly shapeOf: string };

export type ChangePresentationDraft = Readonly<Record<string, unknown>>;
export type PresentationRecovery = Readonly<Record<string, unknown>>;
export type StoryAround = Readonly<Record<string, unknown>>;

export const changePresentationDraftSchema: StoryShape = { shapeOf: "ChangePresentationDraft" };
export const presentationRecoverySchema: StoryShape = { shapeOf: "PresentationRecovery" };
export const storyAroundSchema: StoryShape = { shapeOf: "StoryAround" };
