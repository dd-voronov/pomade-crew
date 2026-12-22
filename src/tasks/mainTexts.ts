// What an agent is told when a crewmate cannot start from the local main as it is, in a project that delivers
// through pull requests. Crew's own words.

export type MainNames = {
  /** The local branch crewmates start from. */
  main: string;
  /** The branch on GitHub the pull request goes into. */
  base: string;
  /** The repository that branch is in, when it is not the project's own: the one it is a fork of. */
  upstream?: string;
  /** Whether the account may push to that branch. */
  mayPush: boolean;
};

const commits = (count: number): string => `${count} ${count === 1 ? "commit" : "commits"}`;
const theirsOf = ({ base, upstream }: MainNames): string => (upstream === undefined ? `GitHub's ${base}` : `${base} of ${upstream} on GitHub`);

/** Crew pulls a branch only from the one of its own name. */
export const mayPull = ({ main, base }: MainNames): boolean => main === base;

const asIs = ({ main }: MainNames): string => `\`--main as-is\` starts from the local ${main} as it is`;

export const mainTexts = {
  behind(behind: number, names: MainNames): string {
    const { main, base } = names;
    const stands = `A crewmate starts from the local ${main}, and it is ${commits(behind)} behind ${theirsOf(names)}.`;
    return mayPull(names)
      ? `${stands} Ask the captain whether to pull first; do not choose yourself. Then make the same call again with the answer: \`--main pull\` moves the local ${main} forward and starts, ${asIs(names)}.`
      : `${stands} Crew does not pull ${base} into a branch of another name. Ask the captain whether to bring ${main} up to date first; do not choose yourself. Then make the same call again: once ${main} is up to date, or now with \`--main as-is\`, which starts from it as it is.`;
  },
  ahead: (ahead: number, names: MainNames): string =>
    `The local ${names.main} has ${commits(ahead)} that ${theirsOf(names)} does not have, and the pull request would show them too. ${
      names.mayPush ? `Tell the captain to push ${names.main} first` : `This account may not push there, so tell the captain to take them off the local ${names.main} first`
    }, then make the call again. No value of \`--main\` goes past this.`,
  diverged: (ahead: number, behind: number, names: MainNames): string =>
    `The local ${names.main} and ${theirsOf(names)} have gone apart: ${commits(ahead)} only here, ${commits(behind)} only there. Tell the captain to bring the two together first${
      names.mayPush ? ` and push ${names.main}` : ""
    }, then make the call again. No value of \`--main\` goes past this.`,
  notPulled: (why: string, names: MainNames): string =>
    `The local ${names.main} was not pulled, and it is as it was, with the files in its folder. ${why} Tell the captain what is in the way, then make the call again; ${asIs(names)}, if the captain says so.`,
  /** For a start that has no pull request to make. */
  nothingToPull: "`--main pull` is for a change delivered as a pull request, and this work is not one, so Crew does not look at GitHub. Make the call again without `--main`; the captain pulls by hand if main has to be newer.",
  pulled: (count: number): string => `Before that the local main was pulled, ${commits(count)}, and it stays so.`,
  pulledFirst: (count: number): string => ` The local main was pulled first, ${commits(count)}.`,
};
