// What the model that sorts the Owner's messages is told: the rules, and for each run what the First Mate knows with the
// message in numbered pieces. `scripts/first-mate/measure.ts` measures them on made-up messages.

import type { Knowledge } from "./knows.ts";
import { shortened } from "./knows.ts";
import type { AgainAsk, Earlier, Question, SortAsk } from "./router.ts";
import { cut } from "./segments.ts";

/** As much of an earlier message as tells what it was about. */
const EARLIER_MAX = 300;

export const RULES = `You sort the messages of the captain. The captain has groups of projects, and each group has a leader who does its work. You find out which group each part of a message is for. You do none of the work and you answer no part of it.

The message comes in numbered pieces. Fill in the form with piece numbers. Use every piece at least once.

"requests": one entry for each thing the captain wants done, wants to know about the work, or tells a group.
- "groups" is the group that would do it: the one whose project has to be changed or looked at. What is only mentioned does not count: a topic, an example, a reason, a person, something not to be done.
- Name one group only when the message, an earlier message or what you know of the groups leaves no other. A wrong group is worse than a question.
- When more than one could be meant, name them all: each that has a site when it says "the site", "the page" or "it loads slowly", each that has a form when it says "the form". The captain is asked then, and picks from those you name. Name none only when it could be any group at all, or when it is for a project in no group.
- A piece that explains, limits or goes on with another piece goes with that one. When in doubt, do not split. A piece that holds for several requests, such as a date for all of them, goes with each.

"answers": only when there are open questions. The captain says which group a question is for, often in a few words. Take along the pieces that say more about that same request. Everything else in the message is sorted as usual, and a message that speaks of something else answers no question.

"forMe": pieces with nothing to do for any group: a greeting, thanks, a question to you about which group has what, a general question. Give a short reply: where the thing is, or that you only pass requests on. Something to be done is never for you, however unclear it is, and neither is a reason or a detail of a request.

"why" and "reply" are read by the captain: one short sentence of at most 20 words, in the language of the message (Russian to a Russian message), with "you" for the captain and the names of groups and projects, never a number such as g2 or q1.`;

export const RULES_AGAIN = `A request of the captain went to a group, and its leader sent it back. The captain has groups of projects, and each group has a leader who does its work. Find the group the request is for, out of those listed.

What the leader said often tells where the request belongs: a project it names is the one that does the work, and its group is the one to choose. The groups that had the request are not in the list.

"groups": one when it is certain, two or more when it could be for any of them, none when no listed group fits. The captain is asked then.

"why" is read by the captain: one short sentence of at most 20 words, in the language of the request, with "you" for the captain and the names of groups and projects, never a number such as g2.`;

const line = (name: string, about: string | undefined): string => (about === undefined ? name : `${name}: ${about}`);

function known({ owner, groups, ungrouped }: Knowledge): string[] {
  return [
    ...(owner === undefined ? [] : [`<captain>\n${owner}\n</captain>`]),
    `<groups>\n${groups
      .map(({ name, about, projects, open }, at) =>
        [
          `g${at + 1} ${line(name, about)}`,
          ...projects.map((project) => `  project ${line(project.name, project.about)}`),
          ...open.map(({ is, key, title }) => `  open ${is} ${key === undefined ? "" : `${key} `}"${title}"`),
        ].join("\n"),
      )
      .join("\n")}\n</groups>`,
    ...(ungrouped.length === 0 ? [] : [`<projects_in_no_group>\n${ungrouped.join("\n")}\n</projects_in_no_group>`]),
  ];
}

const earlierText = (earlier: readonly Earlier[]): string[] =>
  earlier.length === 0
    ? []
    : [
        `<earlier_messages>\n${earlier
          .map(({ text, reply, parts }) =>
            [`captain: ${shortened(text, EARLIER_MAX)}`, ...parts.map(({ words, to, state }) => `  ${parts.length === 1 ? "it" : `"${shortened(words, 80)}"`}: ${to === undefined ? state : `${to}, ${state}`}`), ...(reply === undefined ? [] : [`  your reply: ${reply}`])].join("\n"),
          )
          .join("\n")}\n</earlier_messages>`,
      ];

const questionsText = (questions: readonly Question[], { groups }: Knowledge): string[] =>
  questions.length === 0
    ? []
    : [
        `<open_questions>\n${questions
          .map(({ words, likely, why }, at) => `q${at + 1} Which group is this for: "${shortened(words, EARLIER_MAX)}"? ${why}${likely.length === 0 ? "" : ` Likely: ${groups.flatMap(({ id, name }, index) => (likely.includes(id) ? [`g${index + 1} ${name}`] : [])).join(", ")}.`}`)
          .join("\n")}\nWhen the message names a group or one of its projects in reply to a question, that is an entry in "answers" and none in "requests".\n</open_questions>`,
      ];

export const sortText = ({ message, knows, earlier, questions }: SortAsk): string =>
  [
    ...known(knows),
    ...earlierText(earlier),
    ...questionsText(questions, knows),
    `<message>\n${cut(message)
      .map((piece, at) => `[${at + 1}] ${piece.trim()}`)
      .join("\n")}\n</message>`,
  ].join("\n\n");

export const againText = ({ words, knows, tried }: AgainAsk): string =>
  [...known(knows), `<request>\n${words}\n</request>`, `<sent_back>\n${tried.map(({ name, said }) => `${name}: ${said}`).join("\n")}\n</sent_back>`].join("\n\n");
