
/**
 * The brief's line for a task with its own branch (docs/forge.md, "A task's
 * own branch"): where it started, what it is brought up to date with and
 * what its change is offered onto. A change going into a branch other than
 * the project's own also hears that it ships alone.
 */
export function renderIntoLine(input: { into: string; alone: boolean }): string {
  // i18n-exempt: served to the crewmate in its brief, stays English
  return `Your work goes into \`${input.into}\`, the branch set for this task: your working copy started there, bring your branch up to date with it, and offer your change onto it, never onto the project's own branch.${input.alone ? " Your change opens its own pull request onto it and merges alone at the captain's click, never in a batch." : ""}`;
}
