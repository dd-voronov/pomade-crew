import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { hostEnv } from "../hostEnv";

/**
 * The one door out of a specialist's place: a command the captain allowed,
 * run once, outside the lock and with their own sign-ins. The gate spends
 * the yes and tells `allow`; a call it did not tell of runs nothing, so no
 * other way to the tool opens the door.
 */

const TIME_MAX_MS = 4 * 60_000;
const OUTPUT_MAX = 30_000;
const DIGEST_MAX = 50_000_000;

/** The files a command names, each by what is in it now, so the captain's yes holds for these and no others. */
export function filesNamed(cwd: string, command: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const word of command.split(/[\s"'`;|&<>()=,]+/)) {
    const path = resolve(cwd, word.replace(/^@/, "").replace(/\\/g, ""));
    if (!word || files[path]) continue;
    try {
      const there = statSync(path);
      if (!there.isFile()) continue;
      files[path] =
        there.size > DIGEST_MAX
          ? `${there.size} bytes, last changed ${there.mtimeMs}`
          : `sha256 ${createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16)}`;
    } catch {
      // A word that names no file.
    }
  }
  return files;
}

export class OutsideDoor {
  private readonly allowed = new Map<string, number>();

  constructor(private readonly cwd: string) {}

  /** The call as the captain sees it and as their yes names it; why it is asked for may be worded anew. */
  asked(input: unknown): unknown {
    const command = commandOf(input);
    return { command, folder: this.cwd, files: filesNamed(this.cwd, command) };
  }

  allow(input: unknown): void {
    const command = commandOf(input);
    this.allowed.set(command, (this.allowed.get(command) ?? 0) + 1);
  }

  async run(command: string, signal?: AbortSignal): Promise<string> {
    const left = this.allowed.get(command) ?? 0;
    // i18n-exempt: served to a specialist's model
    if (left === 0) return "Nothing ran: the captain has not allowed this command.";
    this.allowed.set(command, left - 1);
    const { code, text, stopped } = await execute(command, this.cwd, signal);
    const end = stopped ? `It was stopped: ${stopped}.` : `It ended with exit code ${code ?? "none"}.`;
    return `${end} The captain's yes is used up.${text ? `\n\n${text}` : ""}`;
  }
}

const commandOf = (input: unknown): string => {
  const { command } = (input ?? {}) as { command?: unknown };
  return typeof command === "string" ? command : "";
};

/** The captain's own environment, without the app's keys and names. */
function outsideEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(hostEnv()).filter(([name]) => !/^(?:INFINITARY|CLAUDE|ANTHROPIC|ELECTRON)_/.test(name)),
  );
}

function execute(
  command: string,
  cwd: string,
  signal: AbortSignal | undefined,
): Promise<{ code: number | null; text: string; stopped?: string }> {
  return new Promise((done) => {
    const child = spawn("/bin/sh", ["-c", command], {
      cwd,
      env: outsideEnv(),
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let text = "";
    let stopped: string | undefined;
    const hear = (piece: Buffer): void => {
      if (text.length <= OUTPUT_MAX) text += piece.toString("utf8");
    };
    child.stdout.on("data", hear);
    child.stderr.on("data", hear);
    const stop = (why: string) => (): void => {
      stopped ??= why;
      endGroup(child);
    };
    const timer = setTimeout(stop("it took longer than four minutes"), TIME_MAX_MS);
    const cut = stop("the turn was stopped");
    signal?.addEventListener("abort", cut, { once: true });
    if (signal?.aborted) cut();
    const end = (code: number | null): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cut);
      const shown = text.length > OUTPUT_MAX ? `${text.slice(0, OUTPUT_MAX)}\n[cut here]` : text;
      done({ code, text: shown.trimEnd(), ...(stopped ? { stopped } : {}) });
    };
    child.once("error", (error) => {
      text += error.message;
      end(null);
    });
    child.once("exit", (code) => setImmediate(() => end(code)));
  });
}

function endGroup({ pid }: ChildProcess): void {
  if (pid === undefined) return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // It ended by itself.
  }
}
