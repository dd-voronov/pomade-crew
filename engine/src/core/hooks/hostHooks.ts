import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  HOOK_COMMAND_MAX,
  HOOK_EVENTS,
  type HookRun,
} from "@shared/hooks";
import { readHooksKey } from "./hookSources";
import { matcherReads } from "./hookWire";

/** What was said of each settings file last, so that a file is not spoken of at every tool call. */
const said = new Map<string, string>();

/**
 * The hooks of the Claude Code folder the host names (`claude/hostFolder.ts`):
 * the `hooks` key of its `settings.json`, read at each tool call. That file is
 * the person's own and outside every project, so its commands run as written,
 * with no copy kept and nothing to turn on. One that cannot run is left out
 * and named in the log.
 */
export function hostHookRuns(
  folder: string,
  home: string,
  note: (line: string) => void = (line) => console.warn(line),
): HookRun[] {
  const file = join(folder, "settings.json");
  const problems: string[] = [];
  const runs = readHooksKey(hooksOf(file, problems), { source: "user", home }).flatMap(
    ({ id, event, matcher, command, type, timeout, notRun }): HookRun[] => {
      const known = (HOOK_EVENTS as readonly string[]).includes(event);
      const problem = !known
        ? `${event} is not a moment Crew runs hooks at`
        : type !== "command"
          ? `it is of the type ${type || "?"}, not a command`
          : command === "" || notRun === "long-command"
            ? `its command is empty or over ${HOOK_COMMAND_MAX} characters`
            : matcherReads(matcher)
              ? undefined
              : "its matcher is not a regular expression";
      if (problem !== undefined) {
        problems.push(`a hook at ${event} does not run: ${problem}`);
        return [];
      }
      return [
        {
          id,
          name: command.length > 400 ? `${command.slice(0, 399)}…` : command,
          event: event as HookRun["event"],
          matcher,
          timeout,
          parts: [command],
          files: [],
        },
      ];
    },
  );
  const words = problems.join("; ");
  if (words !== (said.get(file) ?? "")) {
    said.set(file, words);
    if (words) note(`[hooks] ${file}: ${words}`);
  }
  return runs;
}

function hooksOf(file: string, problems: string[]): unknown {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (caught) {
    if ((caught as NodeJS.ErrnoException).code !== "ENOENT")
      problems.push("it cannot be read, so its hooks do not run");
    return undefined;
  }
  try {
    return (JSON.parse(text) as { hooks?: unknown } | null)?.hooks;
  } catch {
    problems.push("it is not JSON, so its hooks do not run");
    return undefined;
  }
}
