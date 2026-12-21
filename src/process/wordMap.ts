// The word map: every replacement a ported text may carry besides its upstream words. Each entry
// rewrites one kind of Infinitary's own name into Crew's; everything else an agent reads stays
// Infinitary's, tool names, "the captain", "first mate" and "crewmate" included.
//
// The map is applied to the upstream copy when a file is ported, so a ported file holds Crew's
// words as plain source. A tool call's form needs no entry of its own: `appTool` (ported
// `core/axi/appToolWords.ts`) renders a tool by its name, which Crew keeps, or as `<command> <verb>`,
// whose command words are the registry's constants and so pass through the `command` entry.
//
// The comparison check accepts a difference as a map word only where applying the whole map to the
// upstream line gives the ported line exactly: a word left unmapped fails like a changed one.

export type WordMapKind = "app-name" | "folder" | "command" | "tool-call";

export type WordMapEntry = {
  readonly kind: WordMapKind;
  /** What the entry finds in upstream text; global, applied to every line of a ported file. */
  readonly upstream: RegExp;
  /** What it becomes in Crew. */
  readonly crew: string;
  readonly why: string;
};

// Order matters: a folder name is rewritten before the command prefix and the app's name could
// read part of it.
export const WORD_MAP: readonly WordMapEntry[] = [
  {
    kind: "folder",
    upstream: /(?<![\w-])\.infinitary(?![\w])/g,
    crew: ".crew",
    why: "Infinitary's per-project folder and the files named after it (`.infinitary/`, `.infinitary-artifacts/`) are Crew's own.",
  },
  {
    kind: "command",
    upstream: /(?<![\w.-])infinitary-(?=[a-z])/g,
    crew: "crew-",
    why: "Infinitary's commands and launchers (`infinitary-card-axi`, `infinitary-crew-shell`) are named after the app; Crew's carry its name.",
  },
  {
    kind: "app-name",
    upstream: /(?<![\w.@/-])infinitary\/(?=queue\b)/g,
    crew: "crew/",
    why: "The check the app's merge queue posts on a pull request (`infinitary/queue`), which an agent reads by name, is named after the app; Crew's carries its name.",
  },
  {
    kind: "app-name",
    upstream: /\bInfinitary\b/g,
    crew: "Crew",
    why: "The app an agent runs inside is Crew.",
  },
];

/** `text` with every word of the map replaced, in the map's order. */
export function applyWordMap(text: string): string {
  return WORD_MAP.reduce((mapped, entry) => mapped.replace(entry.upstream, entry.crew), text);
}
