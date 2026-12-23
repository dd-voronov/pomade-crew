// The files of the crew's own sessions, among those of tasks and cards. An engine's database is their truth
// (`engine/files.ts`), and Crew's terminals and its other cards have nothing to do with them, so an index of files
// leaves them out. Told from the text alone: it is asked of every file at each start.

/** `task.json` says it by its field `own`, on a line of its own as Crew writes a record. */
export const isEnginesTask = (text: string): boolean => /^ {2}"own": true,?$/m.test(text);

/** A card says it by its session, `<group>/<lane>`: no session of Claude's has a slash in its id. */
export const isEnginesCard = (text: string): boolean => /^ {2}"session": "[^"/]+\/[^"]+",?$/m.test(text);

type Readable = { text(path: string): string | undefined };
/** The same files without the engines'. */
export function withoutEngines<Files extends Readable>(files: Files, isEngines: (text: string) => boolean): Files {
  return {
    ...files,
    text(path) {
      const text = files.text(path);
      return text !== undefined && isEngines(text) ? undefined : text;
    },
  };
}
