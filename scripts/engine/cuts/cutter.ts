// A `git` in front of the real one, that ends a process after so many of its runs.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** `alone`: what the process had started goes on to its end. `all`: nothing does. */
export type How = "alone" | "all";

export function cutter(folder: string) {
  mkdirSync(folder, { recursive: true });
  const real = execFileSync("/usr/bin/which", ["git"], { encoding: "utf8" }).trim();
  const [armed, runs] = [join(folder, "armed"), join(folder, "runs")];
  // One line is one run; the process ends with the one that makes the count full, or the next where two ended at once.
  writeFileSync(
    join(folder, "git"),
    `#!/bin/sh
"${real}" "$@"
code=$?
if [ -f "${armed}" ]; then
  echo "$(echo "$*" | tr '\\n' ' ')" >> "${runs}"
  read -r after how pid < "${armed}"
  if [ "$(wc -l < "${runs}")" -ge "$after" ]; then
    if [ "$how" = all ]; then kill -9 -"$pid"; else kill -9 "$pid"; fi
  fi
fi
exit $code
`,
    { mode: 0o755 },
  );
  return {
    /** Goes before all others on the PATH. */
    folder,
    arm(after: number, how: How, pid: number): void {
      rmSync(runs, { force: true });
      writeFileSync(armed, `${after} ${how} ${pid}\n`);
    },
    disarm: (): void => rmSync(armed, { force: true }),
    ran: (): string[] => (existsSync(runs) ? readFileSync(runs, "utf8").trim().split("\n") : []),
  };
}
