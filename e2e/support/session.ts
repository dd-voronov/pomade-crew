// A scripted session of a crewmate's or a Group Leader's, behind Crew's session methods. It answers in the types of the
// session API, so a change of a shape breaks the build here.

import type { ApiHandler, JsonValue } from "pomade-kit/sdk";

import type { InsideAnswer, InsidePart } from "../../src/engine/insideApi";
import { SESSION_METHODS, type SessionAnswer, type SessionCancel, type SessionEarlier, type SessionFound, type SessionKey, type SessionLine, type SessionResult, type SessionSend } from "../../src/engine/sessionApi";

export const KEY: SessionKey = { groupId: "g-pomade", lane: "t-1" };
export const VIEW = { kind: "view", key: "session:g-pomade:t-1", title: "Pm-Crew · Theme toggle", label: "Session", page: { tab: { key: "session:g-pomade:t-1", kind: "session", title: "Theme toggle", route: "session/g-pomade%2Ft-1", projectId: "crew" } } } as const;

type Known = Extract<SessionAnswer, { status: "ok" }>;
type Asked = { method: string; params: Record<string, JsonValue> };

const START = Date.now() - 60 * 60_000;
let made = 0;
type Sketch = SessionLine extends infer Each ? (Each extends SessionLine ? Omit<Each, "id" | "at"> : never) : never;
export const line = (sketch: Sketch): SessionLine => ({ id: `l-${(made += 1)}`, at: START + made * 1000, ...sketch }) as SessionLine;
export const said = (text: string): SessionLine => line({ kind: "said", text });
export const ran = (name: string, target: string, output: string | null, reading = "", more: { error?: boolean; pictures?: { ref: string }[] } = {}): SessionLine => {
  const lines = output === null || output === "" ? [] : output.split("\n");
  return line({ kind: "tool", name, target, reading, result: output === null ? null : { ref: `r-${made}:${output}`, lines: lines.length, preview: lines[0] ?? "", error: more.error ?? false, pictures: more.pictures ?? [] } });
};
const edited = (target: string, rows: string[]): SessionLine =>
  line({
    kind: "tool",
    name: "Edit",
    target,
    reading: "",
    result: { ref: "edit", lines: 1, preview: "The file has been updated.", error: false, pictures: [] },
    diff: { added: rows.filter((row) => row.startsWith("+")).length, removed: rows.filter((row) => row.startsWith("-")).length, rows: rows.map((row) => ({ kind: row.startsWith("+") ? "added" : row.startsWith("-") ? "removed" : "context", text: row.slice(1) })), more: 0 },
  });

/** Every kind of line but the ones that end a turn. */
export const atWork = (): SessionLine[] => [
  line({ kind: "brief", text: "Add a Theme toggle to the settings.\n\nLight, Dark and System, under Appearance.\nKeep the rows as they are." }),
  said("I'll read the settings page and how the app keeps its choices."),
  ran("Read", "src/settings/SettingsPage.tsx", "import { Row } from \"../ui/Row\";\nimport { useSetting } from \"./store\";\nexport function SettingsPage() {"),
  line({ kind: "plan", text: "Reading done, building the toggle", items: [{ label: "Read the settings page", state: "done" }, { label: "Add the toggle", state: "current" }, { label: "Add a sound setting", state: "skipped" }, { label: "Run the browser tests", state: "next" }] }),
  line({ kind: "sent", from: "mate", text: "The other crewmate is done with settings.css.\nTake main in before you go on." }),
  ran("Bash", "git merge main", "Merge made by the 'ort' strategy.\n src/settings/settings.css | 4 ++--"),
  ran("Bash", "pnpm test src/settings", "FAIL src/settings/SettingsPage.test.tsx\nexpected 16 to be 8", "Run the tests of the page", { error: true }),
  line({ kind: "sent", from: "owner", text: "The space under the title looks smaller than before. Did something change?" }),
  said("Yes, that came with the merge: 8 px under the title now, 16 before. Your notes say 16 everywhere, so I put it back for the whole page."),
  edited("src/settings/settings.css", [" .title {", "-  margin-bottom: 8px;", "+  margin-bottom: 16px;", " }"]),
  line({ kind: "card", title: "Which place should the toggle have?", named: "place" }),
  ran("Bash", "pnpm lint", ""),
  line({ kind: "change", title: "Theme toggle in Settings" }),
  ran("Bash", "pnpm test:e2e settings", null, "Run the browser tests"),
];

export type SessionStand = {
  lines: SessionLine[];
  /** The place of the first line. */
  oldest: number;
  answer: Partial<Known>;
  /** What the engine answers instead of taking the words. */
  refusal?: string;
  /** Its queued lines can be cancelled, as a Group Leader's can. */
  cancels?: boolean;
  /** The agent hears a queued line in the moment it is cancelled. */
  hears?: boolean;
  /** A stop ends one turn and the next one is at work at once. */
  goesOn?: boolean;
  asked: Asked[];
  found: SessionFound;
  missing: boolean;
  inside: InsideAnswer;
  /** What is inside can't be read. */
  away: boolean;
  api: Record<string, ApiHandler>;
  /** Of the lines, the last this many go in one answer. */
  part: number;
};

export function sessionStand(lines: SessionLine[], answer: Partial<Known> = {}): SessionStand {
  const stand: SessionStand = { lines, oldest: 0, answer, asked: [], found: { status: "missing" }, missing: false, inside: insideOf(), away: false, api: {}, part: Infinity };
  const say = (method: string, reply: (params: Record<string, JsonValue>) => unknown): void => {
    stand.api[method] = (params) => {
      stand.asked.push({ method, params: params as Record<string, JsonValue> });
      return Promise.resolve(JSON.parse(JSON.stringify(reply(params as Record<string, JsonValue>))) as JsonValue);
    };
  };
  const revision = (): string => JSON.stringify([stand.lines.length, stand.lines.at(-1)?.id, stand.lines.filter((each) => each.kind === "sent" && each.waits).length]);
  say(SESSION_METHODS.read, ({ held }): SessionAnswer => {
    if (stand.missing) return { status: "missing" };
    const cut = Math.max(0, stand.lines.length - stand.part);
    return {
      status: "ok",
      title: "Theme toggle",
      project: { id: "crew", name: "Pm-Crew" },
      standing: "working",
      since: Date.now() - 246_000,
      live: "",
      waitingCard: null,
      agent: { context: { total: 173_800, max: 322_000 }, model: "claude-opus-5-6", effort: "medium", costUsd: 14.1, started: { is: "mate" } },
      cards: [],
      change: null,
      lines: held === revision() ? null : { base: null, from: stand.oldest + cut, lines: stand.lines.slice(cut), oldest: stand.oldest, revision: revision() },
      ...stand.answer,
    };
  });
  say(SESSION_METHODS.earlier, ({ before }): SessionEarlier => {
    const end = (before as number) - stand.oldest;
    const cut = Math.max(0, end - stand.part);
    return { from: stand.oldest + cut, lines: stand.lines.slice(cut, end), oldest: stand.oldest };
  });
  say(SESSION_METHODS.result, ({ ref }): SessionResult => ({ text: (ref as string).replace(/^[^:]*:/, ""), cut: 0 }));
  say(SESSION_METHODS.picture, () => ({ type: "image/png", data: PICTURE }));
  say(SESSION_METHODS.file, () => null);
  say(SESSION_METHODS.send, ({ text }): SessionSend => {
    if (stand.refusal !== undefined) return { status: "refused", reason: stand.refusal };
    const sent = line({ kind: "sent", from: "owner", text: text as string, waits: "queued" });
    stand.lines = [...stand.lines, stand.cancels ? { ...sent, cancel: `ask-${sent.id}` } as SessionLine : sent];
    return { status: "done" };
  });
  say(SESSION_METHODS.cancel, ({ id }): SessionCancel => {
    const found = stand.lines.find((each) => each.kind === "sent" && each.cancel === id);
    if (stand.hears && found?.kind === "sent") {
      const { waits: _waits, cancel: _cancel, ...heard } = found;
      stand.lines = stand.lines.map((each) => (each === found ? heard : each));
      return { status: "heard" };
    }
    stand.lines = stand.lines.filter((each) => each !== found);
    return { status: "cancelled", text: found?.kind === "sent" ? found.text : "" };
  });
  say(SESSION_METHODS.interrupt, (): SessionSend => {
    stand.lines = [...stand.lines, line({ kind: "stopped", by: "owner" })];
    if (!stand.goesOn) stand.answer = { ...stand.answer, standing: "idle", since: null, live: "" };
    return { status: "done" };
  });
  say(SESSION_METHODS.inside, () => {
    if (stand.away) throw new Error("away");
    return stand.inside;
  });
  say(SESSION_METHODS.find, () => stand.found);
  return stand;
}

/** A PNG of two by one pixels. */
export const PICTURE = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR42mNk+M9QzwAEAAmGAYB3wQnUAAAAAElFTkSuQmCC";

const part = (sketch: Pick<InsidePart, "kind" | "title" | "from" | "text"> & Partial<InsidePart>): InsidePart => ({ before: "", after: "", ...sketch });
const file = (path: string, more: { changed?: true; from: string; text: string; kind?: "file" | "group" }): InsidePart =>
  part({ kind: "file", title: path, before: `\n\nContents of /Users/me/Work/${path}:\n\n`, file: { path, projectId: "__workspace__", shown: path, gone: false }, ...more });

const ME = `# me.md

**What this is:** who Nora is, and how to work with them.

## How to work with Nora

- **Lead with the answer.** Then the reasons, *shortly*.
- Ask before what can't be undone:
  - a deletion
  - a message to somebody else
- Keep \`docs/\` in step with the code.

| Folder | What is in it |
|---|---|
| \`Projects/\` | the work |
| \`Knowledge/\` | what was learned |

> Small steps, each one whole.
`;

type Inside = Extract<InsideAnswer, { status: "ok" }>;
/** What is inside a crewmate's session, each kind of source once. */
export function insideOf(): Inside & { context: NonNullable<Inside["context"]>; opening: NonNullable<Inside["opening"]> } {
  const at = Date.now() - 50 * 60_000;
  return {
    status: "ok",
    context: {
      model: "claude-opus-4-8", total: 20_800, max: 1_000_000, foldsAt: 967_000, buffer: 33_000, free: 946_200, deferred: 8074, live: true, at: Date.now(),
      shares: [{ kind: "instructions", name: "Instructions", tokens: 11_106 }, { kind: "tools", name: "Tools", tokens: 3381 }, { kind: "files", name: "Files it read", tokens: 1890 }, { kind: "messages", name: "Messages", tokens: 4423 }],
    },
    full: { tokens: 20_640, at },
    opening: {
      at,
      keptOut: [],
      parts: [
        part({ kind: "role", title: "What a crewmate does", from: "Crew’s own text, the same in every group", text: "You are a crewmate.\n\nWork on the task you are given, and report when it is done." }),
        file("Agents/Crew-agent/CLAUDE.md", { from: "for every agent of the crew", text: "# The crew\n\nWork as a careful colleague would." }),
        file("CLAUDE.md", { from: "the workspace’s, for every agent in it", text: "# Workspace\n\nRead @Knowledge/_rules/me.md first." }),
        file("Knowledge/_rules/me.md", { from: "imported by CLAUDE.md", text: ME.trimEnd(), changed: true }),
        file("Projects/QuizLab/CLAUDE.md", { from: "the project’s own", text: "Use tabs. Run \`pnpm test\` before a report." }),
      ],
    },
    told: [
      { section: "brief", at, replaces: 0, keptOut: [], without: [], parts: [part({ kind: "brief", title: "The task’s brief", from: "the task, as its crewmate was given it", text: "Add a Theme toggle to the settings.\n\nLight, Dark and System, under Appearance.\nKeep the rows as they are." }), file("Groups/Quiz/GROUP.md", { kind: "group", from: "the group’s document", text: "# Quiz\n\nQuizLab makes quizzes for schools." })] },
      { section: "directions", at: at + 60_000, replaces: 1, keptOut: [], without: [], parts: [part({ kind: "directions", title: "Your directions", from: "the standing directions that reach this agent", text: `Standing directions.\n${JSON.stringify({ id: "d:d-4k2m9x", scope: "private", project: "everywhere", text: "Keep cards short." })}` })] },
    ],
    own: { preset: { tokens: 11_106 }, notes: [{ name: "environment", tokens: 71 }, { name: "total_tokens_reminder", tokens: 23 }] },
    tools: {
      crew: [{ name: "emit_card", words: "puts up a card or changes it", text: "Puts up a card for the captain.\n\nGive it a title and a body.", tokens: 412 }],
      commands: [{ name: "report", words: "hands over its work", text: "Hands over the work.", tokens: null }, { name: "note_progress", words: "says where it is, against its plan", text: "Says where the work is.", tokens: null }],
      claude: [{ name: "Bash", words: "runs a command in the shell", text: null, tokens: null }, { name: "Read", words: "reads a file", text: null, tokens: null }],
      skills: ["dataviz", "claude-api"],
    },
    files: [
      { path: "Apps/Crew/data/settings/SettingsPage.tsx", projectId: "__workspace__", shown: "QuizLab/src/settings/SettingsPage.tsx", gone: false, times: 3, at, tokens: 12_345, out: 1 },
      { path: "Projects/QuizLab/docs/old-plan.md", projectId: "quizlab", shown: "Projects/QuizLab/docs/old-plan.md", gone: true, times: 1, at, tokens: 1938, out: 0 },
      { path: "Projects/QuizLab/docs/plan.pdf", projectId: "quizlab", shown: "Projects/QuizLab/docs/plan.pdf", gone: false, times: 1, at, tokens: null, out: 0 },
      { path: "Apps/Crew/data/settings/theme.ts", projectId: "__workspace__", shown: "QuizLab/src/settings/theme.ts", gone: false, times: 2, at, tokens: 0, out: 2 },
    ],
  };
}
