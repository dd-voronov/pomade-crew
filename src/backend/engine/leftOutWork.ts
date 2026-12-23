// What Crew's screens ask about the copies of private files it took out of a task's branch, and the Owner's word that
// some of them land all the same. The word is written down at once; the files go on the branch with its next version, so
// what the Owner then presses Merge on is what they see.

import type { JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, HostError } from "pomade-kit/sdk";

import type { Engine } from "../../engine/contract.ts";
import { type LeftOutAnswer, type PutBackAnswer, WORK_METHODS } from "../../engine/workApi.ts";
import type { Clearing } from "./clearing.ts";

export type LeftOutWorkOptions = {
  engineOf: (groupId: string) => { engine: Pick<Engine, "ask">; clearing: Pick<Clearing, "leftOut" | "putBack"> } | undefined;
};

const recordOf = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});

function textOf(params: JsonValue, name: string): string {
  const value = recordOf(params)[name];
  if (typeof value !== "string" || value === "") throw new HostError("invalid-params", `Give a \`${name}\`.`);
  return value;
}

function filesOf(params: JsonValue): { path: string; hash: string }[] {
  const { files } = recordOf(params);
  if (!Array.isArray(files) || files.length === 0) throw new HostError("invalid-params", "Give the `files`, each with its `path` and `hash`.");
  return files.map((each) => ({ path: textOf(each as JsonValue, "path"), hash: textOf(each as JsonValue, "hash") }));
}

export function leftOutWork({ engineOf }: LeftOutWorkOptions): { handlers: Record<string, ApiHandler> } {
  const groupOf = (params: JsonValue) => {
    const groupId = textOf(params, "groupId");
    const found = engineOf(groupId);
    if (!found) throw new HostError("not-found", `No engine runs for the group ${groupId}.`);
    return found;
  };
  return {
    handlers: {
      [WORK_METHODS.leftOut]: (params) => {
        const { clearing } = groupOf(params);
        const answer: LeftOutAnswer = { files: clearing.leftOut(textOf(params, "task")).map(({ path, hash, original, same }) => ({ path, hash, original, same })) };
        return Promise.resolve(answer as unknown as JsonValue);
      },
      [WORK_METHODS.putBack]: async (params) => {
        const { clearing, engine } = groupOf(params);
        const task = textOf(params, "task");
        const files = clearing.putBack(task, filesOf(params)).map(({ path, hash }) => ({ path, hash }));
        if (files.length === 0) return { files, told: false } satisfies PutBackAnswer as unknown as JsonValue;
        const names = files.map(({ path }) => `- ${path}`).join("\n");
        const words = `I want these files in the merge, though they are copies of private ones:\n${names}\nCrew puts them back on your branch itself. Refresh your story and show the merge card again.`;
        const told = await engine.ask("inf:task:steer", [task, words]).then((sent) => recordOf(sent).ok === true, () => false);
        return { files, told } satisfies PutBackAnswer as unknown as JsonValue;
      },
    },
  };
}
