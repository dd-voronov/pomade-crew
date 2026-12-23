import type { ChildProcess } from "node:child_process";
import { OwnCoreValue } from "./ownCore";

/**
 * A host that ends what outlives the core hears of each Claude client, by its
 * process id, from its start to its exit. The shell jobs have a record of
 * their own (`JobManager`).
 */
export type HostPrograms = { began(pid: number): void; ended(pid: number): void };

export const hostPrograms = new OwnCoreValue<HostPrograms>();

export function tellHostOf(child: ChildProcess): void {
  const { pid } = child;
  const programs = hostPrograms.get();
  if (pid === undefined || !programs) return;
  programs.began(pid);
  child.once("exit", () => programs.ended(pid));
}
