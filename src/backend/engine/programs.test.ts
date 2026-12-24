// The programs of an engine that ended or was killed, with real processes of this test's own.

import { type ChildProcess, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { endLeftPrograms } from "./engines.ts";
import { groupPrograms } from "./programs.ts";

let folder = "";
let said: string[] = [];
const started: ChildProcess[] = [];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "crew-programs-test-"));
  said = [];
});
afterEach(() => {
  for (const child of started.splice(0)) child.kill("SIGKILL");
  rmSync(folder, { recursive: true, force: true });
});

const file = (): string => join(folder, "crew-programs.json");
const programs = () => groupPrograms({ file: file(), say: (words) => void said.push(words) });
const runs = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/** A program that ignores SIGTERM and has one of its own below it; gives both process ids. */
async function stubborn(): Promise<{ child: ChildProcess; pid: number; below: number }> {
  const child = spawn("/bin/sh", ["-c", "trap '' TERM; sleep 60 & echo $!; wait"], { stdio: ["ignore", "pipe", "ignore"] });
  started.push(child);
  const below = await new Promise<number>((resolve) => child.stdout.once("data", (text: Buffer) => resolve(Number(text))));
  return { child, pid: child.pid ?? 0, below };
}

it("ends what a killed backend left, with what that started", async () => {
  const { pid, below } = await stubborn();
  programs().began(pid);
  await programs().endLeft();
  await vi.waitFor(() => expect([runs(pid), runs(below)]).toEqual([false, false]));
  expect(said).toEqual(["ended 1 claude left by a backend that was killed"]);
  expect(readFileSync(file(), "utf8")).toBe("{}");
});

it("ends them with the crew in terminals too, for every group there was", async () => {
  const { pid } = await stubborn();
  const data = join(folder, "Apps/pomade-crew/engine/g-quiz/.pomade/data");
  groupPrograms({ file: join(data, "crew-programs.json"), say: () => {} }).began(pid);
  mkdirSync(join(folder, "Apps/pomade-crew/engine/g-shop"));
  await endLeftPrograms(folder, (words) => void said.push(words));
  await vi.waitFor(() => expect(runs(pid)).toBe(false));
  expect(said).toHaveLength(1);
  await expect(endLeftPrograms(join(folder, "none"), () => {})).resolves.toBeUndefined();
});

it("leaves another program that has the same process id now", async () => {
  const { pid } = await stubborn();
  writeFileSync(file(), JSON.stringify({ [pid]: Date.now() - 60_000 }));
  await programs().endLeft();
  expect(runs(pid)).toBe(true);
  expect(said).toEqual([]);
});

it("at the end waits for those that go by themselves, and ends the rest", async () => {
  const mine = programs();
  const quick = spawn("/bin/sleep", ["0.2"]);
  const { pid, below } = await stubborn();
  for (const each of [quick.pid ?? 0, pid]) mine.began(each);
  quick.once("exit", () => mine.ended(quick.pid ?? 0));
  await mine.end(600);
  await vi.waitFor(() => expect([runs(pid), runs(below)]).toEqual([false, false]));
  expect(quick.exitCode).toBe(0);
  expect(said).toEqual(["ended 1 claude that did not go by itself"]);
});

it("knows the processes of a Claude session while they run, and tells when one began or ended", () => {
  let told = 0;
  const mine = groupPrograms({ file: file(), changed: () => (told += 1), say: () => {} });
  mine.began(11, "s-1");
  mine.began(12);
  expect(mine.pidsOf("s-1")).toEqual([11]);
  mine.ended(11);
  mine.ended(11);
  expect(mine.pidsOf("s-1")).toEqual([]);
  expect(told).toBe(3);
});
