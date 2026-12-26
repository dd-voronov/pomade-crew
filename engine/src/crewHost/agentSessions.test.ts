import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openCheckedDatabase } from "@core/storage/db";
import { FIRSTMATE_SESSION_ID } from "@shared/observe";
import { describe, expect, it } from "vitest";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { agentSessions } from "./agentSessions";

const OLD = "11111111-1111-4111-8111-111111111111";
const NOW = "22222222-2222-4222-8222-222222222222";
const CREW = "33333333-3333-4333-8333-333333333333";
const LATER = "44444444-4444-4444-8444-444444444444";

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 9, minute)).toISOString();
const line = (session: string, minute: number, role: "user" | "assistant", content: unknown) =>
  `${JSON.stringify({ type: role, uuid: `${session.slice(0, 4)}-${minute}`, sessionId: session, timestamp: at(minute), message: { role, content, ...(role === "assistant" ? { id: `m-${minute}` } : {}) } })}\n`;
const said = (text: string) => [{ type: "text", text }];

const minute = (count: number) => Date.UTC(2026, 0, 1, 9, count);
/** A message of the captain's whose turn has not ended, as the first mate's agent tells of it. */
const message = (id: string, text: string, sent: number, over: object = {}) => ({
  ask: { id, text, at: minute(sent), deliveryFacts: { entries: [] }, messageFiles: [] },
  waits: true,
  cancels: true,
  ...over,
});

function world({ open = true, saved = null }: { open?: boolean; saved?: string | null } = {}) {
  const messages: ReturnType<typeof message>[] = [];
  const dir = scratchDir("crew-sessions-");
  const claude = join(dir, "claude");
  mkdirSync(claude);
  const fileOf = (session: string) => join(claude, `${session}.jsonl`);
  writeFileSync(
    fileOf(OLD),
    line(OLD, 1, "user", "Plan the shelf") + line(OLD, 2, "assistant", said("Planned.")),
  );
  writeFileSync(
    fileOf(NOW),
    line(NOW, 5, "user", "[fm-op] A crewmate reported.") +
      line(NOW, 6, "assistant", [
        ...said("Looking."),
        { type: "tool_use", id: "call-1", name: "Bash", input: { command: "ls" } },
      ]) +
      line(NOW, 7, "user", [{ type: "tool_result", tool_use_id: "call-1", content: "a\nb" }]),
  );
  const db = openCheckedDatabase(dir);
  db.pragma("foreign_keys = OFF");
  const opened = db.prepare(
    `INSERT INTO task_sessions (task_id, conversation, resume_token, file, opened_at, last_at, began)
     VALUES (?, ?, ?, ?, ?, ?, 'start')`,
  );
  opened.run("t-1", CREW, CREW, CREW, 1, 1);
  opened.run("t-1", LATER, LATER, LATER, 2, 2);
  opened.run("t-gone", "gone", "gone", "gone", 3, 3);
  const sessions = agentSessions({
    paths: { firstmateClaudeDir: claude, firstmateHomeDir: dir },
    recordDatabase: db,
    tasks: { get: (id: string) => (id === "t-1" ? { id } : undefined) },
    firstmate: { sessionFile: () => (open ? fileOf(NOW) : null), isBusy: () => true, unendedMessages: () => messages },
    settings: { getFirstmateClaudeSession: () => saved },
    crewLive: { read: (taskId: string, since: number | null) => ({ taskId, text: "Now", since }) },
  } as unknown as Parameters<typeof agentSessions>[0]);
  return { sessions, messages, fileOf, close: () => db.close() };
}

describe("the agents' sessions for Crew", () => {
  it("knows whose a Claude session is, an earlier one of a task's too", () => {
    const { sessions, close } = world();
    expect(sessions.ownerOf(CREW)).toEqual({ lane: "t-1" });
    expect(sessions.ownerOf(LATER)).toEqual({ lane: "t-1" });
    expect(sessions.ownerOf(NOW)).toEqual({ lane: FIRSTMATE_SESSION_ID });
    expect(sessions.ownerOf(OLD)).toEqual({ lane: FIRSTMATE_SESSION_ID, past: OLD });
    expect(sessions.ownerOf("gone")).toBeUndefined();
    expect(sessions.ownerOf("elsewhere")).toBeUndefined();
    close();
  });

  it("lists every session there is, the first mate's present one first", () => {
    const { sessions, close } = world();
    expect(sessions.all()).toEqual([
      { id: NOW, lane: FIRSTMATE_SESSION_ID },
      { id: OLD, lane: FIRSTMATE_SESSION_ID, past: true },
      { id: CREW, lane: "t-1" },
      { id: LATER, lane: "t-1" },
      { id: "gone", lane: "t-gone" },
    ]);
    close();
  });

  it("knows the conversation that goes on before its next turn opens it, and none once it ended", () => {
    const goesOn = world({ open: false, saved: NOW });
    expect(goesOn.sessions.mate.present()).toBe(NOW);
    expect(goesOn.sessions.mate.past().map(({ id }) => id)).toEqual([OLD]);
    goesOn.close();
    const ended = world({ open: false });
    expect(ended.sessions.mate.present()).toBeUndefined();
    expect(ended.sessions.mate.past().map(({ id }) => id)).toEqual([NOW, OLD]);
    ended.close();
  });

  it("reads the first mate's present session: the app's inputs as the app's, calls with their results", () => {
    const { sessions, close } = world();
    const read = sessions.mate.read(undefined, undefined) as { lines: unknown[] };
    expect(read.lines).toMatchObject([
      { kind: "sent", from: "app", text: "A crewmate reported." },
      { kind: "said", text: "Looking." },
      { kind: "tool", name: "Bash", target: "ls", result: { lines: 2 } },
    ]);
    const { result } = read.lines[2] as { result: { ref: string } };
    expect(sessions.mate.result(undefined, result.ref)).toEqual({ text: "a\nb", cut: 0 });
    expect(sessions.mate.live()).toMatchObject({ busy: true, text: "Now", since: expect.any(Number) });
    close();
  });

  it("answers a reader with what came since", () => {
    const { sessions, fileOf, close } = world();
    const { revision } = sessions.mate.read(undefined, undefined) as { revision: string };
    expect(sessions.mate.read(undefined, revision)).toEqual({ unchanged: true, revision });
    appendFileSync(fileOf(NOW), line(NOW, 8, "assistant", said("Done.")));
    expect(sessions.mate.read(undefined, revision)).toMatchObject({
      base: revision,
      from: 3,
      lines: [{ kind: "said", text: "Done." }],
    });
    close();
  });

  it("shows the captain's messages after the session's lines until it holds them", () => {
    const { sessions, messages, fileOf, close } = world();
    const texts = () =>
      (sessions.mate.read(undefined, undefined) as { lines: { text?: string; queued?: boolean; cancels?: string }[] }).lines
        .slice(3)
        .map(({ text, queued, cancels }) => [text, queued, cancels]);
    messages.push(message("a", "Go on.", 8), message("b", "Go on.", 9), message("c", "On a card", 9, { cancels: false }));
    expect(texts()).toEqual([["Go on.", true, "a"], ["Go on.", true, "b"], ["On a card", true, undefined]]);
    expect(sessions.mate.waiting().map(({ id, cancels }) => [id, cancels])).toEqual([["a", true], ["b", true], ["c", false]]);
    const { revision } = sessions.mate.read(undefined, undefined) as { revision: string };
    // Heard, and not in the session's file yet.
    messages.splice(0, 1, message("a", "Go on.", 8, { waits: false, cancels: false }));
    expect(sessions.mate.read(undefined, revision)).not.toMatchObject({ unchanged: true });
    expect(texts()[0]).toEqual(["Go on.", false, undefined]);
    appendFileSync(fileOf(NOW), line(NOW, 10, "user", "Go on."));
    expect(texts()).toEqual([["Go on.", false, undefined], ["Go on.", true, "b"], ["On a card", true, undefined]]);
    expect(sessions.mate.waiting().map(({ id }) => id)).toEqual(["b", "c"]);
    close();
  });

  it("shows the first message before there is a session, and none with a past one", () => {
    const { sessions, messages, close } = world({ open: false });
    messages.push(message("a", "Hello.", 20));
    expect(sessions.mate.read(undefined, undefined)).toMatchObject({ lines: [{ id: "ask:a", queued: true }] });
    expect(JSON.stringify(sessions.mate.read(OLD, undefined))).not.toContain("Hello.");
    close();
  });

  it("lists the conversations that ended by how the captain began them, and reads one", () => {
    const { sessions, close } = world();
    expect(sessions.mate.past()).toEqual([
      { id: OLD, startedAt: Date.parse(at(1)), endedAt: Date.parse(at(2)), about: "Plan the shelf" },
    ]);
    expect(sessions.mate.read(OLD, undefined)).toMatchObject({
      lines: [{ from: "captain", text: "Plan the shelf" }, { kind: "said", text: "Planned." }],
    });
    expect(sessions.mate.read("elsewhere", undefined)).toBeUndefined();
    close();
  });
});
