// Kills Crew for real after each run of git that an operation makes: a `git` in front of the real one counts its runs and
// ends the process that began them, alone or with everything it started, as a crash of Crew or of the Mac does.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHILD = fileURLToPath(new URL("./killedChild.fixture.ts", import.meta.url));

/** `alone`: what Crew had started goes on to its end. `all`: nothing does. */
export type Kill = "alone" | "all";

export type Killed = { ended: boolean; runs: string[]; said: string };

export function killer(root: string, env: Record<string, string>) {
  const folder = join(root, "cut");
  const real = execFileSync("/usr/bin/which", ["git"], { encoding: "utf8", env: process.env }).trim();
  mkdirSync(folder, { recursive: true });
  const runs = join(folder, "runs");
  writeFileSync(
    join(folder, "git"),
    `#!/bin/sh
"${real}" "$@"
code=$?
echo "$(echo "$*" | tr '\\n' ' ')" >> "${runs}"
if [ -n "$CREW_CUT_AFTER" ] && [ "$(wc -l < "${runs}")" -eq "$CREW_CUT_AFTER" ]; then
  if [ "$CREW_CUT" = all ]; then kill -9 -"$CREW_CUT_PID"; else kill -9 "$CREW_CUT_PID"; fi
fi
exit $code
`,
    { mode: 0o755 },
  );
  const cut = { ...env, PATH: [folder, env.PATH ?? process.env.PATH ?? ""].join(delimiter) };
  return {
    /** Runs an operation of `killedChild.fixture.ts` in a process of its own; without `after` to its end. */
    run(operation: string, args: unknown, after?: number, how: Kill = "all"): Killed {
      rmSync(runs, { force: true });
      const { status, stderr, stdout } = spawnSync(process.execPath, [CHILD, operation, JSON.stringify(args)], { encoding: "utf8", detached: true, env: { ...cut, CREW_CUT: how, ...(after === undefined ? {} : { CREW_CUT_AFTER: String(after) }) } } as Parameters<typeof spawnSync>[2] & { encoding: "utf8" });
      let ran: string[];
      try {
        ran = readFileSync(runs, "utf8").trim().split("\n");
      } catch {
        ran = [];
      }
      return { ended: status === 0, runs: ran, said: `${stdout}${stderr}` };
    },
  };
}
