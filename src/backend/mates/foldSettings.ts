// How a first mate's agent comes to ask Crew when its conversation folds. Pomade starts an agent with no settings file
// of the caller's, so Crew puts hooks in `.claude/settings.json` of the group's own folder, where only that group's
// first mate runs. Claude Code reads them there once the folder is trusted; another agent does not know the file.
//
// The hooks name no path of this Mac, since the folder travels with the workspace, and do nothing outside a terminal of
// Pomade's. In one, the backend looks whose terminal it is (`Mates.fold`), so another session in this folder gets nothing.

import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { FoldMoment } from "../../mates/api.ts";
import { FOLD_COMMAND } from "../../mates/foldTexts.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

export const SETTINGS_FILE = ".claude/settings.json";

const commandAt = (moment: FoldMoment): string => `[ -x "$POMADE_HOME/bin/${FOLD_COMMAND}" ] || exit 0; exec "$POMADE_HOME/bin/${FOLD_COMMAND}" ${moment}`;
const entry = (moment: FoldMoment, matcher?: string) => ({ ...(matcher === undefined ? {} : { matcher }), hooks: [{ type: "command", command: commandAt(moment) }] });

const HOOKS: Readonly<Record<string, ReturnType<typeof entry>>> = {
  PreCompact: entry("before"),
  SessionStart: entry("after", "compact"),
  PostCompact: entry("done"),
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isOurs = (each: unknown): boolean => JSON.stringify(each).includes(FOLD_COMMAND);

/** The settings with Crew's in them; what else they hold stays. */
export function withFoldSettings(settings: Record<string, unknown>): Record<string, unknown> {
  const hooks = isObject(settings.hooks) ? settings.hooks : {};
  const ours = Object.entries(HOOKS).map(([event, hook]) => {
    const there = hooks[event];
    return [event, [...(Array.isArray(there) ? there.filter((each) => !isOurs(each)) : []), hook]];
  });
  // A summary written ahead of the fold has not been seen to take the hook's words.
  return { ...settings, precomputeCompactionEnabled: false, hooks: { ...hooks, ...Object.fromEntries(ours) } };
}

/** `folder` is the group's, absolute. A file that is no JSON is a person's to mend and stays as it is. */
export function putFoldSettings(folder: string, say: (words: string) => void): void {
  const file = join(folder, SETTINGS_FILE);
  const text = whenThere(() => readFileSync(file, "utf8"));
  let settings: unknown;
  try {
    settings = JSON.parse(text ?? "{}");
  } catch {
    settings = undefined;
  }
  if (!isObject(settings)) return say(`${file} cannot be read, so the first mate there folds without Crew's instructions`);
  const next = `${JSON.stringify(withFoldSettings(settings), null, 2)}\n`;
  if (next === text) return;
  mkdirSync(dirname(file), { recursive: true });
  writeWhole(file, next);
}
