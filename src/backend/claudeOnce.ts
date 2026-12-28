// One run of Claude Code that answers once and ends, on the login of a given Claude Code folder: the summary of a
// conversation, the First Mate's sorting of a message. What a run is asked, and what its answer means, is its caller's.

import { spawn } from "node:child_process";
import { accessSync, constants, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

import { whenThere } from "./taskFiles.ts";

/** Claude Code's own tries of one request: ten of them would go on for minutes while the account does not serve. */
const RETRIES = "3";

/** Claude Code's words when the account does not have a model. */
export const NO_MODEL = /selected model/i;
/** Claude Code's words when the account does not serve. */
export const NOT_SERVED = /log ?in|sign ?in|authenticat|api key|oauth|credit|limit|overloaded|unavailable|connect|network|timed? ?out|\b(?:401|402|403|429|5\d\d)\b/i;
export const NOT_FOUND = "Claude Code was not found on this Mac";

/** Claude Code as it is started for one of its folders. */
export type Claude = { program: string; env: NodeJS.ProcessEnv };

export type ClaudeRun = {
  args: readonly string[];
  cwd: string;
  /** What it reads as its input; without it there is none. */
  input?: string;
  runMs: number;
  /** Ends it early, with everything it started. */
  signal: AbortSignal;
};

/** `late`: it was ended at `runMs`. `result`: the last line of its answer that is Claude Code's own. */
export type ClaudeEnd = { code: number | null; late: boolean; result: Record<string, unknown> | undefined; /** Its first words, for a person; empty when it said nothing. */ said: string };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Where the installers put Claude Code: a Pomade opened from the Finder has macOS's bare `PATH`. */
const programFolders = (home: string): string[] => [
  ...[".local/bin", ".claude/local"].map((folder) => join(home, folder)),
  "/opt/homebrew/bin",
  "/usr/local/bin",
  ...[".volta/bin", ".npm-global/bin"].map((folder) => join(home, folder)),
  ...(whenThere(() => readdirSync(join(home, ".nvm/versions/node"))) ?? []).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((version) => join(home, ".nvm/versions/node", version, "bin")),
];

const real = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

/** `configDir`: the agent's Claude Code folder. The terminal's own is used with no variable, or its login is not found. */
function environment(env: NodeJS.ProcessEnv, home: string, configDir: string): NodeJS.ProcessEnv {
  // Nothing of the program Crew runs in, of Pomade's terminals or of a key the agent does not use itself.
  const kept = Object.fromEntries(Object.entries(env).filter(([name]) => !/^(?:POMADE|CLAUDE|ANTHROPIC|ELECTRON)_?/.test(name)));
  return {
    ...kept,
    CLAUDE_CODE_MAX_RETRIES: RETRIES,
    PATH: [...programFolders(home), env.PATH].filter((folder) => folder !== undefined && folder !== "").join(delimiter),
    ...(real(configDir) === real(join(home, ".claude")) ? {} : { CLAUDE_CONFIG_DIR: configDir }),
  };
}

/** Undefined when it is not on this Mac. */
export function claudeOf(configDir: string, { env = process.env, home = homedir() }: { env?: NodeJS.ProcessEnv; home?: string } = {}): Claude | undefined {
  const runEnv = environment(env, home, configDir);
  const program = (runEnv.PATH ?? "").split(delimiter).map((folder) => join(folder, "claude")).find((path) => {
    try {
      accessSync(path, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  return program === undefined ? undefined : { program, env: runEnv };
}

function resultIn(stdout: string): Record<string, unknown> | undefined {
  for (const line of stdout.trim().split("\n").reverse()) {
    try {
      const read: unknown = JSON.parse(line);
      if (isObject(read)) return read;
    } catch {
      // Not its result.
    }
  }
  return undefined;
}

export function runClaude({ program, env }: Claude, { args, cwd, input, runMs, signal }: ClaudeRun): Promise<ClaudeEnd> {
  return new Promise((done) => {
    // A group of its own: its end takes what it started along.
    const child = spawn(program, args, { cwd, env, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"], detached: true });
    const out: Record<"stdout" | "stderr", Buffer[]> = { stdout: [], stderr: [] };
    let late = false;
    const end = (): void => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        // It has just ended.
      }
    };
    const limit = setTimeout(() => {
      late = true;
      end();
    }, runMs);
    signal.addEventListener("abort", end, { once: true });
    if (signal.aborted) end();
    const over = (code: number | null, more = ""): void => {
      clearTimeout(limit);
      signal.removeEventListener("abort", end);
      const [stdout, stderr] = [Buffer.concat(out.stdout).toString(), `${Buffer.concat(out.stderr).toString()}${more}`];
      const result = resultIn(stdout);
      const said = (typeof result?.result === "string" && result.result !== "" ? result.result : stderr.trim() || stdout.trim()).split("\n")[0]?.slice(0, 200) ?? "";
      done({ code, late, result, said });
    };
    for (const name of ["stdout", "stderr"] as const) child[name]?.on("data", (chunk: Buffer) => out[name].push(chunk));
    // One that ends before it has read everything says why itself.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
    child.on("error", (error) => over(null, error.message));
    child.on("close", (code) => over(code));
  });
}
