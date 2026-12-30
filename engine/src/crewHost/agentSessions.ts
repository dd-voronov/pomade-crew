import { basename } from "node:path";
import { defaultClaudeConfigDir } from "@core/claude/claudeQuota";
import { newestClientTranscript, seatSessionFiles } from "@core/claude/claudeTranscript";
import type { Core } from "@core/index";
import { userTurns } from "@core/observe/transcript";
import { withoutEmoteMarks } from "@core/orchestrator/emoteMarks";
import type { UnendedMessage } from "@core/orchestrator/takeBack";
import { redactObserveText } from "@core/observe/redact";
import { askReceipt } from "@core/storage/askStore";
import { prepared } from "@core/storage/statements";
import type { TaskRecord } from "@core/storage/taskRecords";
import { conversationOf } from "@core/storage/taskSessionStore";
import { CrewTranscripts, transcriptLines } from "@core/tasks/crewTranscript";
import { TranscriptTails } from "@core/tasks/crewTranscriptTails";
import {
  CREW_TEXT_MAX,
  CREW_TRANSCRIPT_LINES_MAX,
  type CrewLine,
  type CrewTranscript,
} from "@shared/crewTranscript";
import { sentFilesOf } from "@shared/attachments";
import { FIRSTMATE_SESSION_ID } from "@shared/observe";
import { userTextOf } from "@shared/servedFrame";
import { cutText } from "@shared/textCut";
import type { EngineConversation, EnginePassed, EngineSessions, EngineWaitingMessage } from "../../../src/engine/contract";

type Entry = Record<string, unknown>;
type Services = Core["services"];

const ENDING = ".jsonl";
/** Before the id of a message whose line is not the session's own. */
const ASK = "ask:";
/** How much of the captain's first words names a conversation. */
const ABOUT_MAX = 200;
/** The label of an input the app sent itself. */
const APP_LABEL = /^\[fm-op\]\s*/;

/** A line's name for its entry, as `transcriptLines` gives it. */
const entryName = (entry: Entry, index: number): string =>
  typeof entry.id === "string" && entry.id ? entry.id : `@${index}`;

const bounded = (text: string): string =>
  text.length > CREW_TEXT_MAX ? `${cutText(text, CREW_TEXT_MAX - 1).trimEnd()}…` : text;

/** What one input to the first mate reads as: the captain's words and the app's, without the context beside them. */
function inputLines(id: string, at: number, content: unknown): CrewLine[] {
  return userTurns(id, at, userTextOf(content)).flatMap((turn): CrewLine[] => {
    if (turn.kind !== "user" && turn.kind !== "op") return [];
    const text = turn.text.replace(APP_LABEL, "").trim();
    const from = turn.kind === "user" ? "captain" : "app";
    return text ? [{ kind: "sent", id: turn.id, at, from, text: bounded(text), queued: false }] : [];
  });
}

/** A first mate's session as lines. It has no brief and no record of steers, so each input is read by its own frame. */
export function mateLines(file: string, entries: readonly Entry[], homeDir: string): CrewLine[] {
  const inputs = new Map(entries.map((entry, index) => [`${file}#${entryName(entry, index)}`, entry]));
  return transcriptLines([{ file, entries }], homeDir, [], [], false).flatMap((line): CrewLine[] => {
    if (line.kind === "brief" || line.kind === "sent") {
      const message = inputs.get(line.id)?.message as Entry | undefined;
      return message ? inputLines(line.id, line.at, message.content) : [];
    }
    if (line.kind !== "said") return [line];
    const text = withoutEmoteMarks(line.text).trim();
    return text ? [{ ...line, text }] : [];
  });
}

/** Whether the line of a session is this message: a picture's or a file's words may follow the captain's. */
function holds(line: CrewLine, { text, at }: { text: string; at: number }): boolean {
  if (line.kind !== "sent" || line.from !== "captain" || line.at < at) return false;
  const words = redactObserveText(text.trim());
  return line.text === bounded(words) || line.text.startsWith(`${words}\n`);
}

/**
 * The messages the session does not hold yet, each line of it standing for one message. One that was read is looked
 * for by its words, so one without words of its own, or framed as a card's reply, is left to the session.
 */
function beyond(lines: readonly CrewLine[], messages: readonly UnendedMessage[]): UnendedMessage[] {
  const first = messages[0];
  if (!first) return [];
  const since = lines.filter(({ at }) => at >= first.ask.at);
  return messages.filter(({ ask, waits }) => {
    const found = since.findIndex((line) => holds(line, ask));
    if (found >= 0) since.splice(found, 1);
    return found < 0 && (waits || (!ask.typedUnder && ask.text.trim() !== ""));
  });
}

/** The captain's own words in a message, and its text files beside them. */
function wordsOf({ ask }: UnendedMessage) {
  const files = sentFilesOf(ask.messageFiles);
  const words = ask.deliveryFacts.receipt;
  return { text: askReceipt(ask), ...(files && words !== undefined ? { files, words } : {}) };
}

const messageLine = (message: UnendedMessage): CrewLine => {
  const { ask, waits, cancels } = message;
  const { text, ...files } = wordsOf(message);
  return {
    kind: "sent",
    id: `${ASK}${ask.id}`,
    at: ask.at,
    from: "captain",
    text: bounded(text),
    queued: waits,
    ...(cancels ? { cancels: ask.id } : {}),
    ...files,
  };
};

/** The first mate's sessions as lines, and whose each Claude session is: what none of the core's requests answers. */
export function agentSessions({
  paths,
  recordDatabase,
  tasks,
  firstmate,
  crewLive,
  settings,
}: Pick<
  Services,
  "paths" | "recordDatabase" | "tasks" | "firstmate" | "crewLive" | "settings"
>): Omit<EngineSessions, "inside" | "count" | "mate"> & {
  mate: Omit<EngineSessions["mate"], keyof EnginePassed>;
} {
  const tails = new TranscriptTails();
  const built = new Map<string, CrewTranscript>();
  const named = new Map<string, { generation: number; conversation: EngineConversation }>();
  let busySince: number | null = null;

  const files = (): string[] =>
    seatSessionFiles(paths.firstmateClaudeDir, 0, (id) =>
      newestClientTranscript(defaultClaudeConfigDir(), paths.firstmateHomeDir, id),
    );
  const ids = (): string[] => files().map(conversationOf);
  const present = (): string | undefined => {
    const file = firstmate.sessionFile();
    // Until its next turn opens it again, only the record says which one goes on.
    return file ? conversationOf(file) : (settings.getFirstmateClaudeSession() ?? undefined);
  };
  // The reader asks nothing of a task but its id, which here is the session's.
  const asTask = (id: string): TaskRecord => ({ id }) as TaskRecord;
  const reader = new CrewTranscripts({
    recordDirOf: () => paths.firstmateClaudeDir,
    currentSession: ({ id }) => files().find((file) => conversationOf(file) === id) ?? null,
  });
  const sessionOf = (id: string) =>
    reader.sessions(asTask(id)).find(({ path }) => conversationOf(path) === id);

  /** The session's own lines, then `messages`: those of the captain's it may not hold yet. */
  const transcriptOf = (
    id: string,
    messages: readonly UnendedMessage[],
  ): CrewTranscript | undefined => {
    const session = sessionOf(id);
    if (!session && messages.length === 0) return undefined;
    const { entries, generation } = session?.read() ?? { entries: [], generation: 0 };
    const revision = [
      `${id}:${generation}`,
      ...messages.map(({ ask, waits, cancels }) => `${ask.id}${waits ? "?" : ""}${cancels ? "x" : ""}`),
    ].join("|");
    const held = built.get(id);
    if (held?.revision === revision) return held;
    const said = session ? mateLines(basename(session.path), entries, paths.firstmateHomeDir) : [];
    const lines = [...said, ...beyond(said, messages).map(messageLine)];
    const earlier = Math.max(0, lines.length - CREW_TRANSCRIPT_LINES_MAX);
    const transcript = { taskId: id, earlier, lines: lines.slice(earlier), revision };
    // One of them is on the screen at a time.
    for (const other of [...built.keys()].filter((each) => each !== id)) {
      built.delete(other);
      tails.forget(other);
    }
    built.set(id, transcript);
    tails.note(transcript);
    return transcript;
  };

  const conversationAt = (id: string): EngineConversation | undefined => {
    const read = sessionOf(id)?.read();
    if (!read) return undefined;
    const known = named.get(id);
    if (known?.generation === read.generation) return known.conversation;
    const lines = mateLines(`${id}${ENDING}`, read.entries, paths.firstmateHomeDir);
    const first = lines.find((line) => line.kind === "sent" && line.from === "captain");
    const startedAt = lines[0]?.at;
    if (startedAt === undefined) return undefined;
    const conversation = {
      id,
      startedAt,
      endedAt: lines.at(-1)?.at ?? startedAt,
      about: first?.kind === "sent" ? cutText(first.text, ABOUT_MAX) : "",
    };
    named.set(id, { generation: read.generation, conversation });
    return conversation;
  };

  const crewmateOf = (session: string): string | undefined => {
    const row = prepared(
      recordDatabase,
      "SELECT task_id FROM task_sessions WHERE conversation = ?",
    ).get(session) as { task_id: string } | undefined;
    return row && tasks.get(row.task_id) ? row.task_id : undefined;
  };

  return {
    all: () => {
      const now = present();
      const mates = [...new Set([...(now === undefined ? [] : [now]), ...ids()])];
      const crew = prepared(
        recordDatabase,
        "SELECT task_id AS lane, conversation AS id FROM task_sessions ORDER BY opened_at, rowid",
      ).all() as { lane: string; id: string }[];
      return [
        ...mates.map((id) => ({
          id,
          lane: FIRSTMATE_SESSION_ID,
          ...(id === now ? {} : { past: true as const }),
        })),
        ...crew.map(({ id, lane }) => ({ id, lane })),
      ];
    },
    ownerOf(session) {
      const task = crewmateOf(session);
      if (task !== undefined) return { lane: task };
      if (session === present()) return { lane: FIRSTMATE_SESSION_ID };
      return ids().includes(session) ? { lane: FIRSTMATE_SESSION_ID, past: session } : undefined;
    },
    mate: {
      present,
      past: () =>
        ids()
          .filter((id) => id !== present())
          .flatMap((id) => conversationAt(id) ?? [])
          .sort((a, b) => b.endedAt - a.endedAt),
      read(past, held) {
        // Before its first words there is no session, but the message that begins it.
        const id = past ?? present() ?? "none";
        const transcript = transcriptOf(id, past === undefined ? firstmate.unendedMessages() : []);
        if (!transcript) return past === undefined ? { earlier: 0, lines: [], revision: "none" } : undefined;
        if (held === transcript.revision) return { unchanged: true, revision: held };
        return (held === undefined ? null : tails.tail(transcript, held)) ?? transcript;
      },
      waiting() {
        return firstmate.unendedMessages().flatMap(({ ask, waits, cancels }): EngineWaitingMessage[] => {
          const text = ask.deliveryFacts.receipt ?? ask.text;
          return waits ? [{ id: ask.id, at: ask.at, text, cancels }] : [];
        });
      },
      answered() {
        const line = settings.getFirstmateAnswerLine();
        return line ? { at: line.at, you: line.you, text: line.words ?? line.text } : undefined;
      },
      cancel: (id) => firstmate.cancelMessage(id),
      live() {
        const busy = firstmate.isBusy();
        busySince = busy ? (busySince ?? Date.now()) : null;
        return { busy, ...crewLive.read(FIRSTMATE_SESSION_ID, busySince) };
      },
      result(past, ref) {
        const id = past ?? present();
        return id === undefined ? null : reader.result(asTask(id), ref);
      },
      fresh: () => firstmate.startFresh(),
      picture(past, ref) {
        const id = past ?? present();
        return id === undefined ? null : reader.picture(asTask(id), ref);
      },
    },
  };
}
