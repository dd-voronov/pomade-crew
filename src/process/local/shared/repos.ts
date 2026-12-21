// Crew's stand-in for the repository types the ported text reads from upstream
// `src/shared/repos.ts`, which upstream derives from zod schemas. A refusal names a repository
// by its id and name; a brief names how its work ships.

export type RepoView = { id: string; name: string };

/** How finished work on a repository ships: a pull request, a batched one, or a local branch. */
export type RepoDelivery = "direct-pr" | "queue-pr" | "local-only";
