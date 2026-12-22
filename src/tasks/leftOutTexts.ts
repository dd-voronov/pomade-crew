// What a crewmate is told of the copies of private files that Crew took out of its branch.

type Out = { path: string; original: string };

/** Which files, and what they are copies of; `original` is an absolute path. */
export function leftOutText(files: readonly Out[]): string {
  const one = files.length === 1;
  return [
    `Left out: ${one ? "a file of your branch is a copy" : `${files.length} files of your branch are copies`} of ${one ? "a private file" : "private files"}, and private files do not land on main.`,
    ...files.map(({ path, original }) => `- ${path}, a copy of ${original}`),
    `Crew has taken ${one ? "it" : "them"} out in a commit of its own on your branch. Do not commit ${one ? "it" : "them"} again; the ${one ? "original stays where it is" : "originals stay where they are"}.`,
  ].join("\n");
}

/** Why a branch that held nothing else has no merge card. */
export const nothingElseText = (files: readonly Out[]): string =>
  `without the copies of private files your branch changes nothing, so there is nothing to merge.\n\n${leftOutText(files)} If the task was to write ${files.length === 1 ? "that file" : "those files"}, say in your report that it is done and where the ${files.length === 1 ? "original is" : "originals are"}.`;
