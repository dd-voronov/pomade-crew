// The `pomade-crew-fold` command: the hooks of a first mate's agent run it when the conversation folds
// (`src/backend/mates/foldSettings.ts`). What it prints goes to the model. No agent and no person calls it, so it has
// no help, and it never fails: a hook that does is an error in the agent's terminal.

import type { JsonValue } from "pomade-kit/protocol";

import { type FoldAnswer, type FoldMoment, MATE_METHODS } from "../mates/api.ts";
import { beforeFold, isFoldMoment } from "../mates/foldTexts.ts";
import { type Answer, type CommandDeps, Unreachable } from "./line.ts";

const prints = (stdout: string): Answer => ({ exitCode: 0, stdout });

/** `input` is what the agent tells its hook, a JSON object. */
export async function answerFold([moment]: readonly string[], { caller, connect }: Pick<CommandDeps, "caller" | "connect">, input: () => Promise<string>): Promise<Answer> {
  if (!caller || !isFoldMoment(moment)) return prints("");
  try {
    const summary = moment === "done" ? summaryIn(await input()) : undefined;
    const ask = await connect();
    const { text } = (await ask(MATE_METHODS.fold, { caller, moment, ...(summary === undefined ? {} : { summary }) } as JsonValue)) as FoldAnswer;
    return prints(text);
  } catch (error) {
    return prints(withoutCrew(moment, error));
  }
}

/** A fold without the instructions loses what no later one brings back, so they are given also when Crew cannot say whose terminal it is. */
const withoutCrew = (moment: FoldMoment, error: unknown): string => (moment === "before" && error instanceof Unreachable ? beforeFold() : "");

/** Claude Code hands over what the model wrote, with the tags its prompt asks for and the notes before them. */
function summaryIn(input: string): string | undefined {
  const { compact_summary: summary } = JSON.parse(input) as { compact_summary?: unknown };
  if (typeof summary !== "string") return undefined;
  return /<summary>([\s\S]*)<\/summary>/.exec(summary)?.[1]?.trim() ?? summary;
}
