
// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 257
  noChannel: ({ tool }: { tool: string }) =>
      `error: this shell is not a terminal of Pomade, so ${tool} cannot tell which agent runs it\ncode: NO_CHANNEL\nhelp[1]: Run ${tool} in a terminal of Pomade\n`,
  // upstream line 302
  unreachable: ({ tool, reason }: { tool: string; reason: string }) =>
      `error: ${tool} could not reach Crew: ${reason}\ncode: NO_CHANNEL\n`,
};
