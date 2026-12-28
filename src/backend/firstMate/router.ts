// Tells what a new message of the Owner's is: requests for groups, or a conversation with the First Mate. A model fills
// in a form, once for each message: which numbered pieces of it make a request, and which groups that request may be for.
// It has no tools, keeps no conversation and writes no word that reaches a group. Everything that follows from the form is
// code: one group named, the request goes there; none or several, the Owner is asked. What the form makes both a request
// and a talk of goes nowhere: the Owner is asked which of the two it is.

import { MATE_DOCUMENTS, type MateFile } from "../../firstMate/api.ts";
import { type Knowledge, shortened } from "./knows.ts";
import { againText, RULES, RULES_AGAIN, sortText } from "./routerTexts.ts";
import { type AskModel, type Checked, filled, form, isObject, list, listIn, type Models, type Routed, type Run, text, textsIn, wordIn } from "./runs.ts";
import { cut, piecesOf as cutPieces, wordsOf } from "./segments.ts";
import type { GroupName, SortedMessage } from "./shapes.ts";

const REPLY_MAX = 200;
const WHY_MAX = 200;
const GAVE_UP = "I could not tell which group this is for.";
const WHOSE_FILES = "Which group is this for, with its files?";
const WHICH = "Should a group do this, or do we talk about it first?";
/** Words that always open a conversation, whatever the model makes of them: with them the Owner thinks aloud. */
const THINKS_ALOUD = /\b(what do you think|what would you say|maybe (we|i) (should|could)|perhaps (we|i) (should|could))\b|(?<!\p{L})(что (ты |вы )?(об этом |насч[её]т этого )?думае(шь|те)|как (ты |вы )?думае(шь|те)|(может|может быть),? (нам|мне|стоит|лучше|сделаем|сделать))(?!\p{L})/iu;

/** A request the Owner was asked about. `likely`: the ids of groups. */
export type Question = { id: string; words: string; likely: readonly string[]; why: string };
/** `files`: what the Owner attached; the model is told the names and kinds alone. `latest`: the requests before this message, a line each. `mentioned`: what stands behind the numbers in it, "" without any. */
export type SortAsk = { message: string; files: readonly MateFile[]; knows: Knowledge; latest: readonly string[]; questions: readonly Question[]; mentioned: string };
/** One request that is for a group. `tried`: those that sent it back, or that the Owner took it from. */
export type AgainAsk = { words: string; files: readonly MateFile[]; knows: Knowledge; mentioned: string; tried: readonly { group: string; name: string; said: string }[] };

export type AgainAnswer = { to?: GroupName; likely: string[]; why: string; costUsd: number };

export type Router = {
  /** The parts of one message with where each goes. */
  sort: (ask: SortAsk, signal: AbortSignal) => Promise<Routed<{ sorted: SortedMessage }>>;
  /** The next group for one request, out of those that have not had it. */
  again: (ask: AgainAsk, signal: AbortSignal) => Promise<Routed<AgainAnswer>>;
};

const numbersIn = (value: unknown): number[] => (Array.isArray(value) ? value.filter((each): each is number => Number.isInteger(each)) : []);

/** A short name for each, which a model copies without a mistake: an id is long, and two groups may have one name. */
export const handleOf = (letter: string, at: number): string => `${letter}${at + 1}`;

function sortForm(pieces: number, groups: readonly string[], questions: readonly string[]): object {
  const numbers = list({ type: "integer", minimum: 1, maximum: pieces }, { minItems: 1 });
  const group = { type: "string", enum: groups };
  return form(
    {
      // Asked for whenever there are questions, or the model leaves an answer among the requests.
      ...(questions.length > 0 ? { answers: list(form({ question: { type: "string", enum: questions }, group, pieces: numbers }), { description: "The open questions this message answers, or none" }) } : {}),
      requests: list(form({ pieces: numbers, open: { type: "boolean", description: "True only when you can't tell whether the captain wants it done or only thinks aloud. False for all other requests, also when the group is unclear" }, why: text("What decides the group, or what is unclear. One short sentence to the captain as \"you\", in the language of the message"), groups: list(group, { description: "One when it is certain. When it is not, every group whose project could be meant. Empty when it could be any group" }) })),
      forMe: form(
        {
          pieces: numbers,
          question: { type: "boolean", description: "True for a question, an idea, a thought, or when one of your documents is to be changed. False for a greeting or thanks" },
          changes: list({ type: "string", enum: MATE_DOCUMENTS }, { description: "The documents the captain asks you to change, or none" }),
          reply: text("Only when question is false: at most 200 characters, in the language of the message"),
        },
        ["pieces", "question"],
      ),
    },
    [...(questions.length > 0 ? ["answers"] : []), "requests"],
  );
}

/** The model's own sentence with the names of the groups where it wrote their handles. */
function named(sentence: string, groups: Knowledge["groups"]): string {
  return groups.reduce((words, { name }, at) => {
    const handle = handleOf("g", at);
    return words.replaceAll(`${name} (${handle})`, name).replaceAll(`${handle} ${name}`, name).replace(new RegExp(`\\b${handle}\\b`, "g"), () => name);
  }, sentence);
}

/** What the form of `sort` comes to, or in words why it is not taken. */
export function checkSorted(given: unknown, { message, knows: { groups }, questions }: SortAsk): Checked<Omit<SortedMessage, "costUsd">> {
  const whole = cutPieces(message);
  const pieces = whole.map(({ text }) => text);
  const groupOf = (handle: string): GroupName | undefined => groups.find((_, at) => handleOf("g", at) === handle);
  const used = new Set<number>();
  const sentenceText = (piece: number): string => whole.filter(({ sentence }) => sentence === whole[piece - 1]?.sentence).map(({ text }) => text).join("");
  const problems: string[] = [];
  const piecesOf = (value: unknown, what: string): number[] => {
    const numbers = numbersIn(value);
    if (numbers.length === 0) problems.push(`${what} names no pieces.`);
    for (const each of numbers) if (each < 1 || each > pieces.length) problems.push(`There is no piece ${each}.`);
    for (const each of numbers) used.add(each);
    return numbers;
  };
  const known = (handle: string): GroupName[] => {
    const group = groupOf(handle);
    if (!group) problems.push(`There is no group ${handle}.`);
    return group ? [{ id: group.id, name: group.name }] : [];
  };

  const asked = listIn(given, "requests").map(({ pieces: numbers, open, groups: handles, why }) => ({ isOpen: open === true, numbers: piecesOf(numbers, "A request"), groups: [...new Set(textsIn(handles))].flatMap(known), why: shortened(named(wordIn(why), groups), WHY_MAX) }));
  /** The pieces that answer a question: they are on their way with its request. */
  const answering = new Set<number>();
  const answers = listIn(given, "answers").flatMap(({ question, group, pieces: numbers }) => {
    const open = questions.find((_, at) => handleOf("q", at) === question);
    if (!open) problems.push(`There is no open question ${wordIn(question)}.`);
    const [to] = known(wordIn(group));
    const added = piecesOf(numbers, "An answer");
    for (const each of added) answering.add(each);
    return open && to ? [{ request: open.id, to, added: wordsOf(pieces, added) }] : [];
  });
  if (new Set(answers.map(({ request }) => request)).size < answers.length) problems.push("A question has two answers.");
  const forMe = isObject(given) && isObject(given.forMe) ? given.forMe : undefined;
  const sentenceOf = (piece: number): number | undefined => whole[piece - 1]?.sentence;
  /** All pieces of the sentences these are in, but those that answer a question. */
  const wholeSentences = (numbers: readonly number[]): number[] => {
    const sentences = new Set(numbers.map(sentenceOf));
    return pieces.flatMap((_, at) => (sentences.has(sentenceOf(at + 1)) && !answering.has(at + 1) ? [at + 1] : []));
  };
  const changes = MATE_DOCUMENTS.filter((name) => textsIn(forMe?.changes).includes(name));
  const isTalk = forMe?.question === true || changes.length > 0;
  const forMate = forMe ? piecesOf(forMe.pieces, "forMe").filter((each) => !answering.has(each)) : [];
  const aloud = wholeSentences(pieces.flatMap((_, at) => (THINKS_ALOUD.test(sentenceText(at + 1)) ? [at + 1] : [])));
  const inRequests = new Set(asked.flatMap(({ numbers }) => numbers).filter((each) => !aloud.includes(each)));
  // A sentence that is both a request and a talk is the Owner's to decide: work that goes off unasked is the worse mistake.
  const both = isTalk ? wholeSentences(forMate).filter((each) => !aloud.includes(each) && wholeSentences([each]).some((other) => inRequests.has(other))) : [];
  const unsure = new Set([...both, ...wholeSentences(asked.flatMap(({ isOpen, numbers }) => (isOpen ? numbers : [])))].filter((each) => !aloud.includes(each)));
  const parts = asked.flatMap((part) => {
    const numbers = part.numbers.filter((each) => !aloud.includes(each) && !unsure.has(each));
    return numbers.length > 0 || part.numbers.length === 0 ? [{ ...part, numbers }] : [];
  });
  const talk = [...new Set([...aloud, ...(isTalk ? forMate : [])])].filter((each) => !unsure.has(each));
  // A greeting that a group hears anyway needs no word on it, and no sentence is divided between a group and the First Mate.
  const greeting = (isTalk ? [] : forMate).filter((each) => {
    if (aloud.includes(each) || unsure.has(each) || inRequests.has(each)) return false;
    const same = parts.filter(({ numbers }) => numbers.some((piece) => sentenceOf(piece) === sentenceOf(each)));
    for (const { numbers } of same) numbers.push(each);
    return same.length === 0;
  });
  const reply = named(wordIn(forMe?.reply), groups);
  if (greeting.length > 0 && reply === "") problems.push("forMe has no reply.");
  const left = pieces.flatMap((_, at) => (used.has(at + 1) ? [] : [at + 1]));
  if (left.length > 0) problems.push(`Nothing has the ${left.length === 1 ? "piece" : "pieces"} ${left.join(", ")}. Each piece belongs somewhere.`);
  if (problems.length > 0) return { refused: [...new Set(problems)].join(" ") };

  // What is for one group goes there as one message: the leader sees how its parts belong together.
  const byGroup = new Map<string, { numbers: number[]; to: GroupName }>();
  const requests: { first: number; request: SortedMessage["requests"][number] }[] = [];
  for (const { numbers, groups: named, why } of parts) {
    const [to] = named;
    if (to && named.length === 1) byGroup.set(to.id, { to, numbers: [...(byGroup.get(to.id)?.numbers ?? []), ...numbers] });
    else requests.push({ first: Math.min(...numbers), request: { words: wordsOf(pieces, numbers), goes: { asks: { likely: named.map(({ id }) => id), why: why === "" ? GAVE_UP : why } } } });
  }
  for (const { to, numbers } of byGroup.values()) requests.push({ first: Math.min(...numbers), request: { words: wordsOf(pieces, numbers), goes: { to, by: "first-mate" } } });
  return {
    value: {
      requests: requests.sort((a, b) => a.first - b.first).map(({ request }) => request),
      answers,
      ...(talk.length > 0 ? { talk: { words: wordsOf(pieces, talk), changes } } : {}),
      ...(unsure.size > 0 ? { unsure: { words: wordsOf(pieces, [...unsure]), why: WHICH } } : {}),
      ...(greeting.length > 0 ? { reply: shortened(reply, REPLY_MAX) } : {}),
    },
  };
}

export function routerOf(runs: { ask: AskModel; models: Models }): Router {
  return {
    async sort(given, signal) {
      const { message, files, knows, questions } = given;
      const handles = knows.groups.map((_, at) => handleOf("g", at));
      const toOwner = (why: string, costUsd: number): SortedMessage => ({ requests: [{ words: message.trim(), goes: { asks: { likely: [], why } } }], answers: [], costUsd });
      if (handles.length === 0) return { ok: true, sorted: toOwner("There is no group yet that could take it.", 0) };
      // Files without a word say nothing of a group.
      if (message.trim() === "") return { ok: true, sorted: toOwner(WHOSE_FILES, 0) };
      const run: Run = { rules: RULES, text: sortText(given), form: sortForm(cut(message).length, handles, questions.map((_, at) => handleOf("q", at))), signal };
      const end = await filled(runs, run, (form) => checkSorted(form, given));
      if (!end.ok) return end;
      if (!end.value) return { ok: true, sorted: toOwner(GAVE_UP, end.costUsd) };
      const { requests, answers, talk, unsure } = end.value;
      // "Here you are", with a file: a greeting alone would lose it.
      if (files.length > 0 && requests.length + answers.length === 0 && !talk && !unsure) return { ok: true, sorted: toOwner(WHOSE_FILES, end.costUsd) };
      return { ok: true, sorted: { ...end.value, costUsd: end.costUsd } };
    },
    async again({ words, files, knows, mentioned, tried }, signal) {
      const left = { ...knows, groups: knows.groups.filter(({ id }) => tried.every(({ group }) => group !== id)) };
      if (left.groups.length === 0) return { ok: true, likely: [], why: tried.length === 0 ? "There is no group yet that could take it." : "No other group is left that could take it.", costUsd: 0 };
      if (words.trim() === "") return { ok: true, likely: [], why: WHOSE_FILES, costUsd: 0 };
      const handles = left.groups.map((_, at) => handleOf("g", at));
      const run: Run = { rules: RULES_AGAIN, text: againText({ words, files, knows: left, mentioned, tried }), form: form({ why: text("What decides the group, or what is unclear. One short sentence to the captain as \"you\", in the language of the request"), groups: list({ type: "string", enum: handles }) }), signal };
      const end = await filled(runs, run, (given) => {
        const handles = [...new Set(textsIn(isObject(given) ? given.groups : undefined))];
        const groups = handles.flatMap((handle) => left.groups.filter((_, at) => handleOf("g", at) === handle));
        if (groups.length < handles.length) return { refused: "It names a group that is not in the list." };
        return { value: { groups, why: shortened(named(wordIn(isObject(given) ? given.why : ""), left.groups), WHY_MAX) } };
      });
      if (!end.ok) return end;
      const { groups = [], why = "" } = end.value ?? {};
      const [to] = groups;
      return { ok: true, ...(to && groups.length === 1 ? { to: { id: to.id, name: to.name } } : {}), likely: groups.map(({ id }) => id), why: why === "" ? GAVE_UP : why, costUsd: end.costUsd };
    },
  };
}
