// The First Mate's own answers: to a quick question, to one about the workspace itself, and to the Owner's wish to have one
// of its two documents changed. Each is one run that may read in the workspace, but not in the groups' projects
// (`readingLock.ts`), and keeps no conversation: whoever asks hands it the messages before.
//
// Which documents may change is decided before the run opens a file, from the Owner's message alone (`router.ts`). The run gives
// the new text in its form and code writes it. So a file that tells the model to change something changes nothing by itself.

import { MATE_DOCUMENTS, type MateDocument } from "../../firstMate/api.ts";
import type { Group } from "../../groups/api.ts";
import { ANSWER_RULES, answerText } from "./answerTexts.ts";
import type { MateDocuments } from "./documents.ts";
import type { Knowledge } from "./knows.ts";
import type { Answered } from "./record.ts";
import type { Reading } from "./readingLock.ts";
import type { Earlier } from "./router.ts";
import { type AskModel, type Checked, filled, form, isObject, list, listIn, type Models, type Routed, text, wordIn } from "./runs.ts";

const REPLY_MAX = 2000;
/** A document that is longer is not given to a model to write anew. */
const WRITTEN_MAX = 20_000;
const GAVE_UP = "I found no answer to this. Ask again in other words.";
/** The model tends to say that it did what it had no way to do. */
const NOT_ASKED = "I changed nothing, as I was not sure what to change. Tell me to note it in CAPTAIN.md or in WORKSPACE.md.";
const NO_LOCK = "I answer questions only on a Mac, where my reading can be locked.";

export type AnswerAsk = {
  /** The parts of the message that are for the First Mate, in the Owner's words. */
  words: readonly string[];
  /** The documents the Owner asks to have changed. */
  changes: readonly MateDocument[];
  knows: Knowledge;
  earlier: readonly Earlier[];
  /** Whose projects stay shut. */
  groups: readonly Group[];
};
export type Answerer = { answer: (ask: AnswerAsk, signal: AbortSignal) => Promise<Routed<{ answer: Answered }>> };

export type AnswererOptions = {
  ask: AskModel;
  models: Models;
  documents: MateDocuments;
  /** What a run may read; undefined where nothing can hold it to that. */
  readingOf: (groups: readonly Group[]) => Reading | undefined;
};

type Draft = { reply: string; texts: { name: MateDocument; text: string }[] };

/** What the form comes to, or in words why it is not taken. */
function checked(given: unknown, changes: readonly MateDocument[]): Checked<Draft> {
  const reply = wordIn(isObject(given) ? given.reply : undefined);
  if (reply === "") return { refused: "It has no reply." };
  if (changes.length === 0 && isObject(given) && given.wantsChange === true) return { value: { reply: NOT_ASKED, texts: [] } };
  const texts: Draft["texts"] = [];
  for (const { name, text } of listIn(given, "documents")) {
    const document = changes.find((each) => each === name);
    if (!document) return { refused: `${wordIn(name) || "A document without a name"} is not to be changed.` };
    if (typeof text !== "string" || text.trim() === "") return { refused: `${document} has no text.` };
    if (text.length > WRITTEN_MAX) return { refused: `${document} is over ${WRITTEN_MAX} characters.` };
    if (texts.some((each) => each.name === document)) return { refused: `${document} is there twice.` };
    texts.push({ name: document, text: `${text.trim()}\n` });
  }
  return { value: { reply: reply.length <= REPLY_MAX ? reply : `${reply.slice(0, REPLY_MAX - 1).replace(/[\uD800-\uDBFF]$/, "")}…`, texts } };
}

export function answererOf({ ask, models, documents, readingOf }: AnswererOptions): Answerer {
  const said = (reply: string, costUsd = 0): { ok: true; answer: Answered } => ({ ok: true, answer: { reply, changed: [], costUsd } });
  const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

  return {
    async answer({ words, changes, knows, earlier, groups }, signal) {
      const reading = readingOf(groups);
      if (!reading) return said(NO_LOCK);
      const before = new Map<MateDocument, { text: string; version: string | null }>();
      for (const name of MATE_DOCUMENTS.filter((each) => changes.includes(each))) {
        try {
          const { text, version } = documents.read(name);
          before.set(name, { text: text ?? "", version });
        } catch (error) {
          return said(`${name} cannot be read, so it stays as it is: ${reasonOf(error)}`);
        }
        if ((before.get(name)?.text.length ?? 0) > WRITTEN_MAX) return said(`${name} is over ${WRITTEN_MAX.toLocaleString("en-US")} characters, too long for me to write anew. It stays as it is.`);
      }
      const run = {
        rules: ANSWER_RULES,
        text: answerText({ words, knows, earlier, documents: [...before].map(([name, { text }]) => ({ name, text })) }),
        form: form({
          reply: text("Your answer to the captain, in the language of the message"),
          ...(before.size > 0 ? { documents: list(form({ name: { type: "string", enum: [...before.keys()] }, text: text("The whole new text of the document") }), { description: "The documents the captain wants changed, each as a whole" }) } : { wantsChange: { type: "boolean", description: "True when the captain wants something noted, remembered, written or changed" } }),
        }),
        reading,
        signal,
      };
      const end = await filled({ ask, models }, run, (given) => checked(given, [...before.keys()]));
      if (!end.ok) return end;
      const { value: draft, costUsd } = end;
      if (!draft) return said(before.size > 0 ? `${GAVE_UP} ${[...before.keys()].join(" and ")} stays as it was.` : GAVE_UP, costUsd);
      // A stop came first: the message is answered at the next start, by a run that sees the documents as they are.
      if (signal.aborted) return { ok: false, why: "Crew stopped." };

      const changed: MateDocument[] = [];
      /** What became of each document is said by code: the model can't know. */
      const became: string[] = [];
      for (const [name, { text, version }] of before) {
        const next = draft.texts.find((each) => each.name === name)?.text;
        if (next === undefined || next.trim() === text.trim()) {
          became.push(`${name} is as it was.`);
          continue;
        }
        try {
          if (documents.write(name, next, version)) {
            changed.push(name);
            became.push(`${name} is changed.`);
          } else became.push(`${name} was changed by somebody else meanwhile, so I left it as it is. Ask me once more.`);
        } catch (error) {
          became.push(`${name} was not written: ${reasonOf(error)}`);
        }
      }
      return { ok: true, answer: { reply: [draft.reply, ...(became.length > 0 ? [became.join(" ")] : [])].join("\n\n"), changed, costUsd } };
    },
  };
}
