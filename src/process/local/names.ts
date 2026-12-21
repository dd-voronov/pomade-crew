// Crew's stand-in for upstream `src/core/axi/names.ts`, which the ported command registry reads
// only for `ownTaskCommand`. Upstream it reads a command's Firstmate 3000 name as its current one;
// Crew's commands have one name each, so a name is its own.

export function ownTaskCommand(name: string): string {
  return name;
}
