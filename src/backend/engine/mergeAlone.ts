// The Owner's choice for each group of what merges into main without them: `mergeAlone` in
// `<workspace>/Apps/pomade-crew/groups/<group's id>/settings.json`. Any agent can write that file, so that its word
// counts only while Crew's own record of what the Owner chose on a page says the same. The record is kept in the app's
// state on this Mac, outside the workspace. Whatever else is found is `nothing`: each merge waits for the Owner.

import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import { MERGE_ALONE, MERGE_ALONE_METHODS, type MergeAlone, type MergeAloneAnswer } from "../../engine/mergeAlone.ts";
import { documentPathOf } from "../groupDocuments.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { readSettings, writeSetting } from "./sessions.ts";

const KEY = "mergeAlone";
const RECORD = "merge-alone.json";

/** Relative to the workspace. An id that is not one part of a path throws. */
export const groupSettingsPathOf = (groupId: string): string => `${dirname(documentPathOf(groupId))}/settings.json`;

function tried<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

export type MergeAloneChoice = {
  /** Read afresh; what counts for nothing is said once. Never throws. */
  of: (groupId: string) => MergeAlone;
  /** What no agent's file tools may write. */
  files: (groupId: string) => string[];
  handlers: Record<string, ApiHandler>;
};

type Options = {
  workspace: string;
  /** The app's machine-local folder. */
  state: string;
  hasGroup: (groupId: string) => Promise<boolean>;
  /** A page changed a group's choice. */
  changed: () => void;
  say: (words: string) => void;
};

const isChoice = (value: unknown): value is MergeAlone => MERGE_ALONE.some((each) => each === value);
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function mergeAloneChoice({ workspace, state, hasGroup, changed, say }: Options): MergeAloneChoice {
  const record = join(state, RECORD);
  const said = new Map<string, string>();

  /** By workspace, then by group: a copy of the workspace is another one, in which the Owner chose nothing yet. */
  const chosen = (): Record<string, unknown> => {
    const raw: unknown = JSON.parse(whenThere(() => readFileSync(record, "utf8")) ?? "{}");
    if (!isObject(raw)) throw new Error("it is not a JSON object");
    return raw;
  };
  const chosenHere = (all: Record<string, unknown>): Record<string, unknown> => {
    const here = all[workspace];
    return isObject(here) ? here : {};
  };

  const look = (groupId: string): MergeAloneAnswer => {
    const nothing = (problem: string | null): MergeAloneAnswer => ({ choice: "nothing", problem });
    try {
      const path = groupSettingsPathOf(groupId);
      const read = readSettings(workspace, path);
      if ("problem" in read) return nothing(`${path}: ${read.problem}.`);
      const value = read.raw[KEY];
      if (value === undefined || value === "nothing") return nothing(null);
      if (!isChoice(value)) return nothing(`${path}: "${KEY}" is ${JSON.stringify(value)}, not ${MERGE_ALONE.map((each) => `"${each}"`).join(", ")}.`);
      const here = chosenHere(chosen());
      return Object.hasOwn(here, groupId) && here[groupId] === value ? { choice: value, problem: null } : nothing(`${path} says "${value}", and that was not chosen in Crew on this Mac. Choose it here to have it count.`);
    } catch (error) {
      return nothing(`What merges without you cannot be read: ${error instanceof Error ? error.message : String(error)}.`);
    }
  };

  const groupOf = async (params: JsonValue): Promise<string> => {
    const groupId = isObject(params) ? params.groupId : undefined;
    if (typeof groupId !== "string" || groupId === "") throw new HostError("invalid-params", "Give a `groupId`.");
    if (!(await hasGroup(groupId))) throw new HostError("not-found", `There is no group ${groupId}.`);
    return groupId;
  };

  return {
    of(groupId) {
      const { choice, problem } = look(groupId);
      if (problem !== null && said.get(groupId) !== problem) say(`${problem} Until then each merge waits for the Owner.`);
      said.set(groupId, problem ?? "");
      return choice;
    },
    files: (groupId) => [join(workspace, groupSettingsPathOf(groupId)), record],
    handlers: {
      [MERGE_ALONE_METHODS.read]: async (params) => look(await groupOf(params)),
      [MERGE_ALONE_METHODS.write]: async (params) => {
        const groupId = await groupOf(params);
        const choice = isObject(params) ? params.choice : undefined;
        if (!isChoice(choice)) throw new HostError("invalid-params", `\`choice\` is one of ${MERGE_ALONE.join(", ")}.`);
        const path = groupSettingsPathOf(groupId);
        // The file first: whatever a stop leaves between the two, they differ, and nothing merges without the Owner.
        const failed = writeSetting(workspace, path, KEY, choice);
        if (failed) throw new HostError("io-error", `${path} was left as it is: ${failed.problem}`);
        // A record that cannot be read has no choice that counts, so that the new one begins another.
        const all = tried(chosen) ?? {};
        mkdirSync(state, { recursive: true });
        writeWhole(record, `${JSON.stringify({ ...all, [workspace]: { ...chosenHere(all), [groupId]: choice } }, null, 2)}\n`);
        changed();
        return look(groupId);
      },
    },
  };
}
