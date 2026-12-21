// Crew's stand-in for the approval mode type the ported crewmate prompt reads from upstream
// `src/shared/approvalMode.ts`, which upstream derives from a zod schema of the app's settings.

export type ApprovalMode = "full" | "auto" | "ask";
