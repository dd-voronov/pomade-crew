// The words around standing directions that are Crew's own: a new list's first text, the refusals Infinitary has no
// counterpart of, and how a text to a crewmate carries the list. The rest is Infinitary's, ported.

import { oneLine } from "./document.ts";

const FORM = `Each item of the list below is one standing direction: how the crew is to work, every time. Edit it as you like.
A line with nothing after it is approved and for everybody this list is for. Brackets at a line's end say otherwise:

\`\`\`
- Ask before you add a dependency.
- Keep every question short. [project: QuizLab]
- Start docs work on the small model. [first mate only]
- Run the slow tests last. [new; suggested by the first mate: they took an hour]
\`\`\`

A new line was suggested by the crew. It works at once, and is no permission until you take "new" out. The first mate in brackets is your Group Leader.
`;

export const firstText = (groupName: string | null): string => `# Standing directions for ${groupName ?? "every group"}\n\n${FORM}`;

export const DIRECTION_REFUSALS = {
  crewmate: "Nothing was changed. Standing directions are the first mate's: hand your idea back in your report.",
  noGroup: "Nothing was changed. This terminal's project is in no group, and standing directions are a group's.",
  approved: (id: string): string => `d:${id} is approved by the captain. Replacing or removing it needs from: a card's id or message:<id>, where they said or chose it. On your own idea, ask on a card first. Nothing was changed.`,
  needsWhy: "A direction without from is new, and needs why: the captain reads it beside the line. Nothing was saved.",
  needsScope: (projects: readonly string[]): string => `scope is one of everywhere, group, captain${projects.length > 0 ? `, or a project of this group: ${projects.join(", ")}` : ""}. Nothing was saved.`,
  turnedDown: (text: string, how: string): string => `The captain ${how} this direction before: "${text}". Do not suggest it again. When they ask for it now, cite where with from. Nothing was saved.`,
  noTask: (ref: string): string => `There is no task "${ref}" in this group for suggested_by to name. Nothing was saved.`,
  form: "The text cannot be kept as one line of the list: it is blank, or it ends in brackets that Crew would read as the line's own. Nothing was saved.",
  long: (name: string, most: number): string => `${name} is longer than ${most} characters. Nothing was saved.`,
  noMessage: (id: string): string => `There is no message "${id}" of the captain's to this group's first mate. Its id stands above their words, as message:<id>. Words typed into a terminal have none: cite a card they answered.`,
  otherGroup: (id: string): string => `Card "${id}" is not one of this group's.`,
  noteDone: "The captain's click on a note says they have read it, never words of theirs.",
  notNew: "This line is approved. Delete it to take it away.",
} as const;

/** Why an edit or a move of the Owner's was not made, as the end of a sentence on their screen. */
export const OWNER_REFUSALS = {
  long: (most: number): string => `It is longer than ${most.toLocaleString("en-US")} characters.`,
  noWords: "It has no words in it.",
  again: "There is another direction with these words.",
  brackets: "It ends in brackets that Crew reads as marks of its own, such as [new]. Write its end in another way.",
  notMoved: "It is for one project or for the Group Leader only. Tell the Group Leader whom it should be for.",
} as const;

/** The key of words that say the same but for case, marks and spaces; empty for words with no letter in them. */
export const sameWords = (text: string): string =>
  oneLine(text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " "));

/** Names the file with the list, for a list too long to be sent with the text before it. */
export const listInFile = (file: string): string => `Your standing directions changed. They are in ${file}: read it whole before you go on. They take the place of every earlier copy.`;
