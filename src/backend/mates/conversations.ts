// The past conversations of a group's leader, kept as Markdown a person reads: a file each in
// `<workspace>/Apps/pomade-crew/groups/<group's id>/conversations/`. An agent deletes its own transcripts after a while,
// and they are on one Mac. A file holds what was said, by the Owner, the Group Leader and Crew, without the facts of each
// turn and without the Group Leader's own work. The transcript is the agent's (`shelf.ts` finds it). Both ways of working
// write here, and the summary of a conversation is added once there is one.

import { createReadStream, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";

import type { PastConversation } from "../../mates/api.ts";
import { type SaidBy, turnParts } from "../../mates/texts.ts";
import { documentPathOf } from "../groupDocuments.ts";
import { clockWords } from "../macClock.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

export const CONVERSATIONS_FOLDER = "conversations";
const ABOUT_MAX = 160;

export type Said = { by: SaidBy; at: number | undefined; text: string };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The text of a message's content; undefined for the result of a tool. */
function textIn(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  const parts = content.filter(isObject);
  if (parts.some(({ type }) => type === "tool_result")) return undefined;
  const texts = parts.flatMap(({ type, text }) => ((type === "text" || type === "input_text" || type === "output_text") && typeof text === "string" ? [text] : []));
  // The engine cuts one text into several blocks.
  return texts.join(FRAMED.test(texts[0] ?? "") ? "" : "\n");
}

/** What an agent's client puts under the user's name: commands and their output, reminders, an interrupted turn. */
/** The heads of an input to a Group Leader of Crew's own sessions, as the engine writes them (`servedFrame.ts` there). */
const FRAMED = /^\u2063FIRSTMATE_OP: v1 /;
const FRAME = /(?:\n\n)?\u2063FIRSTMATE_OP: v1 (context|wake|user)(?: [a-z-]+)?: /;

/** The parts of such an input a person reads. */
function framedParts(text: string): { by: SaidBy; text: string }[] {
  const [, ...parts] = text.replaceAll("\u2064", "").split(FRAME);
  return parts.flatMap((kind, index) => {
    if (index % 2 !== 0 || kind === "context") return [];
    const words = (parts[index + 1] ?? "").trim().replace(kind === "user" ? /^\[user\]\s*/ : /^\[fm-op\]\s*/, "");
    return words === "" ? [] : [{ by: kind === "user" ? "owner" : "crew", text: words } as const];
  });
}

const CLIENTS_OWN = /^(<(?!pasted_content)[a-zA-Z][\w-]*>|\[Request interrupted|Caveat:|# AGENTS\.md instructions)/;
/** What Claude Code puts where a cut turn had no answer. Its other `<synthetic>` messages are failures. */
const FILLER = "No response requested.";
const PASTED = /<\/?pasted_content[^>]*>\n?/g;

/** What one line of a transcript says, of Claude Code's or of Codex's; empty for all else it holds. */
export function saidIn(line: string): Said[] {
  let record: unknown;
  try {
    record = JSON.parse(line);
  } catch {
    return [];
  }
  if (!isObject(record) || record.isSidechain === true || record.isMeta === true || record.isCompactSummary === true || record.isVisibleInTranscriptOnly === true) return [];
  const isCodex = record.type === "response_item" && isObject(record.payload) && record.payload.type === "message";
  const message = isCodex ? record.payload : record.type === "user" || record.type === "assistant" ? record.message : undefined;
  if (!isObject(message)) return [];
  const text = textIn(message.content)?.trim();
  if (text === undefined || text === "") return [];
  const time = typeof record.timestamp === "string" ? Date.parse(record.timestamp) : Number.NaN;
  const at = Number.isNaN(time) ? undefined : time;
  if (message.role === "assistant") return message.model === "<synthetic>" && text === FILLER ? [] : [{ by: "mate", at, text }];
  if (message.role !== "user" || CLIENTS_OWN.test(text)) return [];
  if (FRAMED.test(text)) return framedParts(text).map((part) => ({ ...part, at }));
  return turnParts(text.replace(PASTED, "").trim()).map((part) => ({ ...part, at }));
}

export async function readTranscript(path: string): Promise<Said[]> {
  const said: Said[] = [];
  for await (const line of createInterface({ input: createReadStream(path, "utf8"), crlfDelay: Infinity })) said.push(...saidIn(line));
  return said;
}

const WHO: Readonly<Record<SaidBy, string>> = { owner: "You", mate: "Group Leader", crew: "Crew" };

export type EndedConversation = {
  sessionId: string;
  /** The group's name. */
  group: string;
  said: readonly Said[];
  /** When it ended, for one whose transcript has no times. */
  endedAt: number;
};

/** What was made of a conversation after it ended; `costUsd` is what that cost at list prices, null when it was not told. */
export type Summary = { text: string; costUsd: number | null };
/** The head's field of a file with a summary. */
const SUMMED = "summary_cost_usd";

const dayIn = (at: number): string => {
  const date = new Date(at);
  const two = (part: number): string => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};
const minute = (at: number): string => `${dayIn(at)} ${clockWords(at)}`;

/** The file's head is a field a line, each a JSON value, which is YAML too. */
function fileOf({ sessionId, group, said, endedAt: ended }: EndedConversation): { name: string; text: string } {
  const times = said.flatMap(({ at }) => (at === undefined ? [] : [at]));
  const startedAt = times[0] ?? ended;
  const endedAt = times.at(-1) ?? ended;
  const first = said.find(({ by }) => by === "owner")?.text.replace(/\s+/g, " ") ?? "";
  const about = first.length > ABOUT_MAX ? `${first.slice(0, ABOUT_MAX - 1)}…` : first;
  const head = Object.entries({ session: sessionId, started: new Date(startedAt).toISOString(), ended: new Date(endedAt).toISOString(), about }).map(([name, value]) => `${name}: ${JSON.stringify(value)}`);
  const parts = said.map(({ by, at, text }) => `**${WHO[by]}**${at === undefined ? "" : ` · ${minute(at)}`}\n\n${text}`);
  return {
    name: `${dayIn(startedAt)}-${sessionId.replace(/[^\w-]/g, "").slice(0, 8)}.md`,
    text: [
      `---\n${head.join("\n")}\n---`,
      `# Group Leader of ${group}, ${minute(startedAt)} to ${minute(endedAt)}`,
      ...(parts.length > 0 ? parts : ["What was said is not here: Crew could not find the agent's transcript."]),
    ].join("\n\n") + "\n",
  };
}

type Head = { session: string; started: number; ended: number; about: string; summed: boolean };

/** The fields of a file's head; undefined when it is no file of Crew's. */
function headOf(text: string): Head | undefined {
  const fields = Object.fromEntries((/^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "").split("\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)]));
  try {
    const [session, started, ended, about] = ["session", "started", "ended", "about"].map((name) => JSON.parse(fields[name] ?? "") as unknown);
    if (typeof session !== "string" || typeof started !== "string" || typeof ended !== "string" || typeof about !== "string") return undefined;
    const times = [Date.parse(started), Date.parse(ended)] as const;
    return times.some(Number.isNaN) ? undefined : { session, started: times[0], ended: times[1], about, summed: fields[SUMMED] !== undefined };
  } catch {
    return undefined;
  }
}

export type Conversations = {
  /** Writes one down, over what was kept of the same one before, but for one that has its summary and to which nothing was added. */
  keep(groupId: string, ended: EndedConversation): void;
  /** Puts the summary at the end of one that is written down, once. */
  sum(groupId: string, sessionId: string, summary: Summary): void;
  isSummed(groupId: string, sessionId: string): boolean;
  /** `except` is the session that goes on: the Owner may have gone back to a past one. */
  list(groupId: string, except: string | undefined): PastConversation[];
  /** The sessions of those written down. */
  sessions(groupId: string): string[];
};

export function conversations(workspace: string): Conversations {
  const folderOf = (groupId: string): string => `${dirname(documentPathOf(groupId))}/${CONVERSATIONS_FOLDER}`;
  const written = (groupId: string): { path: string; head: Head }[] => {
    const folder = folderOf(groupId);
    return (whenThere(() => readdirSync(join(workspace, folder))) ?? [])
      .filter((name) => name.endsWith(".md"))
      .flatMap((name) => {
        const path = `${folder}/${name}`;
        const head = headOf(whenThere(() => readFileSync(join(workspace, path), "utf8")) ?? "");
        return head === undefined ? [] : [{ path, head }];
      });
  };
  return {
    keep(groupId, ended) {
      const { name, text } = fileOf(ended);
      const folder = join(workspace, folderOf(groupId));
      mkdirSync(folder, { recursive: true });
      const [before, now] = [headOf(whenThere(() => readFileSync(join(folder, name), "utf8")) ?? ""), headOf(text)];
      if (before?.summed && before.session === ended.sessionId && before.ended === now?.ended) return;
      writeWhole(join(folder, name), text);
    },
    sum(groupId, sessionId, { text, costUsd }) {
      const { path, head } = written(groupId).find(({ head: { session } }) => session === sessionId) ?? {};
      if (path === undefined || head?.summed) return;
      const file = join(workspace, path);
      const [first = "", ...rest] = readFileSync(file, "utf8").split("\n---\n");
      writeWhole(file, `${[`${first}\n${SUMMED}: ${JSON.stringify(costUsd)}`, ...rest].join("\n---\n")}\n**Summary, written after the conversation ended**\n\n${text.trim()}\n`);
    },
    isSummed: (groupId, sessionId) => written(groupId).some(({ head }) => head.session === sessionId && head.summed),
    list: (groupId, except) =>
      written(groupId)
        .filter(({ head }) => head.session !== except)
        .map(({ path, head }) => ({ path, startedAt: head.started, endedAt: head.ended, about: head.about }))
        .sort((a, b) => b.endedAt - a.endedAt),
    sessions: (groupId) => written(groupId).map(({ head }) => head.session),
  };
}
