import { execFile } from "node:child_process";
import { totalmem } from "node:os";
import { promisify } from "node:util";
import type { ResourceMemory } from "@shared/resources";

export type RunReader = (file: string, args: string[]) => Promise<string>;

const run = promisify(execFile);
const runReader: RunReader = async (file, args) =>
  (await run(file, args, { timeout: 1000 })).stdout;

/**
 * This Mac's memory, from the system's own tools. A figure `vm_stat` doesn't give is no number, and the core
 * takes a reading with one in it as none: an unread memory is unknown, never free.
 */
export async function macMemory(
  read: RunReader = runReader,
  totalBytes = totalmem(),
): Promise<ResourceMemory> {
  const [pages, pressure] = await Promise.all([
    read("/usr/bin/vm_stat", []),
    read("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"]),
  ]);
  const figure = (pattern: RegExp) => Number(pattern.exec(pages)?.[1]);
  const pageBytes = figure(/page size of (\d+) bytes/);
  const bytesOf = (name: string) => figure(new RegExp(`^${name}:\\s+(\\d+)\\.`, "m")) * pageBytes;
  // 1 is normal, 2 a warning, 4 critical. A level macOS may add is not taken for a normal one.
  const level = Number(pressure);
  return {
    totalBytes,
    freeBytes: bytesOf("Pages free"),
    purgeableBytes: bytesOf("Pages purgeable"),
    fileBackedBytes: bytesOf("File-backed pages"),
    inactiveBytes: bytesOf("Pages inactive"),
    speculativeBytes: bytesOf("Pages speculative"),
    memoryPressure: level === 1 ? "normal" : level === 2 ? "warning" : "critical",
  };
}
