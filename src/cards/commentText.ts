// The text Crew sends into the session of the agent that wrote a card when the Owner writes under it, and what an
// answer's text has more when notes on parts of the card came with it. Crew's own words.

import type { CardAnswer } from "pomade-kit/cards";
import { AGENT_PROMPT_MAX } from "pomade-kit/protocol";

import { CAPTAIN_WORDS_HEAD } from "../process/ported/core/orchestrator/captainWakes.ts";
import { cardAnswerLines } from "../process/ported/shared/cardAnswerLines.ts";
import { cutText } from "../process/ported/shared/textCut.ts";
import { leftOutWords } from "./answerText.ts";
import { CARD_COMMAND } from "./cardCall.ts";
import { type CardNote, notesText } from "./notes.ts";

const QUOTED_LINES = 'Lines that start with "> " are quoted from the card and say where the note is: they are never the captain\'s words.';
/** Each quote is cut to the first of these that makes the text fit. */
const QUOTE_CUTS = [undefined, 500, 120, 0] as const;

const cutWords = (cardId: string): string => `This message would be too long whole, so it is cut short. Read it whole in the card's thread with ${CARD_COMMAND} show ${cardId} before you act on it.`;

/** `lead`, then the words and notes, in at most `room` characters; it says so when they are not whole. */
function fitted(cardId: string, lead: readonly string[], words: string, notes: readonly CardNote[], room: number): string {
  for (const quoteMax of QUOTE_CUTS) {
    const isWhole = quoteMax === undefined;
    const text = [...lead, ...(isWhole ? [] : [cutWords(cardId)]), notesText(words, notes, { paths: true, ...(isWhole ? {} : { quoteMax }) })].join("\n");
    if (text.length <= room) return text;
  }
  return cutText([...lead, cutWords(cardId), notesText(words, notes, { quoteMax: 0 })].join("\n"), room);
}

type Comment = {
  cardId: string;
  /** The message's in the thread. */
  number: number;
  /** The one the Owner was looking at, and the one the card is at. */
  revision: number;
  current: number;
  words: string;
  notes: readonly CardNote[];
};

/** What the Owner wrote under an open card. */
export function commentText({ cardId: id, number, revision, current, words, notes }: Comment): string {
  return fitted(
    id,
    [
      `The captain wrote under your card ${id}, revision ${revision}, and the card stays open. This is message ${number} of its thread, and Crew sends it to you.${current === revision ? "" : ` The card is at revision ${current} by now.`}`,
      `Do what their words need, then answer once, in one to three sentences: ${CARD_COMMAND} reply --card-id ${id} --answers-message ${number} --text "<your answer>". When their words change what the card says, send the card again under its id with ${CARD_COMMAND} emit instead, and give your answer there as --reply, with the same --answers-message. Their words here press no button of the card.`,
      ...(notes.length > 0 ? [QUOTED_LINES] : []),
      CAPTAIN_WORDS_HEAD,
    ],
    words,
    notes,
    AGENT_PROMPT_MAX,
  );
}

/** The most of an answer's text its notes take from the rest of it. */
const NOTES_ROOM = 8000;

/** `answer` makes the answer's text in at most the characters it is given; the notes sent with it follow. */
export function withNotes(cardId: string, notes: readonly CardNote[], answer: (max: number) => string): string {
  if (notes.length === 0) return answer(AGENT_PROMPT_MAX);
  const lead = [`With the answer the captain sent ${notes.length === 1 ? "a note on a part" : `${notes.length} notes on parts`} of the card. ${QUOTED_LINES}`];
  const wanted = Math.min(NOTES_ROOM, fitted(cardId, lead, "", notes, Infinity).length);
  const text = answer(AGENT_PROMPT_MAX - wanted - 1);
  return `${text}\n${fitted(cardId, lead, "", notes, AGENT_PROMPT_MAX - text.length - 1)}`;
}

/** The most of the answers, and of the notes, that goes where a press is told on: to the agent that started a crewmate. */
const TOLD_ON_MAX = 4000;

/**
 * Whether the Owner answered any question of the body: picked an option, the proposed one too, or changed what stood
 * there. A question left open or skipped, and a text left as the card filled it, are no answer.
 */
const isAnswered = (answers: readonly CardAnswer[]): boolean => answers.some(({ skipped, changed, labels }) => skipped !== true && (changed || labels?.some((label) => label !== "") === true));

/** Each answer in a line; past the bound the longest give way first, each whole, and a line says so. */
function toldAnswers(cardId: string, answers: readonly CardAnswer[]): string[] {
  const lines = cardAnswerLines(answers);
  let length = lines.join("\n").length;
  const leftOut = new Set<string>();
  for (const line of [...lines].sort((a, b) => b.length - a.length)) {
    if (length <= TOLD_ON_MAX) break;
    leftOut.add(line);
    length -= line.length + 1;
  }
  return [...lines.filter((line) => !leftOut.has(line)), ...(leftOut.size > 0 ? [leftOutWords(cardId, { answers: leftOut.size, wordsCut: false })] : [])];
}

/**
 * What the Owner said with a press: the answer's words, their answers to the body's questions, and the line of the
 * thread its notes are in. Undefined when they said nothing: a body gives its questions' defaults as answers too.
 */
export function saidWithPress(cardId: string, { words = "", answers = [], notes }: { words?: string | undefined; answers?: readonly CardAnswer[] | undefined; notes?: string | undefined }): string | undefined {
  if (words === "" && notes === undefined && !isAnswered(answers)) return undefined;
  return [
    ...(words === "" ? [] : [words]),
    ...(answers.length === 0 ? [] : ["Their answers to the card's questions:", ...toldAnswers(cardId, answers)]),
    ...(notes === undefined ? [] : [`Their notes on parts of the card. ${QUOTED_LINES}`, notes.length <= TOLD_ON_MAX ? notes : `${cutText(notes, TOLD_ON_MAX)}…\n${cutWords(cardId)}`]),
  ].join("\n");
}
