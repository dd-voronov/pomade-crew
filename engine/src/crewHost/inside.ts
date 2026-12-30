import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { defaultClaudeConfigDir } from "@core/claude/claudeQuota";
import { newestClientTranscript, seatSessionFiles } from "@core/claude/claudeTranscript";
import type { Core } from "@core/index";
import { crewmateSessionsDir } from "@core/paths";
import { READ_PROJECT_FILE_TOOL } from "@core/pi/projectReadTools";
import { type GivenLine, readGiven } from "@core/session/givenRecord";
import { conversationOf } from "@core/storage/taskSessionStore";
import { readSession } from "@core/storage/sessionReader";
import { crewSessionFiles } from "@core/tasks/crewTranscript";
import { FIRSTMATE_SESSION_ID } from "@shared/observe";
import { userTextOf } from "@shared/servedFrame";
import { decode } from "@toon-format/toon";
import type { EngineCount, EngineInside, EngineRead } from "../../../src/engine/contract";
import { type Held, heldAnswers } from "./heldAnswers";

type Services = Core["services"];
type Entry = Record<string, unknown>;

/** The client's tool that reads a file, and the first mate's read as a command. */
const READ_TOOL = "Read";
const READ_COMMAND = "pomade-crew-project read";
/** The first lines of what the first mate's read answers name the project and the file. */
const ANSWER_HEAD_LINES = 3;

const kindOf = <Kind extends GivenLine["kind"]>(lines: readonly GivenLine[], kind: Kind) =>
  lines.filter((line): line is Extract<GivenLine, { kind: Kind }> => line.kind === kind);

const fieldsOf = (value: unknown): Entry =>
  value !== null && typeof value === "object" ? (value as Entry) : {};

function timeOf(entry: Entry): number {
  const at = typeof entry.timestamp === "string" ? Date.parse(entry.timestamp) : entry.timestamp;
  return typeof at === "number" && Number.isFinite(at) ? at : 0;
}

/** The lines a client wrote, as they stand; one cut short is left out. */
function linesOf(path: string): Entry[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .flatMap((line) => {
      try {
        return line ? [fieldsOf(JSON.parse(line))] : [];
      } catch {
        return [];
      }
    });
}

/** The files an agent read with its reading tool, the first read first; one it was refused is none. */
export function filesRead(
  entries: readonly Entry[],
  { answers, given }: ReturnType<typeof heldAnswers>,
  cwd: string,
  folderOf: (project: string) => string | undefined,
): EngineRead[] {
  const asked = new Map<string, { at: number; path?: string }>();
  const read = new Map<string, { at: number; readings: Map<string, Held | undefined> }>();
  for (const entry of entries) {
    const message = fieldsOf(entry.message);
    if (message.role === "assistant" && Array.isArray(message.content)) {
      for (const part of message.content.map(fieldsOf)) {
        if (part.type !== "toolCall" || typeof part.id !== "string") continue;
        const args = fieldsOf(part.arguments);
        if (part.name === READ_TOOL && typeof args.file_path === "string")
          asked.set(part.id, { at: timeOf(entry), path: args.file_path });
        else if (
          part.name === READ_PROJECT_FILE_TOOL ||
          Object.values(args).some(
            (value) => typeof value === "string" && value.trimStart().startsWith(READ_COMMAND),
          )
        )
          asked.set(part.id, { at: timeOf(entry) });
      }
    }
    if (message.role !== "toolResult" || typeof message.toolCallId !== "string") continue;
    const call = asked.get(message.toolCallId);
    if (!call || message.isError === true) continue;
    const found = call.path ?? answered(userTextOf(message.content), folderOf);
    if (found === undefined) continue;
    const path = isAbsolute(found) ? found : join(cwd, found);
    const before = read.get(path);
    // The client may write one answer twice.
    const readings = before?.readings ?? new Map<string, Held | undefined>();
    readings.set(message.toolCallId, answers.get(message.toolCallId));
    read.set(path, { at: call.at || (before?.at ?? 0), readings });
  }
  return [...read].map(([path, { at, readings }]) => {
    const copies = given.filter((each) => each.path === path && !each.out);
    const held = [...[...readings.values()].filter((each) => !each?.out), ...copies];
    const sizes = held.map((each) => each?.tokens ?? null);
    return {
      path,
      times: readings.size,
      at,
      tokens: sizes.includes(null) ? null : Math.round(sizes.reduce<number>((sum, each) => sum + (each ?? 0), 0)),
      // A copy the client gave back stands for a reading that is gone.
      out: Math.max(0, readings.size - held.length),
    };
  });
}

function answered(
  text: string,
  folderOf: (project: string) => string | undefined,
): string | undefined {
  try {
    const head = fieldsOf(decode(text.split("\n").slice(0, ANSWER_HEAD_LINES).join("\n")));
    const folder = typeof head.project === "string" ? folderOf(head.project) : undefined;
    return folder !== undefined && typeof head.path === "string" ? join(folder, head.path) : undefined;
  } catch {
    return undefined;
  }
}

/** What the last answer's request held, by the provider's own count. */
function lastFull(entries: readonly Entry[]): EngineInside["full"] {
  for (const entry of [...entries].reverse()) {
    const message = fieldsOf(entry.message);
    if (message.role !== "assistant") continue;
    const usage = fieldsOf(message.usage);
    const count = (...names: string[]): number =>
      names.reduce((sum, name) => sum + (typeof usage[name] === "number" ? usage[name] : 0), 0);
    const tokens = count("input", "cacheRead", "cacheWrite", "output");
    if (tokens > 0) return { tokens, at: timeOf(entry) };
  }
  return null;
}

/** What an agent's session was given and holds, for whoever looks into it. It starts no client and no turn. */
export function insideSessions({
  paths,
  tasks,
  repos,
  firstmate,
  supervisor,
}: Pick<Services, "paths" | "tasks" | "repos" | "firstmate" | "supervisor">) {
  const folderOf = (project: string) =>
    repos.list().find((repo) => repo.name === project || repo.id === project)?.path;

  /** The session asked for: its record, and its transcript, which the client may have further along. */
  const filesOf = (
    lane: string,
    past: string | undefined,
  ): { record: string; transcript: string } | undefined => {
    if (lane === FIRSTMATE_SESSION_ID) {
      const now = firstmate.sessionFile();
      const id = past ?? (now ? conversationOf(now) : undefined);
      if (id === undefined) return undefined;
      const record = join(paths.firstmateClaudeDir, `${id}.jsonl`);
      const transcript = seatSessionFiles(paths.firstmateClaudeDir, 0, (each) =>
        newestClientTranscript(defaultClaudeConfigDir(), paths.firstmateHomeDir, each),
      ).find((file) => conversationOf(file) === id);
      if (transcript === undefined && past !== undefined) return undefined;
      return { record, transcript: transcript ?? record };
    }
    const task = tasks.get(lane);
    if (!task) return undefined;
    const dir = crewmateSessionsDir(paths, lane);
    const kept = task.sessionFile ?? crewSessionFiles(dir, null).at(-1);
    if (!kept) return undefined;
    const id = conversationOf(kept);
    const record = join(dir, `${id}.jsonl`);
    const client =
      task.worktreeDir &&
      newestClientTranscript(defaultClaudeConfigDir(), task.worktreeDir, id);
    return { record, transcript: client || record };
  };

  /** The count of a client that runs; without one, what the record keeps of the last. */
  const usageOf = async (
    lane: string,
    past: string | undefined,
    kept: () => readonly GivenLine[],
  ): Promise<EngineInside["usage"]> => {
    const usage =
      past !== undefined
        ? undefined
        : await (lane === FIRSTMATE_SESSION_ID
            ? firstmate.contextUsage()
            : supervisor.contextUsageOf(lane));
    if (usage) return { at: Date.now(), live: true, ...usage };
    const last = kindOf(kept(), "usage").at(-1);
    return last ? { at: last.at, live: false, ...last.usage } : null;
  };

  return {
    /** How full its context is, without a look at its transcript. */
    async count(lane: string, past?: string): Promise<EngineCount | null> {
      const files = filesOf(lane, past);
      const usage = files && (await usageOf(lane, past, () => readGiven(files.record) ?? []));
      return usage ? { model: usage.model, total: usage.total, max: usage.max } : null;
    },
    async of(lane: string, past?: string): Promise<EngineInside | undefined> {
      const files = filesOf(lane, past);
      if (files === undefined) return undefined;
      const mate = lane === FIRSTMATE_SESSION_ID;
      const usage = await usageOf(lane, past, () => readGiven(files.record) ?? []);
      const lines = readGiven(files.record) ?? [];
      const opening = kindOf(lines, "opening").at(-1);
      const client = kindOf(lines, "client").at(-1);
      let entries: readonly Entry[] = [];
      let held = heldAnswers([]);
      try {
        entries = readSession(files.transcript).entries as readonly Entry[];
        held = heldAnswers(linesOf(files.transcript));
      } catch {
        // It has said nothing yet.
      }
      const cwd = mate ? paths.firstmateHomeDir : (tasks.get(lane)?.worktreeDir ?? "");
      return {
        session: conversationOf(files.record),
        folder: mate ? null : (tasks.get(lane)?.worktreeDir ?? null),
        opening: opening
          ? { at: opening.at, preset: opening.preset, pieces: opening.pieces }
          : null,
        told: kindOf(lines, "told").map(({ at, section, pieces, without }) => ({
          at,
          section,
          pieces,
          ...(without ? { without } : {}),
        })),
        tools: kindOf(lines, "tools").at(-1)?.tools ?? null,
        client: client ? { tools: client.tools, skills: client.skills } : null,
        usage,
        full: lastFull(entries),
        reads: filesRead(entries, held, cwd, folderOf),
      };
    },
  };
}
