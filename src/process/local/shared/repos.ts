// Crew's stand-in for the repository type the ported messages read from upstream
// `src/shared/repos.ts`, which upstream derives from a zod schema. A refusal names a repository
// by its id and name.

export type RepoView = { id: string; name: string };
