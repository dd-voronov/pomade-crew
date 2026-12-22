// Runs `gh` and `git` for the GitHub layer: no shell, nothing that prompts, a time limit, and a failure to
// reach or sign in to the host told from every other.

import { spawn } from "node:child_process";
import { delimiter } from "node:path";

import { type Refusal, refuse } from "./refusals.ts";

export type Ran = {
  command: "gh" | "git" | "ssh";
  /** Null when it could not be run, or was ended at the time limit. */
  code: number | null;
  stdout: string;
  stderr: string;
  missing: boolean;
  timedOut: boolean;
};

/** A Pomade opened from the Finder has macOS's bare `PATH`, without the folders Homebrew installs `gh` into. */
export const PROGRAM_FOLDERS = ["/opt/homebrew/bin", "/usr/local/bin"];

const GH_MS = 60_000;
const GIT_MS = 30_000;
/** Longer: the history may be large, and the project's own pre-push hook runs in it. */
const TRANSFER_MS = 300_000;

export type Runner = {
  /** In the repository's folder; which repository of the host it is about, the arguments say. */
  gh(repo: string, args: string[], input?: string): Promise<Ran>;
  git(repo: string, args: string[], input?: string): Promise<Ran>;
  /** A git command that talks to the host. An `https` address is signed in to as `gh` is, whatever git's own setup. */
  transfer(repo: string, address: string, args: string[]): Promise<Ran>;
  /** The host ssh reaches for a name, by the person's ssh settings; nothing is connected. */
  sshHost(repo: string, name: string): Promise<string>;
};

export type RunnerOptions = { env?: NodeJS.ProcessEnv; programFolders?: string[]; ghMs?: number };

export function runnerOf({ env = process.env, programFolders = PROGRAM_FOLDERS, ghMs = GH_MS }: RunnerOptions = {}): Runner {
  const { GH_REPO: _repo, GH_HOST: _host, GH_DEBUG: _ghDebug, DEBUG: _debug, GH_FORCE_TTY: _tty, CLICOLOR_FORCE: _color, ...own } = env;
  const base: NodeJS.ProcessEnv = {
    ...own,
    PATH: [env.PATH, ...programFolders].filter((folder) => folder !== undefined && folder !== "").join(delimiter),
    // Git's messages are read below, and the project's own hooks may read text.
    LC_ALL: "en_US.UTF-8",
    GIT_TERMINAL_PROMPT: "0",
    GH_PROMPT_DISABLED: "1",
    GH_NO_UPDATE_NOTIFIER: "1",
    GH_NO_EXTENSION_UPDATE_NOTIFIER: "1",
    GH_SPINNER_DISABLED: "1",
    NO_COLOR: "1",
  };
  const run = (command: Ran["command"], repo: string, args: string[], ms: number, { input = "", extra = {} }: { input?: string; extra?: NodeJS.ProcessEnv } = {}): Promise<Ran> =>
    new Promise((done) => {
      // A group of its own: the time limit ends what the command started too, and none of it has a terminal to ask at.
      const child = spawn(command, args, { cwd: repo, env: { ...base, ...extra }, stdio: ["pipe", "pipe", "pipe"], detached: true });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let timedOut = false;
      const limit = setTimeout(() => {
        timedOut = true;
        try {
          if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
        } catch {
          // It has just ended.
        }
      }, ms);
      const end = (code: number | null, missing: boolean): void => {
        clearTimeout(limit);
        done({ command, code, stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString(), missing, timedOut });
      };
      child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
      child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
      child.on("error", () => end(null, true));
      child.on("close", (code) => end(code, false));
      // A command that ends without reading its input closes the pipe.
      child.stdin.on("error", () => undefined);
      child.stdin.end(input);
    });
  return {
    gh: (repo, args, input) => run("gh", repo, args, ghMs, input === undefined ? {} : { input }),
    git: (repo, args, input) => run("git", repo, args, GIT_MS, input === undefined ? {} : { input }),
    async sshHost(repo, name) {
      const { stdout } = await run("ssh", repo, ["-G", name], GIT_MS);
      return /^hostname (.+)$/m.exec(stdout)?.[1]?.toLowerCase() ?? name;
    },
    async transfer(repo, address, args) {
      if (address.startsWith("https://")) {
        const scope = `credential.${new URL(address).origin}.helper`;
        // The empty one drops the helpers git is set up with; this is how `gh` itself runs git.
        return run("git", repo, ["-c", `${scope}=`, "-c", `${scope}=!gh auth git-credential`, ...args], TRANSFER_MS);
      }
      const { stdout } = await run("git", repo, ["config", "--get", "core.sshCommand"], GIT_MS);
      const ssh = env.GIT_SSH_COMMAND ?? (stdout.trim() || "ssh");
      return run("git", repo, args, TRANSFER_MS, { extra: { GIT_SSH_COMMAND: `${ssh} -o BatchMode=yes` } });
    },
  };
}

const SIGNED_OUT = /gh auth login|HTTP 401|Bad credentials/i;
const RATE_LIMIT = /rate limit|HTTP 429/i;
const NETWORK =
  /error connecting to|dial tcp|proxyconnect|no such host|i\/o timeout|TLS handshake|connection re(?:fused|set)|unexpected EOF|context deadline exceeded|HTTP 50[0234]|Could not resolve host|Failed to connect|Operation timed out|Connection (?:timed out|refused|closed|reset)|Network is (?:down|unreachable)|returned error: 50[0234]/i;

/** What stopped a command before the host judged the request; nothing when the host answered it. */
export function outageOf(ran: Ran, host: string): Refusal | undefined {
  if (ran.missing) return ran.command === "gh" ? refuse.ghMissing() : refuse.gitFailed("start", "it is not on this computer");
  if (ran.timedOut) return refuse.network(host);
  if (ran.code === 0) return undefined;
  if (ran.code === 4 || SIGNED_OUT.test(ran.stderr)) return refuse.signedOut(host);
  if (RATE_LIMIT.test(ran.stderr)) return refuse.rateLimit();
  return NETWORK.test(ran.stderr) ? refuse.network(host) : undefined;
}

/** The host's own words in `gh`'s error output, without the marks around them. */
export function saidIn({ stderr }: Pick<Ran, "stderr">): string {
  const line = stderr.split("\n").find((each) => each.trim() !== "") ?? "";
  return line
    .trim()
    .replace(/^(?:gh|fatal|error|GraphQL|pull request (?:create|update) failed): /, "")
    .replace(/^GraphQL: /, "")
    .replace(/ \((?:HTTP \d+|[a-z]\w*(?:\.\w+)*)\)$/, "");
}
