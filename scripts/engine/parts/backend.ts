// The built backend as a process, which a check starts, asks and ends, with all it started.

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

export type Process = { pid: number; parent: number; command: string };
export const processes = (): Process[] =>
  execFileSync("/bin/ps", ["-axww", "-o", "pid=,ppid=,command="], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).split("\n").flatMap((line): Process[] => {
    const [, pid, parent, command] = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line) ?? [];
    return command === undefined ? [] : [{ pid: Number(pid), parent: Number(parent), command }];
  });

/** `pid` and all below it. */
export function treeOf(pid: number, all = processes()): number[] {
  const found = [pid];
  for (const each of found) found.push(...all.filter(({ parent }) => parent === each).map((below) => below.pid));
  return found;
}

export class Backend {
  private readonly child: ChildProcess;
  private asks = 0;
  log = "";

  /** `args` go to Electron as Node: what is preloaded, and the backend's file. */
  constructor(args: string[], env: NodeJS.ProcessEnv) {
    this.child = spawn(process.execPath, args, { env: { ...process.env, ...env, ELECTRON_RUN_AS_NODE: "1" }, stdio: ["ignore", "pipe", "pipe", "ipc"] });
    // Each engine hears the script on this one channel, and each question has a listener of its own.
    this.child.setMaxListeners(0);
    for (const stream of [this.child.stdout, this.child.stderr]) stream?.on("data", (text: Buffer) => (this.log += text.toString()));
  }

  get ended(): boolean {
    return this.child.exitCode !== null || this.child.signalCode !== null;
  }

  /** Asks by the door in the engine's place (`holds/door.mjs`). */
  ask<T>(message: object): Promise<T> {
    const id = ++this.asks;
    const { child } = this;
    return new Promise((resolve, reject) => {
      const done = (): void => void (child.off("message", hear as never), child.off("exit", gone));
      const gone = (): void => (done(), reject(new Error("the backend ended")));
      const hear = (message: { id: number; answer?: T; error?: string }): void => {
        if (message.id !== id) return;
        done();
        if (message.error === undefined) resolve(message.answer as T);
        else reject(new Error(message.error));
      };
      child.on("message", hear as never);
      child.once("exit", gone);
      child.send({ id, ...message });
    });
  }

  /** Ends it by `signal`; gives how long it took, and whether it left by itself. */
  async end(signal: NodeJS.Signals): Promise<{ took: number; byItself: boolean }> {
    const { child } = this;
    if (this.ended) return { took: 0, byItself: child.exitCode === 0 };
    const at = Date.now();
    const gone = new Promise((resolve) => child.once("exit", resolve));
    child.kill(signal);
    await gone;
    return { took: Date.now() - at, byItself: child.exitCode === 0 };
  }

  /** Ends it and all it started at once, as when the Mac goes off. */
  async crash(): Promise<number> {
    const all = this.child.pid === undefined || this.ended ? [] : treeOf(this.child.pid);
    // One that is stopped starts nothing more, so none is missed.
    for (const signal of ["SIGSTOP", "SIGKILL"] as const)
      for (const pid of all)
        try {
          process.kill(pid, signal);
        } catch {
          // Gone already.
        }
    while (!this.ended) await wait(20);
    return all.length;
  }
}
