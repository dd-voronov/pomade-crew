// The sessions of the engines' agents for Crew's session view: reads one group's engine for each question, says where its
// agent stands, and tells the views when a session they read moved. Keeps nothing but what was asked for last.

import { join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, type HostClient, HostError } from "pomade-kit/sdk";

import type { Engine, EngineCount } from "../../engine/contract.ts";
import { MATE_LANE, SESSION_CHANGED, SESSION_METHODS, type SessionAnswer, type SessionCancel, type SessionChange, type SessionEarlier, type SessionFound, type SessionKey, type SessionPicture, type SessionResult, type SessionSend, type SessionStanding, type SessionStatus } from "../../engine/sessionApi.ts";
import type { InsideAnswer } from "../../engine/insideApi.ts";
import type { Group } from "../../groups/api.ts";
import { MATE_METHODS, MATES_CHANGED, type MateSend, type PastConversations } from "../../mates/api.ts";
import type { Conversations } from "../mates/conversations.ts";
import { MATE_REFUSALS } from "../../mates/words.ts";
import { insideAnswer } from "./inside.ts";
import { filePartOf, sessionFilesOf, type SessionFiles } from "./sessionFiles.ts";
import { earlierThan, type EngineRead, type EngineTranscript, partOf, sentPicture } from "./sessionLines.ts";

/** A session is told of at most this often, and only while someone read it lately; a view that is shown reads at least each ten seconds. */
const TELL_MS = 250;
const READ_LATELY_MS = 30_000;
/** What stands on a task's record is read again after this long: while words stream in, a view asks four times a second. */
const RECORD_MS = 1000;
/** The context of a session that is watched is counted again after this long: each count is its client's work. */
const COUNT_MS = 5000;
/** The engine's channel for what its agents do, a word of theirs at a time. */
const DOINGS = "inf:event";

type RunningEngine = { group: Group; engine: Pick<Engine, "ask" | "sessions" | "cards" | "crew"> };
export type SessionViewOptions = {
  /** The files that wait for the Owner's words, of a card's field too. */
  files: SessionFiles;
  workspace: string;
  /** The engine that runs for a group. */
  engineOf: (groupId: string) => RunningEngine | undefined;
  /** The groups whose engines run, and whether others are still to come. */
  engines: () => { running: string[]; starting: boolean };
  /** The conversations with Group Leaders that are written down, of both ways of working. */
  written: Pick<Conversations, "list" | "sessions">;
  /** The Owner started the leader of the group fresh, and pressed for it then. */
  ended: (groupId: string, at: number) => void;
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
  status: string;
  activity: string | null;
  waitingCardId: string | null;
  captainWait?: boolean;
  flags: { needsYou: boolean };
  cards: { id: string; title: string; ending?: string }[];
  browser?: { state: string; control?: string };
  /** With the provider before it. */
  model: string | null;
  reasoning?: { level: string };
  cost?: { usd: number };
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
const isUnknown = (error: unknown): boolean => error instanceof Error && error.message.startsWith("Unknown task");

export function sessionView({ workspace, engineOf, engines, files, written, ended, say }: SessionViewOptions): SessionView {
  let pomade: Pick<HostClient, "events"> | undefined;
  /** The sessions read lately, by group and lane: when last, and the word of a change that is on its way. */
  const watched = new Map<string, { at: number; telling?: NodeJS.Timeout }>();
  const records = new Map<string, { at: number; record: Promise<TaskRecord> }>();
  const counts = new Map<string, { at: number; standing: SessionStanding; count: EngineCount | null }>();
  const nameOf = (groupId: string, lane: string): string => `${groupId}/${lane}`;

  const running = ({ groupId }: SessionKey): RunningEngine => {
    const found = engineOf(groupId);
    if (!found) throw new HostError("not-found", `No engine runs for the group ${groupId}.`);
    return found;
  };
  const ask = async <Answer>(key: SessionKey, request: string, ...args: unknown[]): Promise<Answer> => (await running(key).engine.ask(request, args)) as Answer;

  const readRecord = async (key: SessionKey): Promise<TaskRecord> => {
    const task = await ask<EngineTask>(key, "inf:tasks:detail", key.lane);
    // The task's own `projectId` names a project of the engine's board, which is not its folder's id.
    const folder = running(key).engine.cards.taskOf(key.lane)?.project;
    const repo = folder === undefined ? undefined : (await ask<{ id: string; path: string }[]>(key, "inf:repos:list")).find(({ id }) => id === folder);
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

  /** The last count, at once. A new one is asked for beside it and told as a change, so that no line waits for a client. */
  const countOf = (key: SessionKey, standing: SessionStanding): EngineCount | null => {
    const now = Date.now();
    const name = `${nameOf(key.groupId, key.lane)}/${key.past ?? ""}`;
    for (const [each, { at }] of counts) if (each !== name && now - at > READ_LATELY_MS) counts.delete(each);
    const kept = counts.get(name);
    if (kept && kept.standing === standing && (standing === "closed" || now - kept.at < COUNT_MS)) return kept.count;
    const asked = { at: now, standing, count: kept?.count ?? null };
    counts.set(name, asked);
    running(key)
      .engine.sessions.count(key.lane, key.past)
      .then((count) => {
        const isSame = JSON.stringify(count) === JSON.stringify(asked.count);
        asked.count = count;
        if (!isSame) tell(nameOf(key.groupId, key.lane), key);
      })
      .catch((error: unknown) => say(`a session's context was not counted: ${String(error)}`));
    return asked.count;
  };
  const contextOf = (count: EngineCount | null): SessionStatus["context"] => count && { total: count.total, max: count.max };

  const unread = (error: unknown): "unread" => {
    say(`a session was not read: ${String(error)}`);
    return "unread";
  };
  /** A Group Leader has no task: its session stands for itself, and one that ended is read alone. */
  const readMate = (key: SessionKey, held: string | undefined): SessionAnswer => {
    const { mate } = running(key).engine.sessions;
    const live = key.past === undefined ? mate.live() : { busy: false, text: "", since: null };
    let lines: ReturnType<typeof partOf> | "unread";
    try {
      const found = mate.read(key.past, held) as EngineRead | undefined;
      if (!found) return { status: "missing" };
      lines = partOf(found);
    } catch (error) {
      lines = unread(error);
    }
    const standing = key.past !== undefined ? "closed" : live.busy ? "working" : "idle";
    const count = countOf(key, standing);
    const session = key.past ?? mate.present();
    const agent: SessionStatus = { context: contextOf(count), model: count?.model ?? null, effort: null, costUsd: null, ...(session === undefined ? {} : { session }) };
    return { status: "ok", title: "", project: null, standing, agent, since: live.since, live: live.text, waitingCard: null, cards: [], change: null, lines };
  };
  const read = async (key: SessionKey, held: string | undefined): Promise<SessionAnswer> => {
    if (!engineOf(key.groupId)) return { status: "missing" };
    const name = nameOf(key.groupId, key.lane);
    watched.set(name, { ...watched.get(name), at: Date.now() });
    if (key.lane === MATE_LANE) return readMate(key, held);
    try {
      const [{ task, project }, live, lines] = await Promise.all([
        recordOf(key),
        ask<Live>(key, "inf:tasks:crewmate:live", key.lane),
        ask<EngineRead>(key, "inf:tasks:crewmate", key.lane, ...(held === undefined ? [] : [held])).then(partOf, (error: unknown) => {
          if (isUnknown(error)) throw error;
          return unread(error);
        }),
      ]);
      const cards = task.cards.map(({ id, title, ending }) => ({ id, title, ...(ending === undefined ? {} : { ending }) }));
      const standing = standingOf(task, live);
      const count = countOf(key, standing);
      const { started } = running(key).engine.crew(key.lane).get(key.lane) ?? {};
      const agent: SessionStatus = { context: contextOf(count), model: task.model?.slice(task.model.indexOf("/") + 1) ?? count?.model ?? null, effort: task.reasoning?.level ?? null, costUsd: task.cost?.usd ?? null, ...(started ? { started } : {}) };
      return { status: "ok", title: task.title, project, standing, agent, since: live.since, live: live.text, waitingCard: task.waitingCardId, cards, change: changeOf(task), lines };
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

  const matesChanged = (): void => void pomade?.events.publish(MATES_CHANGED, {}).catch((error: unknown) => say(`a Group Leader's change was not told: ${String(error)}`));

  const find = async (session: string): Promise<SessionFound> => {
    const { running: groups, starting } = engines();
    for (const groupId of groups) {
      const found = engineOf(groupId);
      const owner = found?.engine.sessions.ownerOf(session);
      if (!found || !owner) continue;
      const key = { groupId, ...owner };
      if (owner.lane === MATE_LANE) return { status: "ok", key, title: found.group.name, project: null };
      const { task, project } = await recordOf(key);
      return { status: "ok", key, title: task.title, project };
    }
    return { status: starting ? "starting" : "missing" };
  };
  /** One that is written down has its summary there; any other is read from the engine. */
  const past = (groupId: string): PastConversations => {
    const { mate } = engineOf(groupId)?.engine.sessions ?? {};
    const inFiles = written.sessions(groupId);
    const others = (mate?.past() ?? []).filter(({ id }) => !inFiles.includes(id)).map(({ id, ...times }) => ({ path: "", session: id, ...times }));
    return { conversations: [...written.list(groupId, mate?.present()), ...others].sort((a, b) => b.endedAt - a.endedAt) };
  };

  const asPicture = (found: { mimeType?: string; data?: string } | null): SessionPicture | null => (found?.data !== undefined && found.mimeType !== undefined ? { type: found.mimeType, data: found.data } : null);
  const picture = async (key: SessionKey, ref: string): Promise<SessionPicture | null> => {
    if (key.lane === MATE_LANE) return asPicture(running(key).engine.sessions.mate.picture(key.past, ref));
    const sent = sentPicture(ref);
    const found = sent ? await ask<{ mimeType?: string; data?: string }>(key, "inf:pictures:sent", sent.owner, sent.number) : await ask<{ mimeType?: string; data?: string } | null>(key, "inf:tasks:crewmate:picture", key.lane, ref);
    return asPicture(found);
  };
  /** What the engine answers to the Owner's words and to Stop. */
  const told = async (key: SessionKey, request: string, ...args: unknown[]): Promise<SessionSend> => {
    const answer = await ask<{ ok: boolean; text?: string }>(key, request, key.lane, ...args);
    records.delete(nameOf(key.groupId, key.lane));
    return answer.ok ? { status: "done" } : { status: "refused", reason: answer.text ?? "" };
  };

  const inside = async (key: SessionKey): Promise<InsideAnswer> => {
    const { group, engine } = running(key);
    const found = await engine.sessions.inside(key.lane, key.past);
    if (!found) return { status: "missing" };
    const mate = key.lane === MATE_LANE;
    return insideAnswer(found, { workspace, mate, projects: group.projects, project: mate ? null : (await recordOf(key)).project });
  };

  const send = async (key: SessionKey, params: JsonValue): Promise<SessionSend> => {
    const chosen = sessionFilesOf(fields(params).files);
    const { text = "" } = fields(params);
    if (typeof text !== "string" || (text === "" && chosen.length === 0)) throw invalid();
    if (key.past !== undefined) return { status: "refused", reason: "This conversation has ended." };
    const given = chosen.length > 0 ? files.of(chosen, key.lane === MATE_LANE) : undefined;
    if (key.lane === MATE_LANE) await ask(key, "inf:converse", { text, ...given });
    const answer: SessionSend = key.lane === MATE_LANE ? { status: "done" } : await told(key, "inf:task:steer", text, ...(given ? [given] : []));
    if (answer.status === "done") files.drop(chosen);
    return answer;
  };

  const cancel = async (key: SessionKey, id: string): Promise<SessionCancel> => {
    // Only a Group Leader's present conversation has lines that can be cancelled.
    if (key.lane !== MATE_LANE || key.past !== undefined) throw invalid();
    const { mate } = running(key).engine.sessions;
    const text = mate.waiting().find((message) => message.id === id)?.text ?? "";
    if ((await mate.cancel(id)) === "read") return { status: "heard" };
    tell(nameOf(key.groupId, key.lane), key);
    matesChanged();
    return { status: "cancelled", text };
  };

  const serve =
    (answer: (key: SessionKey, params: JsonValue) => Promise<SessionAnswer | InsideAnswer | SessionEarlier | SessionResult | SessionPicture | SessionSend | SessionCancel | null>): ApiHandler =>
    async (params) =>
      (await answer(keyIn(params), params)) as unknown as JsonValue;

  return {
    handlers: {
      [SESSION_METHODS.find]: async (params) => (await find(textIn(params, "session"))) as unknown as JsonValue,
      [MATE_METHODS.past]: (params) => Promise.resolve(past(textIn(params, "groupId")) as unknown as JsonValue),
      [MATE_METHODS.fresh]: async (params) => {
        const key = { groupId: textIn(params, "groupId"), lane: MATE_LANE };
        // A message sent while the old session closes is of the new conversation.
        const at = Date.now();
        const done: MateSend = (await running(key).engine.sessions.mate.fresh()) ? { status: "done" } : { status: "refused", reason: MATE_REFUSALS.onTurn };
        if (done.status === "done") {
          ended(key.groupId, at);
          tell(nameOf(key.groupId, key.lane), key);
          matesChanged();
        }
        return done as unknown as JsonValue;
      },
      [SESSION_METHODS.read]: serve((key, params) => read(key, fields(params).held === undefined ? undefined : textIn(params, "held"))),
      [SESSION_METHODS.earlier]: serve(async (key, params) => {
        const { before } = fields(params);
        if (typeof before !== "number") throw invalid();
        const { lane, past: ended } = key;
        if (lane === MATE_LANE) {
          const whole = running(key).engine.sessions.mate.read(ended, undefined) as EngineTranscript | undefined;
          return earlierThan(whole ?? { earlier: 0, lines: [], revision: "" }, before);
        }
        return earlierThan(await ask<EngineTranscript>(key, "inf:tasks:crewmate", key.lane), before);
      }),
      [SESSION_METHODS.inside]: serve(inside),
      [SESSION_METHODS.result]: serve(async (key, params) => {
        const ref = textIn(params, "ref");
        return key.lane === MATE_LANE ? running(key).engine.sessions.mate.result(key.past, ref) : ask<SessionResult | null>(key, "inf:tasks:crewmate:result", key.lane, ref);
      }),
      [SESSION_METHODS.picture]: serve((key, params) => picture(key, textIn(params, "ref"))),
      [SESSION_METHODS.file]: serve((_, params) => {
        files.part(filePartOf(params));
        return Promise.resolve(null);
      }),
      [SESSION_METHODS.send]: serve(send),
      [SESSION_METHODS.cancel]: serve((key, params) => cancel(key, textIn(params, "id"))),
      [SESSION_METHODS.interrupt]: serve((key) => {
        // The Group Leader's turn is not the Owner's to end here.
        if (key.lane === MATE_LANE) throw invalid();
        return told(key, "inf:task:interrupt");
      }),
    },
    connected(host) {
      pomade = host;
    },
    heard(groupId, channel, payload) {
      if (channel !== DOINGS || typeof payload !== "object" || payload === null) return;
      // What names no task is of the conversation with the Group Leader.
      const { taskId = MATE_LANE } = payload as { taskId?: unknown };
      if (typeof taskId === "string") tell(nameOf(groupId, taskId), { groupId, lane: taskId });
    },
  };
}
