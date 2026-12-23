// The sessions of the engines' agents for Crew's session view: reads one group's engine for each question, says where its
// agent stands, and tells the views when a session they read moved. Keeps nothing but what was asked for last.

import { join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, type HostClient, HostError } from "pomade-kit/sdk";

import type { Engine } from "../../engine/contract.ts";
import { SESSION_CHANGED, SESSION_METHODS, type SessionAnswer, type SessionChange, type SessionEarlier, type SessionFile, type SessionKey, type SessionPicture, type SessionResult, type SessionSend, type SessionStanding } from "../../engine/sessionApi.ts";
import type { Group } from "../../groups/api.ts";
import { sessionFiles } from "./sessionFiles.ts";
import { earlierThan, type EngineRead, type EngineTranscript, partOf, sentPicture } from "./sessionLines.ts";

/** A session is told of at most this often, and only while someone read it lately; a view that is shown reads at least each ten seconds. */
const TELL_MS = 250;
const READ_LATELY_MS = 30_000;
/** What stands on a task's record is read again after this long: while words stream in, a view asks four times a second. */
const RECORD_MS = 1000;
/** The engine's channel for what its agents do, a word of theirs at a time. */
const DOINGS = "inf:event";

type RunningEngine = { group: Group; engine: Pick<Engine, "ask"> };
export type SessionViewOptions = {
  workspace: string;
  /** The engine that runs for a group. */
  engineOf: (groupId: string) => RunningEngine | undefined;
  say: (words: string) => void;
};
export type SessionView = {
  handlers: Record<string, ApiHandler>;
  /** The connection there is now, or none. */
  connected: (host: Pick<HostClient, "events"> | undefined) => void;
  /** What an engine told of its group's agents. */
  heard: (groupId: string, channel: string, payload: unknown) => void;
};

/** What is read of a task's record (the engine's `TaskDetail`). */
type EngineTask = {
  title: string;
  projectId: string;
  status: string;
  activity: string | null;
  waitingCardId: string | null;
  captainWait?: boolean;
  flags: { needsYou: boolean };
  cards: { id: string; title: string; ending?: string }[];
  browser?: { state: string; control?: string };
  delivery: { prUrl?: string; prNumber?: number; changeLabel?: string; ci?: "green" | "red" | "pending" | "no-pr" | "merged" } | null;
};
/** Its project is Pomade's that has the folder of the engine's. */
type TaskRecord = { task: EngineTask; project: { id: string; name: string } | null };
type Live = { text: string; since: number | null };

const CHECKS = {
  green: { state: "ok", words: "checks passed" },
  merged: { state: "ok", words: "merged" },
  red: { state: "failed", words: "checks failed" },
  pending: { state: "running", words: "checks running" },
} as const;

function changeOf(task: EngineTask): SessionChange | null {
  const { prUrl, prNumber, changeLabel, ci } = task.delivery ?? {};
  const label = changeLabel ?? (prNumber === undefined ? undefined : `#${prNumber}`);
  if (label === undefined && prUrl === undefined) return null;
  return { label: label ?? "", url: prUrl ?? null, checks: ci === undefined || ci === "no-pr" ? null : CHECKS[ci] };
}

function standingOf(task: EngineTask, live: Live): SessionStanding {
  if (task.status === "done" || task.status === "dropped") return "closed";
  if (task.browser?.state === "open" && task.browser.control === "captain") return "paused";
  if (task.activity === "running" || task.activity === "starting" || live.since !== null) return "working";
  return task.waitingCardId !== null || task.flags.needsYou || task.captainWait === true ? "waiting" : "idle";
}

const invalid = (): HostError => new HostError("invalid-params", "Give a `groupId` and a `lane`, and what the method asks for beside them.");
const fields = (params: JsonValue): Readonly<Record<string, JsonValue | undefined>> => (typeof params === "object" && params !== null && !Array.isArray(params) ? params : {});
function textIn(params: JsonValue, name: string): string {
  const value = fields(params)[name];
  if (typeof value !== "string" || value === "") throw invalid();
  return value;
}
function keyIn(params: JsonValue): SessionKey {
  const { past } = fields(params);
  return { groupId: textIn(params, "groupId"), lane: textIn(params, "lane"), ...(past === undefined ? {} : { past: textIn(params, "past") }) };
}
function filesIn(params: JsonValue): SessionFile[] {
  const { files = [] } = fields(params);
  if (!Array.isArray(files)) throw invalid();
  return files.map((each) => ({ id: textIn(each, "id"), name: textIn(each, "name") }));
}
const isUnknown = (error: unknown): boolean => error instanceof Error && error.message.startsWith("Unknown task");

export function sessionView({ workspace, engineOf, say }: SessionViewOptions): SessionView {
  let pomade: Pick<HostClient, "events"> | undefined;
  /** The sessions read lately, by group and lane: when last, and the word of a change that is on its way. */
  const watched = new Map<string, { at: number; telling?: NodeJS.Timeout }>();
  const records = new Map<string, { at: number; record: Promise<TaskRecord> }>();
  const files = sessionFiles();
  const nameOf = (groupId: string, lane: string): string => `${groupId}/${lane}`;

  const running = ({ groupId }: SessionKey): RunningEngine => {
    const found = engineOf(groupId);
    if (!found) throw new HostError("not-found", `No engine runs for the group ${groupId}.`);
    return found;
  };
  const ask = async <Answer>(key: SessionKey, request: string, ...args: unknown[]): Promise<Answer> => (await running(key).engine.ask(request, args)) as Answer;

  const readRecord = async (key: SessionKey): Promise<TaskRecord> => {
    const task = await ask<EngineTask>(key, "inf:tasks:detail", key.lane);
    const repo = (await ask<{ id: string; path: string }[]>(key, "inf:repos:list")).find(({ id }) => id === task.projectId);
    const project = repo && running(key).group.projects.find(({ root }) => join(workspace, root) === repo.path);
    return { task, project: project ? { id: project.id, name: project.name } : null };
  };
  const recordOf = (key: SessionKey): Promise<TaskRecord> => {
    const name = nameOf(key.groupId, key.lane);
    const now = Date.now();
    for (const [each, { at }] of records) if (now - at >= RECORD_MS) records.delete(each);
    const kept = records.get(name);
    if (kept) return kept.record;
    const record = readRecord(key);
    records.set(name, { at: now, record });
    return record;
  };

  const read = async (key: SessionKey, held: string | undefined): Promise<SessionAnswer> => {
    if (!engineOf(key.groupId)) return { status: "missing" };
    const name = nameOf(key.groupId, key.lane);
    watched.set(name, { ...watched.get(name), at: Date.now() });
    try {
      const [{ task, project }, live, lines] = await Promise.all([
        recordOf(key),
        ask<Live>(key, "inf:tasks:crewmate:live", key.lane),
        ask<EngineRead>(key, "inf:tasks:crewmate", key.lane, ...(held === undefined ? [] : [held])).then(partOf, (error: unknown) => {
          if (isUnknown(error)) throw error;
          say(`a session was not read: ${String(error)}`);
          return "unread" as const;
        }),
      ]);
      const cards = task.cards.map(({ id, title, ending }) => ({ id, title, ...(ending === undefined ? {} : { ending }) }));
      return { status: "ok", title: task.title, project, standing: standingOf(task, live), since: live.since, live: live.text, waitingCard: task.waitingCardId, cards, change: changeOf(task), lines };
    } catch (error) {
      if (isUnknown(error)) return { status: "missing" };
      throw error;
    }
  };

  const tell = (name: string, key: SessionKey): void => {
    const seen = watched.get(name);
    if (!seen || seen.telling) return;
    if (Date.now() - seen.at > READ_LATELY_MS) return void watched.delete(name);
    seen.telling = setTimeout(() => {
      delete seen.telling;
      pomade?.events.publish(SESSION_CHANGED, key).catch((error: unknown) => say(`a session's change was not told: ${String(error)}`));
    }, TELL_MS);
    seen.telling.unref();
  };

  const picture = async (key: SessionKey, ref: string): Promise<SessionPicture | null> => {
    const sent = sentPicture(ref);
    const found = sent ? await ask<{ mimeType?: string; data?: string }>(key, "inf:pictures:sent", sent.owner, sent.number) : await ask<{ mimeType?: string; data?: string } | null>(key, "inf:tasks:crewmate:picture", key.lane, ref);
    return found?.data !== undefined && found.mimeType !== undefined ? { type: found.mimeType, data: found.data } : null;
  };
  /** What the engine answers to the Owner's words and to Stop. */
  const told = async (key: SessionKey, request: string, ...args: unknown[]): Promise<SessionSend> => {
    const answer = await ask<{ ok: boolean; text?: string }>(key, request, key.lane, ...args);
    records.delete(nameOf(key.groupId, key.lane));
    return answer.ok ? { status: "done" } : { status: "refused", reason: answer.text ?? "" };
  };

  const send = async (key: SessionKey, params: JsonValue): Promise<SessionSend> => {
    const chosen = filesIn(params);
    const { text = "" } = fields(params);
    if (typeof text !== "string" || (text === "" && chosen.length === 0)) throw invalid();
    const answer = await told(key, "inf:task:steer", text, ...(chosen.length > 0 ? [files.of(chosen)] : []));
    if (answer.status === "done") files.drop(chosen);
    return answer;
  };

  const serve =
    (answer: (key: SessionKey, params: JsonValue) => Promise<SessionAnswer | SessionEarlier | SessionResult | SessionPicture | SessionSend | null>): ApiHandler =>
    async (params) =>
      (await answer(keyIn(params), params)) as unknown as JsonValue;

  return {
    handlers: {
      [SESSION_METHODS.read]: serve((key, params) => read(key, fields(params).held === undefined ? undefined : textIn(params, "held"))),
      [SESSION_METHODS.earlier]: serve(async (key, params) => {
        const { before } = fields(params);
        if (typeof before !== "number") throw invalid();
        return earlierThan(await ask<EngineTranscript>(key, "inf:tasks:crewmate", key.lane), before);
      }),
      [SESSION_METHODS.result]: serve((key, params) => ask<SessionResult | null>(key, "inf:tasks:crewmate:result", key.lane, textIn(params, "ref"))),
      [SESSION_METHODS.picture]: serve((key, params) => picture(key, textIn(params, "ref"))),
      [SESSION_METHODS.file]: serve((_, params) => {
        const { at } = fields(params);
        if (typeof at !== "number") throw invalid();
        files.part({ id: textIn(params, "id"), at, data: textIn(params, "data") });
        return Promise.resolve(null);
      }),
      [SESSION_METHODS.send]: serve(send),
      [SESSION_METHODS.interrupt]: serve((key) => told(key, "inf:task:interrupt")),
    },
    connected(host) {
      pomade = host;
    },
    heard(groupId, channel, payload) {
      if (channel !== DOINGS || typeof payload !== "object" || payload === null) return;
      const { taskId } = payload as { taskId?: unknown };
      if (typeof taskId === "string") tell(nameOf(groupId, taskId), { groupId, lane: taskId });
    },
  };
}
