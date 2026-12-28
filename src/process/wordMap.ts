// The word map: every replacement a ported text may carry besides its upstream words. Each entry
// rewrites one kind of Infinitary's own name into Crew's, or a tool Crew does not port into the
// program an agent uses in its place; everything else an agent reads stays Infinitary's, the other
// tools' names, "the captain", "Group Leader" and "crewmate" included.
//
// The map is applied to the upstream copy when a file is ported, so a ported file holds Crew's
// words as plain source. A ported tool's call needs no entry of its own: `appTool` (ported
// `core/axi/appToolWords.ts`) renders a tool by its name, which Crew keeps, or as `<command> <verb>`,
// whose command words are the registry's constants and so pass through the `command` entry.
//
// A web address's location (its scheme, host and path, up to a `?` or `#`) is kept as written: it
// names a real place on the web, such as Infinitary's public source, and a mapped one would point
// at a place that does not exist. Its query and fragment are words the app sends, such as the name
// a new access token is given, and are mapped like any other text.
//
// The comparison check accepts a difference as a map word only where applying the whole map to the
// upstream line gives the ported line exactly: a word left unmapped fails like a changed one.

export type WordMapKind = "app-name" | "folder" | "command" | "tool-call";

export type WordMapEntry = {
  readonly kind: WordMapKind;
  /** What the entry finds in upstream text; global, applied to every line of a ported file. */
  readonly upstream: RegExp;
  /** What it becomes in Crew; `$1` is what the pattern's group found. */
  readonly crew: string;
  readonly why: string;
};

// Order matters: a folder's name is rewritten before a pattern that could read part of it, and a
// command with a name of its own before the rule for the rest. A command Pomade installs for Crew has
// to be called `pomade-crew` or start with `pomade-crew-`.
export const WORD_MAP: readonly WordMapEntry[] = [
  {
    kind: "folder",
    upstream: /(?<![\w-])\.infinitary(?![\w])/g,
    crew: ".crew",
    why: "Infinitary's per-project folder and the files named after it (`.infinitary/`, `.infinitary-artifacts/`) are Crew's own.",
  },
  {
    kind: "command",
    upstream: /(?<![\w.-])infinitary-crew-axi(?![\w-])/g,
    crew: "pomade-crew",
    why: "The first mate's command on its crewmates (`infinitary-crew-axi`: start one, steer it, read its state) is Crew's main command.",
  },
  {
    kind: "command",
    upstream: /(?<![\w.-])infinitary-axi(?![\w-])/g,
    crew: "pomade-crew-captain",
    why: "`infinitary-axi` is the captain's own command, run by a person from any shell; `pomade-crew` is another command, the first mate's.",
  },
  {
    kind: "command",
    upstream: /(?<![\w.-])infinitary-([a-z]+)-axi(?![\w-])/g,
    crew: "pomade-crew-$1",
    why: "Every other command (`infinitary-card-axi`, `infinitary-task-axi`) keeps its noun, under the prefix Pomade asks of an app's commands.",
  },
  {
    kind: "command",
    upstream: /(?<![\w.-])infinitary-crew-shell(?![\w-])/g,
    crew: "pomade-crew-shell",
    why: "The program a crewmate's shell runs through; no command an agent calls.",
  },
  {
    kind: "app-name",
    upstream: /(?<![\w.-])infinitary-(?=[a-z])/g,
    crew: "crew-",
    why: "What the app names after itself and is no command: the merge queue's branches (`infinitary-batch/`), its type file (`infinitary-env.d.ts`), its design skill.",
  },
  {
    kind: "app-name",
    upstream: /(?<![\w./-])inf\/(?=["`\s])/g,
    crew: "crew/",
    why: "A task's branch starts with the app's short name (`inf/`); Crew's branches carry Crew's.",
  },
  {
    kind: "app-name",
    upstream: /(?<=\bmcp__)infinitary(?=__)|(?<=\bCLAUDE_SEAT_TOOL_SERVER = ")infinitary(?=")/g,
    crew: "crew",
    why: "The app's tool server, and so a tool's full name (`mcp__infinitary__<name>`), is named after the app.",
  },
  {
    kind: "tool-call",
    upstream: /\$\{appTool\("github_read"\)\}|\{\{tool:github_read\}\}/g,
    crew: "gh api",
    why: "`github_read` is not ported: `gh api` reads the same API paths. A sentence that needs more than the name changed is an exception.",
  },
  {
    kind: "tool-call",
    upstream: /\$\{appTool\("read_workflow"\)\}|\{\{tool:read_workflow\}\}/g,
    crew: "gh run view",
    why: "`read_workflow` is not ported: `gh run view` reads a run, its jobs and a job's log.",
  },
  {
    kind: "tool-call",
    upstream: /(?<!\$\{)appTool\("github_write"\)/g,
    crew: '"gh"',
    why: "`github_write` is not ported: the name of the write handed to the words that speak of it (`standingOverrideWords`) is `gh`. A sentence that names it itself has no entry: Infinitary holds that write for the captain's yes and nothing holds `gh`, so each is reworded as an exception.",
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

/**
 * A web address's location as written: scheme, host and path, up to a query, a fragment, an
 * interpolation or the address's end (a space, a quote, a bracket or a `;` or `,` after it).
 */
export const WEB_LOCATION = /https?:\/\/[^\s?#"'`<>()[\]{};,$]*/g;

/** `text` without the web address locations the map keeps as written: the part that carries Crew's names. */
export function mappedPartOf(text: string): string {
  return text.replace(WEB_LOCATION, "");
}

/** `text` with every word of `map` replaced, in the map's order, outside each web address's location. */
export function applyWordMap(text: string, map: readonly WordMapEntry[] = WORD_MAP): string {
  return map.reduce((mapped, entry) => {
    const kept = [...mapped.matchAll(WEB_LOCATION)].map((location) => ({
      from: location.index,
      to: location.index + location[0].length,
    }));
    return mapped.replace(entry.upstream, (word: string, ...rest: unknown[]) => {
      const at = rest.find((part): part is number => typeof part === "number") ?? -1;
      if (kept.some((location) => at >= location.from && at < location.to)) return word;
      return entry.crew.replace("$1", () => String(rest[0]));
    });
  }, text);
}
