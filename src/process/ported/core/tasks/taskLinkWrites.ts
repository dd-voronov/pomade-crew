
// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 315
  linkSelf: ({ type }: { type: string }) =>
      `Refused: a task cannot be linked to itself (${type}).`,
};
