// The pages that show what an agent is told: each opens with what it is, which inputs are made up and
// how it is made, then the texts exactly as the ported code builds them.

import {
  buildBrief,
  crewmatePrompt,
  decisionQuestions,
  FIRSTMATE_SEQUENCES,
  FIRSTMATE_SUMMARY,
  firstmateGuide,
  firstmatePrompt,
  guidesInPromptOrder,
  planBrief,
  reviewerBrief,
} from "./agentTexts.ts";
import { anchor, generatedNote, header, type Page, verbatim } from "./markdown.ts";

const DIR = "docs/process";

function page(name: string, holds: string, parts: readonly string[]): Page {
  const path = `${DIR}/${name}`;
  return { path, text: `${header(path, holds)}\n${parts.join("\n\n")}\n` };
}

const MADE_UP =
  "The project (QuizLab), its task QL-12, the paths under `/Users/me/` and the times are made up.";

function firstmatePage(): Page {
  return page("firstmate.md", "what a Group Leader is told: its system prompt", [
    "# What a Group Leader is told",
    "This is the system prompt Crew's ported process gives a Group Leader, whole: the text it holds through every turn. It is the prompt a Group Leader on the Claude backend is served with its tools as tools, as Infinitary's release build serves a Group Leader; it reads no input, so nothing in it is made up. It calls the Group Leader the first mate, as every text of the process does. " +
      generatedNote(),
    [
      "Read with it:",
      "- [the Group Leader's guides](firstmate-guides.md), which it reads by name when their moment comes, with the sequences served after the prompt and its summary words;",
      "- [the questions to decision models](decision-questions.md), which the app asks small models on the Group Leader's behalf.",
    ].join("\n"),
    [
      "Not on this page:",
      "- the context block the Group Leader reads at the start of every turn, and the passage of Crew's own at the end of its instructions (`src/mates/texts.ts`);",
      "- the list of commands a Group Leader served commands reads after the prompt: the app builds it from the tools it holds;",
      "- the captain's own instructions and the runbooks the captain turned on, served after the prompt.",
    ].join("\n"),
    "The prompt sits in a plain-text block exactly as built, so long lines stay long: turn on line wrap to read them.",
    "## The system prompt",
    verbatim(firstmatePrompt()),
  ]);
}

function firstmateGuidesPage(): Page {
  const guides = guidesInPromptOrder();
  const guideHeading = (name: string): string => `Guide: ${name}`;
  return page("firstmate-guides.md", "what a Group Leader reads beside its prompt: its guides, its sequences and its summary words", [
    "# What a Group Leader reads beside its prompt",
    "The guides a Group Leader reads whole, through `app_state`, when [its prompt](firstmate.md)'s list says their moment has come, in the order that list names them; then the built-in sequences served after the prompt, and the words it summarizes its conversation by. Each is the text a Group Leader on the Claude backend reads with its tools as tools; none reads an input. " +
      generatedNote(),
    "Each text sits in a plain-text block exactly as built: turn on line wrap to read the long lines.",
    [
      "Contents:",
      `- The guides: ${guides.map((name) => `[${name}](#${anchor(guideHeading(name))})`).join(", ")}`,
      "- [The sequences](#the-sequences)",
      "- [The summary words](#the-summary-words)",
    ].join("\n"),
    ...guides.flatMap((name) => [`## ${guideHeading(name)}`, verbatim(firstmateGuide(name))]),
    "## The sequences",
    "The built-in sequences (the Common workflows runbook), served after the prompt: how the Group Leader approaches planning, building, fixing and research.",
    verbatim(FIRSTMATE_SEQUENCES),
    "## The summary words",
    "What the Group Leader is asked when its conversation grows long and is folded into a summary.",
    verbatim(FIRSTMATE_SUMMARY),
  ]);
}

const CREWMATE_NOT_HERE = [
  "Not on this page:",
  "- the list of commands the app appends to the prompt, built from the tools the crewmate holds;",
  "- the block on where the app's own source is, which Crew does not port;",
  "- the runbook texts the captain turned on, served with the prompt (they are under `resources/process/runbooks/`).",
].join("\n");

function crewmatePage(name: string, title: string, rigor: "quick" | "reviewed", what: string): Page {
  return page(name, `what a crewmate on a ${title} is told: its system prompt and its brief`, [
    `# What a crewmate on a ${title} is told`,
    `This is the whole text Crew's ported process gives a crewmate that ${what}: its system prompt and the brief it starts from. It is the text a crewmate on the Claude backend is served with its tools as commands, as Infinitary's release build serves a crewmate, on the computer where its Group Leader lives, in English. ${MADE_UP} ` +
      generatedNote(),
    CREWMATE_NOT_HERE,
    "The brief joins the parts Infinitary's brief assembly writes for a build (the intent, the rigor line, when the task was filed) with a blank line between them; the assembly itself is not ported. Each text sits in a plain-text block exactly as built: turn on line wrap to read the long lines.",
    "## The system prompt",
    verbatim(crewmatePrompt(rigor)),
    "## The brief",
    verbatim(buildBrief(rigor)),
  ]);
}

function reviewerPage(): Page {
  return page("reviewer.md", "what a reviewer is told: its brief", [
    "# What a reviewer is told",
    `A reviewer is a crewmate that reviews another crewmate's change before it merges. Its system prompt is a crewmate's ([the Careful build](crewmate-careful-build.md) shows one); this page holds the brief it starts from, for a review of the Careful build's change, with its tools as commands. ${MADE_UP} ` +
      generatedNote(),
    "The text sits in a plain-text block exactly as built: turn on line wrap to read the long lines.",
    "## The brief",
    verbatim(reviewerBrief()),
  ]);
}

function planPage(): Page {
  return page("plan-brief.md", "the brief of a crewmate asked for a plan", [
    "# The brief for a plan",
    `The brief a crewmate starts from when the captain asks for a plan first: read-only work at standard rigor whose answer is a plan. Its system prompt is a crewmate's, as on [the Quick fix page](crewmate-quick-fix.md). The brief joins the parts Infinitary's brief assembly writes for it with a blank line between them, with its tools as commands. ${MADE_UP} ` +
      generatedNote(),
    "The text sits in a plain-text block exactly as built: turn on line wrap to read the long lines.",
    "## The brief",
    verbatim(planBrief()),
  ]);
}

function decisionQuestionsPage(): Page {
  const sections = decisionQuestions();
  return page("decision-questions.md", "the questions the app puts to decision models, each with its answers", [
    "# The questions to decision models",
    "A decision model is a small model the app asks one closed question outside any agent's session, such as whether an event ends a wait or which computer runs a task. This page holds each question Crew ports: its instructions, then what each answer means. Where a question's words read facts, the facts are made up (QuizLab, its computers Studio Mac and Office mini, one standing direction). " +
      generatedNote(),
    "The wrapper that frames every question for a model (the list of answers, the one-word reply) is not ported yet. Each text sits in a plain-text block exactly as built.",
    ...sections.flatMap((section) => [
      `## ${section.title}`,
      section.about,
      ...section.questions.flatMap((asked) => [
        `### ${asked.title}`,
        verbatim(asked.instructions),
        ...Object.entries(asked.criteria).flatMap(([answer, meaning]) => [`Answer \`${answer}\`:`, verbatim(meaning)]),
      ]),
      ...(section.texts ?? []).flatMap((text) => [`### ${text.title}`, verbatim(text.text)]),
    ]),
  ]);
}

/** The pages of what agents are told, in reading order. */
export function agentPages(): Page[] {
  return [
    firstmatePage(),
    firstmateGuidesPage(),
    crewmatePage("crewmate-quick-fix.md", "Quick fix", "quick", "fixes a small defect at Quick rigor"),
    crewmatePage("crewmate-careful-build.md", "Careful build", "reviewed", "builds a change at Careful rigor, which a reviewer checks"),
    reviewerPage(),
    planPage(),
    decisionQuestionsPage(),
  ];
}
