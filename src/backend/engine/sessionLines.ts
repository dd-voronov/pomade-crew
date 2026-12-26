// A crewmate's transcript as the engine answers it (`inf:tasks:crewmate`), in the words of Crew's session view, and cut
// into answers that a connection carries. Reads nothing by itself.

import type { DiffRow, PlanState, SessionEarlier, SessionLine, SessionLines, SessionSender } from "../../engine/sessionApi.ts";

type Sender = "captain" | "firstmate" | "app";
type At = { id: string; at: number };
/** A line as the engine has it (its `src/shared/crewTranscript.ts`). */
export type EngineLine =
  | (At & { kind: "brief" | "said" | "failed"; text: string })
  | (At & {
      kind: "tool";
      name: string;
      target: string;
      reading: string;
      result: { ref: string; lines: number; preview: string; error: boolean; pictures: { ref: string }[] } | null;
      diff?: { added: number; removed: number; lines: DiffRow[]; more: number };
    })
  | (At & {
      kind: "sent";
      from: Sender;
      text: string;
      queued: boolean;
      undelivered?: true;
      cancels?: string;
      sent?: { owner: { kind: string; id: number | string }; pictures: { name: string }[] };
      files?: { name: string; bytes: number }[];
      words?: string;
    })
  | (At & { kind: "plan"; text: string; items: { label: string; state: PlanState }[] })
  | (At & { kind: "report"; summary: string; text: string })
  | (At & { kind: "card"; title: string; cardId: string | null })
  | (At & { kind: "change"; title: string })
  | (At & { kind: "stopped"; by: Sender })
  | (At & { kind: "compacted" });

export type EngineTranscript = { earlier: number; lines: EngineLine[]; revision: string };
/** What the engine answers to a read that names a revision: nothing moved, the lines from the first that moved, or all. */
export type EngineRead = { unchanged: true; revision: string } | (EngineTranscript & { base: string; from: number }) | EngineTranscript;

/** What of a session goes in one answer, in bytes: a connection carries sixteen times as much, and nobody waits for a megabyte. */
export const PART_BYTES = 1024 * 1024;
/** Names a picture the Owner sent among those the calls answered with. */
const SENT = "sent:";

const SENDERS: Record<Sender, SessionSender> = { captain: "owner", firstmate: "mate", app: "app" };

export function lineOf(line: EngineLine): SessionLine {
  const { id, at } = line;
  switch (line.kind) {
    case "tool": {
      const { name, target, reading, result, diff } = line;
      return { kind: "tool", id, at, name, target, reading, result, ...(diff ? { diff: { added: diff.added, removed: diff.removed, rows: diff.lines, more: diff.more } } : {}) };
    }
    case "sent": {
      const { from, text, queued, undelivered, cancels, sent, files, words } = line;
      return {
        kind: "sent",
        id,
        at,
        from: SENDERS[from],
        text: files && words !== undefined ? words : text,
        ...(queued ? { waits: undelivered ? "never" : "queued" } : {}),
        ...(cancels === undefined ? {} : { cancel: cancels }),
        ...(sent ? { pictures: sent.pictures.map(({ name }, index) => ({ ref: `${SENT}${sent.owner.kind}:${sent.owner.id}:${index + 1}`, name })) } : {}),
        ...(files ? { files: files.map(({ name, bytes }) => ({ name, bytes })) } : {}),
      };
    }
    case "card":
      return { kind: "card", id, at, title: line.title, named: line.cardId };
    case "stopped":
      return { kind: "stopped", id, at, by: SENDERS[line.by] };
    case "brief":
    case "said":
    case "plan":
    case "report":
    case "change":
    case "compacted":
    case "failed":
      return line;
  }
}

/** The picture the Owner sent that `ref` names: whose message it is with, and which of its pictures. */
export function sentPicture(ref: string): { owner: { kind: string; id: number | string }; number: number } | undefined {
  const [kind, id, number] = ref.startsWith(SENT) ? ref.slice(SENT.length).split(":") : [];
  if (!kind || !id || !number) return undefined;
  return { owner: { kind, id: kind === "ask" ? id : Number(id) }, number: Number(number) };
}

/** The last of `lines` that go in one answer, one at least. */
function newest(lines: readonly SessionLine[]): { cut: number; lines: SessionLine[] } {
  let bytes = 0;
  let cut = lines.length;
  while (cut > 0) {
    bytes += Buffer.byteLength(JSON.stringify(lines[cut - 1]));
    if (bytes > PART_BYTES && cut < lines.length) break;
    cut--;
  }
  return { cut, lines: lines.slice(cut) };
}

/** What the caller is to have after a read of a session it holds at some revision, or at none. Null: what it holds stands. */
export function partOf(read: EngineRead): SessionLines | null {
  if ("unchanged" in read) return null;
  const first = read.earlier + ("from" in read ? read.from : 0);
  const { cut, lines } = newest(read.lines.map(lineOf));
  return { base: "base" in read && cut === 0 ? read.base : null, from: first + cut, lines, oldest: read.earlier, revision: read.revision };
}

export function earlierThan(transcript: EngineTranscript, before: number): SessionEarlier {
  const { cut, lines } = newest(transcript.lines.slice(0, Math.max(0, before - transcript.earlier)).map(lineOf));
  return { from: transcript.earlier + cut, lines, oldest: transcript.earlier };
}
