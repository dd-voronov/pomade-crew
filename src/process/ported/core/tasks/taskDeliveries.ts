
// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 1238
  noRequiredAction: ({ ref }: { ref: string }) =>
        `No required action is filed as ${ref}.`,
};
