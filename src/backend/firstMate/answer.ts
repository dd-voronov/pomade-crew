// The First Mate's own answers in a conversation: to an idea, to a question, and to the Owner's wish to have one of its two
// documents changed or a request written. Each is one run that may read in the workspace, but not in the groups' projects
// (`readingLock.ts`), and keeps nothing: whoever asks hands it the messages before.
//
// Which documents may change is decided from the Owner's message alone, by a run that opens no file: the sorting
// (`router.ts`), or a short one here when the answer finds that the Owner wants a change. Only then does a run give a new
// text in its form, and code writes it. So a file that tells the model to change something changes nothing by itself.
//
// A draft of a request goes nowhere from here: the Owner sends it (`desk.ts`).

import { MATE_DOCUMENTS, type MateDocument, type MateFile } from "../../firstMate/api.ts";
import type { Group } from "../../groups/api.ts";
import { ANSWER_RULES, answerText, CHANGE_RULES, changeText } from "./answerTexts.ts";
import type { MateDocuments } from "./documents.ts";
import { type Knowledge, shortened } from "./knows.ts";
import type { Reading } from "./readingLock.ts";
import { handleOf } from "./router.ts";
import { type AskModel, type Checked, filled, form, isObject, list, listIn, type Models, type Routed, text, textsIn, wordIn } from "./runs.ts";
import type { Answered } from "./shapes.ts";

const REPLY_MAX = 2000;
/** A document that is longer is not given to a model to write anew. */
const WRITTEN_MAX = 20_000;
const TITLE_MAX = 60;
/** The most a group's engine takes in one message. */
export const TEXT_MAX = 20_000;
const GAVE_UP = "I found no answer to this. Ask again in other words.";
/** The model tends to say that it did what it had no way to do. */
const NOT_ASKED = "I changed nothing, as I was not sure what to change. Tell me to note it in CAPTAIN.md or in WORKSPACE.md.";
const NO_LOCK = "I answer questions only on a Mac, where my reading can be locked.";

/** `path`: absolute; undefined when the copy is gone. `isNew`: it came with this message. */
export type AskedFile = Pick<MateFile, "name" | "kind"> & { path: string | undefined; isNew: boolean };
export type AnswerAsk = {
  /** The Owner's message, blank when it has only files; undefined when they pressed for a draft without one. */
  words: string | undefined;
  /** What the Owner attached in the conversation: the run may open these copies. */
  files: readonly AskedFile[];
  /** The documents the Owner asks to have changed, as far as it is decided. */
  changes: readonly MateDocument[];
  knows: Knowledge;
  /** The conversation before this message, and the reply right before it. */
  before: string;
  replyBefore?: string;
  /** What stands behind the numbers the Owner wrote in it, and behind its own requests; "" without any. */
  mentioned: string;
  /** The draft that waits to be sent. */
  draft?: { text: string; group?: string };
  /** The conversation has no title yet. */
  isNew: boolean;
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

type Found = Pick<Answered, "reply" | "title" | "draft"> & { texts: { name: MateDocument; text: string }[]; /** Documents the Owner seems to want changed. */ wants: MateDocument[] };

/** Files alone ask for no change of a document, whatever is in them. */
const hasWords = (words: string | undefined): boolean => words !== undefined && words.trim() !== "";
const namesIn = (value: unknown): MateDocument[] => MATE_DOCUMENTS.filter((name) => textsIn(value).includes(name));

/** What the form comes to, or in words why it is not taken. */
function checked(given: unknown, { words, changes, knows: { groups } }: AnswerAsk): Checked<Found> {
  const [reply, title] = [wordIn(isObject(given) ? given.reply : undefined), wordIn(isObject(given) ? given.title : undefined)];
  if (reply === "") return { refused: "It has no reply." };
  const written = isObject(given) && isObject(given.draft) ? given.draft : undefined;
  const request = wordIn(written?.text);
  if (request === "" && (written || words === undefined)) return { refused: "draft has no text." };
  if (request.length > TEXT_MAX) return { refused: `The draft is over ${TEXT_MAX} characters.` };
  const group = groups.find((_, at) => handleOf("g", at) === written?.group);
  const texts: Found["texts"] = [];
  for (const { name, text } of listIn(given, "documents")) {
    const document = changes.find((each) => each === name);
    if (!document) return { refused: `${wordIn(name) || "A document without a name"} is not to be changed.` };
    if (typeof text !== "string" || text.trim() === "") return { refused: `${document} has no text.` };
    if (text.length > WRITTEN_MAX) return { refused: `${document} is over ${WRITTEN_MAX} characters.` };
    if (texts.some((each) => each.name === document)) return { refused: `${document} is there twice.` };
    texts.push({ name: document, text: `${text.trim()}\n` });
  }
  return {
    value: {
      reply: reply.length <= REPLY_MAX ? reply : `${reply.slice(0, REPLY_MAX - 1).replace(/[\uD800-\uDBFF]$/, "")}…`,
      ...(title === "" ? {} : { title: shortened(title, TITLE_MAX) }),
      ...(request === "" ? {} : { draft: { text: request, ...(group ? { group: group.id } : {}) } }),
      texts,
      wants: changes.length === 0 && hasWords(words) && isObject(given) ? namesIn(given.wantsChange) : [],
    },
  };
}

export function answererOf({ ask, models, documents, readingOf }: AnswererOptions): Answerer {
  const said = (reply: string, costUsd = 0): { ok: true; answer: Answered } => ({ ok: true, answer: { reply, changed: [], costUsd } });
  const ownOf = ({ title, draft }: Found): Pick<Answered, "title" | "draft"> => ({ ...(title === undefined ? {} : { title }), ...(draft ? { draft } : {}) });
  const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

  /** Which of its documents the Owner asks to have changed, by their own message alone. */
  const asksChange = (words: string, replyBefore: string | undefined, signal: AbortSignal): Promise<Routed<{ value: MateDocument[] | undefined; costUsd: number }>> =>
    filled({ ask, models }, { rules: CHANGE_RULES, text: changeText(words, replyBefore), form: form({ documents: list({ type: "string", enum: MATE_DOCUMENTS }, { description: "The documents the captain asks to have changed, or none" }) }), signal }, (given) => ({ value: namesIn(isObject(given) ? given.documents : undefined) }));

  const answer = async (asked: AnswerAsk, signal: AbortSignal): Promise<Routed<{ answer: Answered }>> => {
    const { words, files, changes, knows, isNew, groups } = asked;
    const lock = readingOf(groups);
    if (!lock) return said(NO_LOCK);
    const reading: Reading = { ...lock, open: files.flatMap(({ path }) => (path === undefined ? [] : [path])) };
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
    const handles = knows.groups.map((_, at) => handleOf("g", at));
    const draft = form(
      { text: text("The whole request, as the captain would write it to the group"), ...(handles.length > 0 ? { group: { type: "string", enum: handles, description: "The group it is for. Leave it out when you are not sure" } } : {}) },
      ["text"],
    );
    const optional = words === undefined ? [] : ["draft"];
    const properties = {
      reply: text("What you say to the captain, in the language of their message"),
      ...(isNew ? { title: text("What the conversation is about, in two to six words, in the language of the captain's message") } : {}),
      draft: { ...draft, description: "Only when the captain asks for a request to be written or changed" },
      ...(before.size > 0
        ? { documents: list(form({ name: { type: "string", enum: [...before.keys()] }, text: text("The whole new text of the document") }), { description: "The documents the captain wants changed, each as a whole" }) }
        : !hasWords(words)
          ? {}
          : { wantsChange: list({ type: "string", enum: MATE_DOCUMENTS }, { description: "Those of your two documents in which the captain, in this very message, wants something noted, remembered or changed; mostly none" }) }),
    };
    const run = {
      rules: ANSWER_RULES,
      text: answerText({ ...asked, documents: [...before].map(([name, { text }]) => ({ name, text })) }),
      form: form(properties, Object.keys(properties).filter((name) => !optional.includes(name))),
      reading,
      signal,
    };
    const end = await filled({ ask, models }, run, (given) => checked(given, asked));
    if (!end.ok) return end;
    const { value: found, costUsd } = end;
    if (!found) return said(before.size > 0 ? `${GAVE_UP} ${[...before.keys()].join(" and ")} stays as it was.` : GAVE_UP, costUsd);
    if (found.wants.length > 0 && words !== undefined) {
      const wants = await asksChange(words, asked.replyBefore, signal);
      if (!wants.ok) return wants;
      const spent = costUsd + wants.costUsd;
      if (wants.value && wants.value.length > 0) {
        const again = await answer({ ...asked, changes: wants.value }, signal);
        return again.ok ? { ok: true, answer: { ...again.answer, costUsd: again.answer.costUsd + spent } } : again;
      }
      return { ok: true, answer: { ...ownOf(found), reply: `${found.reply}\n\n${NOT_ASKED}`, changed: [], costUsd: spent } };
    }
    // A stop came first: the message is answered at the next start, by a run that sees the documents as they are.
    if (signal.aborted) return { ok: false, why: "Crew stopped." };

    const changed: MateDocument[] = [];
    /** What became of each document is said by code: the model can't know. */
    const became: string[] = [];
    for (const [name, { text, version }] of before) {
      const next = found.texts.find((each) => each.name === name)?.text;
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
    return { ok: true, answer: { ...ownOf(found), reply: [found.reply, ...(became.length > 0 ? [became.join(" ")] : [])].join("\n\n"), changed, costUsd } };
  };
  return { answer };
}
