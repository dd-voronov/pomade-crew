// How much memory Crew's backend takes, one line in its log soon after the start and then each hour: a leak shows as
// numbers that grow from line to line.

import { execFile } from "node:child_process";

const FIRST_AFTER_MS = 5 * 60_000;
const EVERY_MS = 60 * 60_000;
const FOOTPRINT_WITHIN_MS = 20_000;

const mb = (bytes: number): number => Math.round(bytes / 1024 / 1024);

/** All the Mac holds for a process, in swap too, which `rss` leaves out. Undefined where macOS doesn't say. */
const footprintOf = (pid: number): Promise<string | undefined> =>
  new Promise((done) => {
    execFile("/usr/bin/footprint", [String(pid)], { timeout: FOOTPRINT_WITHIN_MS, maxBuffer: 4_000_000 }, (error, out) => done(error ? undefined : /Footprint: ([\d.]+ [KMG]B)/.exec(out)?.[1]));
  });

export async function memoryLine(footprint = footprintOf): Promise<string> {
  const { rss, heapUsed, heapTotal, external } = process.memoryUsage();
  const all = await footprint(process.pid);
  return `memory: ${all ?? "unknown"} in all, ${mb(rss)} MB not in swap; JavaScript ${mb(heapUsed)} of ${mb(heapTotal)} MB, beside it ${mb(external)} MB; up ${Math.round(process.uptime() / 360) / 10} h`;
}

/** Keeps no process alive. */
export function memoryLog(say: (words: string) => void): void {
  const tell = (): void => void memoryLine().then(say);
  setTimeout(() => {
    tell();
    setInterval(tell, EVERY_MS).unref();
  }, FIRST_AFTER_MS).unref();
}
