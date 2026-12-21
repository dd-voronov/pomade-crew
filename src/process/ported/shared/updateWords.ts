
/**
 * How a crewmate's turn an update stopped opens again, naming the computer
 * that was updated when it is not this one (docs/alpha.md, "Saving work
 * before an update"); a scripted stand-in recognizes it by it.
 */
export function updateResumedWords(computer?: string): string {
  return `Your last turn stopped part way while Crew${computer ? ` on ${computer}` : ""} was updated; it is back now.`;
}

