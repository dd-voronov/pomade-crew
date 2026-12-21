// Crew's stand-in for upstream `src/core/overflow.ts`, which caps a long text and writes the whole of
// it to a file the agent can read. Crew has no overflow files yet, so a text stays whole; the
// truncation note upstream writes inline waits (the manifest's overflow row).

/** A file the captain attached to a message, as the messages name it. */
export type MessageFile =
  | { kind: "text" | "file"; name: string; path: string; bytes: number; sha256: string; pasted?: true }
  | {
      kind: "reference";
      name: string;
      path: string;
      bytes: number;
      sha256: string;
      computer: string;
      computerId?: string;
    };

export function capWithOverflow(text: string, _tag: string): string {
  return text;
}
