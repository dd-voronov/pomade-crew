// The past conversations of a group's first mate, kept as Markdown a person reads: a file each in
// `<workspace>/Apps/pomade-crew/groups/<group's id>/conversations/`. An agent deletes its own transcripts after a while,
// and they are on one Mac. A file holds what was said, by the Owner, the first mate and Crew, without the facts of each
// turn and without the first mate's own work. The transcript is the agent's, found by the Agents app.

import { createReadStream, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";

import type { PastConversation } from "../../mates/api.ts";
import { type SaidBy, turnParts } from "../../mates/texts.ts";
import { documentPathOf } from "../groupDocuments.ts";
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
  return parts.flatMap(({ type, text }) => ((type === "text" || type === "input_text" || type === "output_text") && typeof text === "string" ? [text] : [])).join("\n");
}

/** What an agent's client puts under the user's name: commands and their output, reminders, an interrupted turn. */
const CLIENTS_OWN = /^(<(?!pasted_content)[a-zA-Z][\w-]*>|\[Request interrupted|Caveat:|# AGENTS\.md instructions)/;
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
  if (message.role === "assistant") return [{ by: "mate", at, text }];
  if (message.role !== "user" || CLIENTS_OWN.test(text)) return [];
  return turnParts(text.replace(PASTED, "").trim()).map((part) => ({ ...part, at }));
}

export async function readTranscript(path: string): Promise<Said[]> {
  const said: Said[] = [];
  for await (const line of createInterface({ input: createReadStream(path, "utf8"), crlfDelay: Infinity })) said.push(...saidIn(line));
  return said;
}

const WHO: Readonly<Record<SaidBy, string>> = { owner: "You", mate: "First mate", crew: "Crew", summary: "The summary it began with" };

export type EndedConversation = {
  sessionId: string;
  /** The group's name. */
  group: string;
  said: readonly Said[];
  /** What the next conversation opened with. */
  summary?: string | undefined;
  /** When it ended, for one whose transcript has no times. */
  endedAt: number;
};

const minute = (at: number): string => {
  const date = new Date(at);
  const two = (part: number): string => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
};

/** The file's head is a field a line, each a JSON value, which is YAML too. */
function fileOf({ sessionId, group, said, summary, endedAt: ended }: EndedConversation): { name: string; text: string } {
  const times = said.flatMap(({ at }) => (at === undefined ? [] : [at]));
  const startedAt = times[0] ?? ended;
  const endedAt = times.at(-1) ?? ended;
  const first = said.find(({ by }) => by === "owner")?.text.replace(/\s+/g, " ") ?? "";
  const about = first.length > ABOUT_MAX ? `${first.slice(0, ABOUT_MAX - 1)}…` : first;
  const head = Object.entries({ session: sessionId, started: new Date(startedAt).toISOString(), ended: new Date(endedAt).toISOString(), about }).map(([name, value]) => `${name}: ${JSON.stringify(value)}`);
  const parts = said.map(({ by, at, text }) => `**${WHO[by]}**${at === undefined ? "" : ` · ${minute(at)}`}\n\n${text}`);
  return {
    name: `${minute(startedAt).slice(0, 10)}-${sessionId.replace(/[^\w-]/g, "").slice(0, 8)}.md`,
    text: [
      `---\n${head.join("\n")}\n---`,
      `# First mate of ${group}, ${minute(startedAt)} to ${minute(endedAt)}`,
      ...(parts.length > 0 ? parts : ["What was said is not here: Crew could not find the agent's transcript."]),
      ...(summary === undefined ? [] : [`**The summary for the next conversation**\n\n${summary}`]),
    ].join("\n\n") + "\n",
  };
}

type Head = { session: string; started: number; ended: number; about: string };

/** The fields of a file's head; undefined when it is no file of Crew's. */
function headOf(text: string): Head | undefined {
  const fields = Object.fromEntries((/^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "").split("\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1)]));
  try {
    const [session, started, ended, about] = ["session", "started", "ended", "about"].map((name) => JSON.parse(fields[name] ?? "") as unknown);
    if (typeof session !== "string" || typeof started !== "string" || typeof ended !== "string" || typeof about !== "string") return undefined;
    const times = [Date.parse(started), Date.parse(ended)] as const;
    return times.some(Number.isNaN) ? undefined : { session, started: times[0], ended: times[1], about };
  } catch {
    return undefined;
  }
}

export type Conversations = {
  /** Writes one down, over what was kept of the same one before. */
  keep(groupId: string, ended: EndedConversation): void;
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
      writeWhole(join(folder, name), text);
    },
    list: (groupId, except) =>
      written(groupId)
        .filter(({ head }) => head.session !== except)
        .map(({ path, head }) => ({ path, startedAt: head.started, endedAt: head.ended, about: head.about }))
        .sort((a, b) => b.endedAt - a.endedAt),
    sessions: (groupId) => written(groupId).map(({ head }) => head.session),
  };
}
