// Crew's backend as a process of its own against pomade-kit's fake Pomade on a socket: started again whenever it ends, as
// Pomade does, and killed for real after any step of a switch. In Pomade there are a tab of the Owner's own and one of
// another app's; `claude` is a stand-in that writes each summary.

import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createFakeHost } from "pomade-kit/fake-host";
import { serveFakeHost } from "pomade-kit/fake-host/node";
import { expect, onTestFinished } from "vitest";

import manifest from "../../../app/manifest.json" with { type: "json" };
import type { Sessions } from "../../engine/api.ts";
import { SWITCH_METHODS, type SwitchAnswer, type SwitchLook } from "../../engine/switchApi.ts";
import type { MateAnswer, PastConversations } from "../../mates/api.ts";

const CHILD = fileURLToPath(new URL("./runChild.fixture.ts", import.meta.url));
export const GROUP = "g-quiz";
const OWN_ID = "99999999-9999-4999-8999-999999999999";
export const MATE_SESSION = "11111111-1111-4111-8111-111111111111";
export const ELSEWHERE = `${JSON.stringify({ session: { agentId: "claude", tabId: "elsewhere", sessionId: "22222222-2222-4222-8222-222222222222", begun: true }, waiting: [], told: [], answered: {} })}\n`;
const WAIT = { timeout: 15_000, interval: 30 };

/** `sessions`: the way the settings file names; "used", nothing but what Crew 0.1.0 leaves at a start; "new", no folder of Crew's. */
export async function runWorld(sessions: Sessions | "used" | "new") {
  // macOS caps a socket's path at 103 bytes.
  const root = realpathSync(mkdtempSync("/tmp/crew-sw-"));
  const [workspace, bin, transcripts] = [join(root, "ws"), join(root, "home/.local/bin"), join(root, "home/.claude/projects/-ws")];
  for (const folder of [join(workspace, "quizlab"), ...(sessions === "new" ? [] : [join(workspace, "Apps/pomade-crew")]), ...(sessions === "used" ? ["cards", "tasks"].map((name) => join(workspace, "Apps/pomade-crew", name)) : []), bin, transcripts]) mkdirSync(folder, { recursive: true });
  const settings = join(workspace, "Apps/pomade-crew/settings.json");
  if (sessions === "own" || sessions === "terminals") writeFileSync(settings, `{ "crewmates": 2,\n  "sessions": "${sessions}" }\n`);
  // The first mate of a group in another workspace, which this Mac's state has as well.
  const elsewhere = join(root, "ud/app-state/pomade-crew/first-mates/g-elsewhere.json");
  mkdirSync(dirname(elsewhere), { recursive: true });
  writeFileSync(elsewhere, ELSEWHERE);
  const claude = join(bin, "claude");
  const summing = (does: string): void => writeFileSync(claude, `#!/bin/sh\n${does}\n`, { mode: 0o755 });
  // The hook that takes the summary is the last command of the settings it is given.
  summing(`for a in "$@"; do case "$a" in *PostCompact*) out=$(echo "$a" | sed "s/.*PostCompact.*cat > '\\([^']*\\)'.*/\\1/");; esac; done
echo '{"compact_summary":"<summary>The secret summary.</summary>"}' > "$out"
echo '{"type":"result","result":"","total_cost_usd":0.5}'`);
  const fake = createFakeHost({
    manifest,
    workspaceRoot: workspace,
    groups: [{ id: GROUP, name: "Study" }],
    projects: [{ id: "quizlab", name: "QuizLab", root: "quizlab", group: GROUP }],
    files: { "quizlab/notes.md": "", [`Apps/pomade-crew/groups/${GROUP}/GROUP.md`]: "" },
    agentTabs: [
      { tabId: "owners", projectId: "quizlab", agentId: "claude", sessionId: OWN_ID, title: "Mine", cwd: join(workspace, "quizlab"), state: "working" },
      { tabId: "another-app", projectId: "quizlab", agentId: "claude", sessionId: "other", title: "Theirs", cwd: join(workspace, "quizlab") },
    ],
    sessions: [{ agentId: "claude", sessionId: MATE_SESSION }],
    apps: { "pomade-agents": { "sessions.get": (params) => ({ session: { summary: { provider: "claude-code", transcript: join(transcripts, `${(params as { id: string }).id}.jsonl`) } } }), "sessions.lastMessage": () => ({ message: null }) } },
  });
  const pomade = await serveFakeHost(fake, { userData: join(root, "ud") });
  fake.ready();

  let child: ChildProcess | undefined;
  let over = false;
  let said = "";
  const ends: (string | number | null)[] = [];
  const start = (): void => {
    if (over) return;
    const { PATH = "" } = process.env;
    child = spawn(process.execPath, ["--no-warnings", CHILD], { env: { ...pomade.env(), PATH, HOME: join(root, "home"), CREW_CUT: root }, stdio: ["ignore", "pipe", "pipe"] });
    for (const out of [child.stdout, child.stderr]) out?.on("data", (chunk: Buffer) => (said += chunk.toString()));
    // Any end but a stop of Pomade's own has it start again.
    child.on("close", (code, signal) => {
      ends.push(signal ?? code);
      // One that can't start at all is not started for ever.
      if (ends.length < 6) start();
    });
  };
  start();
  onTestFinished(async () => {
    over = true;
    child?.kill("SIGKILL");
    await pomade.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });

  const call = async <T>(method: string, params: object = {}): Promise<T> => (await fake.callApi(method, params as never, { from: manifest.id })) as T;
  const settled = async <T>(ask: () => Promise<T>, is: (answer: T) => boolean): Promise<T> => {
    let last: T | undefined;
    // While no backend serves, a call is refused.
    await expect.poll(async () => ends.length > 5 || is((last = await ask().catch(() => undefined) as T)), { ...WAIT, message: `${said}\n` }).toBe(true).catch((error: unknown) => {
      throw new Error(`${String(error)}\n${said}`);
    });
    if (ends.length > 5) throw new Error(said);
    return last as T;
  };
  const steps = (): string[] => (existsSync(join(root, "steps")) ? readFileSync(join(root, "steps"), "utf8").trim().split("\n").map((path) => path.slice(root.length)) : []);
  const mateTab = (): string | undefined => fake.agentTabs.find(({ groupId }) => groupId === GROUP)?.tabId;
  const world = {
    root, workspace, fake, call, settled, steps, summing, ends, mateTab,
    said: () => said,
    setting: () => readFileSync(settings, "utf8"),
    elsewhere: () => readFileSync(elsewhere, "utf8"),
    sessions: (): Sessions => (JSON.parse(readFileSync(settings, "utf8")) as { sessions: Sessions }).sessions,
    look: () => call<SwitchLook>(SWITCH_METHODS.look),
    go: (to: Sessions) => call<SwitchAnswer>(SWITCH_METHODS.go, { to }),
    mate: () => call<MateAnswer>("mates.read", { groupId: GROUP }),
    past: async () => (await call<PastConversations>("mates.past", { groupId: GROUP })).conversations,
    /** The way that answers now. */
    on: (way: Sessions) => settled(world.look, (look) => (look as SwitchLook | undefined)?.sessions === way && (look.problem === undefined)),
    /** The Owner's words to the first mate, and the conversation they are in. */
    async tell(text: string, session = MATE_SESSION): Promise<void> {
      await call("mates.send", { groupId: GROUP, text });
      if (world.sessions() === "own") return void (await settled(world.look, (look) => look.mates.length === 1));
      if (fake.agentTabs.some(({ groupId }) => groupId === GROUP) === false) await expect.poll(mateTab, WAIT).toBeDefined();
      const tabId = mateTab() ?? "";
      writeFileSync(join(transcripts, `${session}.jsonl`), `${JSON.stringify({ type: "user", cwd: workspace, timestamp: new Date().toISOString(), message: { role: "user", content: text } })}\n`);
      fake.updateAgentTab(tabId, { sessionId: session, state: "working" }, "first");
      await settled(world.mate, (mate) => mate.doing === "working");
    },
    /** From now on each step of a switch counts, and Crew is killed after this one of them. */
    cutAfter: (after: number): void => writeFileSync(join(root, "cut.json"), JSON.stringify({ after })),
    /** Everything written down of the group's conversations. */
    written: (): string => {
      const folder = join(workspace, `Apps/pomade-crew/groups/${GROUP}/conversations`);
      return existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".md")).map((name) => readFileSync(join(folder, name), "utf8")).join("\n") : "";
    },
    kill: () => void child?.kill("SIGKILL"),
    /** The conversations that wait to be summed up, and the time of the next try of each come early. */
    shelf: (): { nextAt?: number; tries?: number }[] => JSON.parse(readFileSync(join(root, "ud/app-state/pomade-crew/ended-conversations.json"), "utf8")) as { nextAt?: number; tries?: number }[],
    async hurry(): Promise<void> {
      const file = join(root, "ud/app-state/pomade-crew/ended-conversations.json");
      const kept = world.shelf().map((each) => ({ ...each, nextAt: 0 }));
      const ended = ends.length;
      child?.kill("SIGKILL");
      await expect.poll(() => ends.length, WAIT).toBe(ended + 1);
      writeFileSync(file, JSON.stringify(kept));
    },
  };
  await world.on(sessions === "new" ? "own" : sessions === "used" ? "terminals" : sessions);
  return world;
}
