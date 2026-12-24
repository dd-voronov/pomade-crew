// Where the engine's tests and its round trip run: a home and a temporary folder of their own, a bare environment,
// and macOS's sandbox around them. Nothing in it reaches another computer, shows a window, asks the Keychain, or
// writes in the person's home but where the caller says. One box runs at a time over all worktrees of Crew but
// for a light one, and one that takes too much memory is ended (guard.mjs).

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { runGuarded } from "./guard.mjs";

const quoted = (path) => JSON.stringify(path);

function profile(writable) {
  return `(version 1)
(allow default)
(deny network-outbound (remote ip "*:*"))
(allow network-outbound (remote ip "localhost:*"))
(deny file-write* (subpath ${quoted(realpathSync(homedir()))}))
${writable.map((path) => `(allow file-write* (subpath ${quoted(realpathSync(path))}))`).join("\n")}
(deny process-exec (literal "/usr/bin/open") (literal "/usr/bin/osascript") (literal "/usr/bin/security"))
;; ps is setuid, which macOS starts in no sandbox but by such a rule; the core asks it for its programs' groups.
(allow process-exec (with no-sandbox) (literal "/bin/ps"))
(deny mach-lookup (global-name "com.apple.windowserver.active") (global-name "com.apple.coreservices.launchservicesd") (global-name "com.apple.SecurityServer"))
`;
}

/** Makes a box: `run` starts a program in it and gives its exit code; `remove` deletes what it left. */
export function openBox({ writable = [] } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "crew-box-")));
  const [home, temp] = [join(dir, "home"), join(dir, "tmp")];
  for (const each of [home, temp]) mkdirSync(each);
  const rules = join(dir, "box.sb");
  writeFileSync(rules, profile([dir, ...writable]));
  return {
    dir,
    home,
    run: (program, args, { cwd, env = {}, output = "inherit", light = false, limitMb } = {}) =>
      runGuarded("/usr/bin/sandbox-exec", ["-f", rules, program, ...args], {
        cwd,
        env: { PATH: `${dirname(process.execPath)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`, HOME: home, TMPDIR: temp, LANG: "en_US.UTF-8", TERM: "dumb", CI: "1", ...env },
        stdio: ["ignore", output, output],
      }, { light, ...(limitMb ? { limitMb } : {}) }),
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}
