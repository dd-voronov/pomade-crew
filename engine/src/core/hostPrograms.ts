import type { ChildProcess } from "node:child_process";
import { OwnCoreValue } from "./ownCore";

/**
 * A host that ends what outlives the core hears of each Claude client, by its
 * process id, from its start to its exit. The shell jobs have a record of
 * their own (`JobManager`).
 */
export type HostPrograms = {
  /** `session`: the Claude session it works in; absent for a client that keeps none. */
  began(pid: number, session?: string): void;
  ended(pid: number): void;
};

export const hostPrograms = new OwnCoreValue<HostPrograms>();

/** How a client is given its session: a new one's id, or that of one it goes on with; as two arguments or as one. */
const SESSION_FLAG = /^--(?:session-id|resume)(?:=(.+))?$/;

function sessionIn(args: readonly string[]): string | undefined {
  for (const [at, arg] of args.entries()) {
    const flag = SESSION_FLAG.exec(arg);
    if (flag) return flag[1] ?? args[at + 1];
  }
  return undefined;
}

export function tellHostOf(child: ChildProcess, args: readonly string[]): void {
  const { pid } = child;
  const programs = hostPrograms.get();
  if (pid === undefined || !programs) return;
  programs.began(pid, sessionIn(args));
  child.once("exit", () => programs.ended(pid));
}
