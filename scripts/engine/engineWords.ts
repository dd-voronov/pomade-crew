// The word map of the engine's tree: Crew's map for the ported texts (src/process/wordMap.ts) without its stand-ins
// for tools, since the engine brings its own, and with the names only the engine's code holds. It runs over the text
// and the paths of every file taken, tests included.

import { applyWordMap, WORD_MAP, type WordMapEntry } from "../../src/process/wordMap.ts";

const ENGINE_WORDS: readonly WordMapEntry[] = [
  {
    kind: "command",
    upstream: /(?<![\w.-])infinitary-(\*|<tool>|<name>)-axi(?![\w-])/g,
    crew: "pomade-crew-$1",
    why: "Every command at once: in the launchers' check of the name they ran as, and in what is written of them.",
  },
  ...WORD_MAP.filter(({ kind }) => kind !== "tool-call"),
  {
    kind: "app-name",
    upstream: /(?<![\w-])inf\/(?=[\w$<{'])/g,
    crew: "crew/",
    why: "A whole branch name (`inf/fix-title`, `refs/heads/inf/…`), which code and tests spell out and a text for agents does not.",
  },
  {
    kind: "app-name",
    upstream: /%2Finf%2F/g,
    crew: "%2Fcrew%2F",
    why: "The same, inside an address.",
  },
  {
    kind: "app-name",
    upstream: /(?<=\/\^)inf(?=\\\/)/g,
    crew: "crew",
    why: "The same, in an expression that a test looks for one with (`/^inf\\//`).",
  },
  {
    kind: "app-name",
    upstream: /(?<=\bmcp_)infinitary(?=_(?!_))|(?<![\w./-])infinitary(?=\/(?:report\b|[a-z]+_[a-z_]+)(?![/.-]))|(?<=")infinitary(?=(?:\.note_progress|:card)")|(?<=\b(?:serverName: |eagerMcpServers: \[)")infinitary(?=")|(?<=\btype: "http",\s+name: ")infinitary(?=")/g,
    crew: "crew",
    why: "The app's tool server, by which other programs than Claude Code name a tool (`mcp_infinitary_report`, `infinitary/report`) and a policy or a session names the server.",
  },
];

/**
 * The company and its GitHub organisation: whose code this is, never Crew's name. And the words a phone's letters are
 * sealed with, which Infinitary's phone app holds too. And the tags and files of its releases, which stand at the end
 * of addresses under that organisation and are compared with them.
 */
const KEPT = /infinitary-(?:alpha-)?v(?=[$#]\{|\d|["'`])|infinitary-(?:updates|builds|starters)\.json|Infinitary-(?=[$#]\{|\d+\.|universal\.zip)|infinitary-push letter (?:box|seal) v1|Infinitary Labs|\b[Ii]nfinitary-[Ll]abs(?:\/[\w.-]+)?/g;

/** `text` in Crew's words. */
export function engineWords(text: string): string {
  if (!/infinitary|inf(?:\\?\/|%2F)/i.test(text)) return text;
  const kept: string[] = [];
  const open = text.replace(KEPT, (name) => `\u{E000}${kept.push(name) - 1}\u{E001}`);
  return applyWordMap(open, ENGINE_WORDS).replace(/\u{E000}(\d+)\u{E001}/gu, (_, number: string) => kept[Number(number)] ?? "");
}
