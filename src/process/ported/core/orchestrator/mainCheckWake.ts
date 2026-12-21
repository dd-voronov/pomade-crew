
// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 102
  checksUnreadableNote: ({ read }: { read: { problem: string } }) =>
          `The checks of the branch work goes into cannot be read: ${read.problem}`,
};
