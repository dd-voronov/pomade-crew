// A scripted session of a crewmate's or a first mate's, behind Crew's session methods. It answers in the types of the
// session API, so a change of a shape breaks the build here.

import type { ApiHandler, JsonValue } from "pomade-kit/sdk";

import { SESSION_METHODS, type SessionAnswer, type SessionEarlier, type SessionFound, type SessionKey, type SessionLine, type SessionResult, type SessionSend } from "../../src/engine/sessionApi";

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
  /** A stop ends one turn and the next one is at work at once. */
  goesOn?: boolean;
  asked: Asked[];
  found: SessionFound;
  missing: boolean;
  api: Record<string, ApiHandler>;
  /** Of the lines, the last this many go in one answer. */
  part: number;
};

export function sessionStand(lines: SessionLine[], answer: Partial<Known> = {}): SessionStand {
  const stand: SessionStand = { lines, oldest: 0, answer, asked: [], found: { status: "missing" }, missing: false, api: {}, part: Infinity };
  const say = (method: string, reply: (params: Record<string, JsonValue>) => unknown): void => {
    stand.api[method] = (params) => {
      stand.asked.push({ method, params: params as Record<string, JsonValue> });
      return Promise.resolve(JSON.parse(JSON.stringify(reply(params as Record<string, JsonValue>))) as JsonValue);
    };
  };
  const revision = (): string => JSON.stringify([stand.lines.length, stand.lines.at(-1)?.id]);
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
    stand.lines = [...stand.lines, line({ kind: "sent", from: "owner", text: text as string, waits: "queued" })];
    return { status: "done" };
  });
  say(SESSION_METHODS.interrupt, (): SessionSend => {
    stand.lines = [...stand.lines, line({ kind: "stopped", by: "owner" })];
    if (!stand.goesOn) stand.answer = { ...stand.answer, standing: "idle", since: null, live: "" };
    return { status: "done" };
  });
  say(SESSION_METHODS.find, () => stand.found);
  return stand;
}

/** A PNG of two by one pixels. */
export const PICTURE = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR42mNk+M9QzwAEAAmGAYB3wQnUAAAAAElFTkSuQmCC";
