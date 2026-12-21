// Crew's stand-in for the provider view type the ported provider catalog reads from upstream
// `src/shared/providers.ts`, which upstream derives from a zod schema: a catalog entry's placement.

export type ProviderView = { tier: "subscription" | "key" | "escape_hatch" };
