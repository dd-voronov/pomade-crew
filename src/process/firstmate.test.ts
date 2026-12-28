// What the Group Leader is told, as the ported text builds it: its system prompt on every backend, with
// and without its commands, Crew's host sentence in the slot kept for it, each guide it reads by
// name, its fold summary words and its sequences; and the questions the app puts to decision
// models, each rendered and free of the source app's name.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { CREW_HOST_NOTE } from "./hostNote.ts";
import { withAppToolWords } from "./ported/core/axi/appToolWords.ts";
import { EVENT_SCREEN_QUESTION, eventScreenState } from "./ported/core/decisions/eventScreen.ts";
import { mergeQuestion, mergeState, readingQuestion, readingState, riskRadarFact } from "./ported/core/decisions/mergeQuestion.ts";
import { tagQuestion, tagState } from "./ported/core/decisions/tagQuestion.ts";
import { SEQUENCES_SEED, SEQUENCES_SKILL_HEADER } from "./ported/core/personal/sequencesSkill.ts";
import {
  computerChoiceQuestions,
  computerChoiceState,
  SIGNALS_VERSION,
  SIGNALS_WORKING,
  signalQuestions,
  type ComputerChoiceComputer,
} from "./ported/core/placed/computerChoice.ts";
import { hoursEndAsk, PORTED_WORDS as HOURS_END_WORDS } from "./ported/core/placed/hoursEnd.ts";
import { FIRSTMATE_HANDOFF } from "./ported/core/prompts/cardContract.ts";
import { FIRSTMATE_GUIDES, GUIDE_READ } from "./ported/core/prompts/firstmateGuides.ts";
import { FIRSTMATE_SUMMARY_INSTRUCTIONS } from "./ported/core/prompts/firstmateSummary.ts";
import { buildFirstmateSystemPrompt, FIRSTMATE_PERSONA } from "./ported/core/pi/piResources.ts";
import { buildClassifierPrompt, kindQuestionFor, kindState } from "./ported/core/routing/decisionKindClassifier.ts";
import { mappedPartOf } from "./wordMap.ts";

/** Infinitary's public source, a real web address the word map keeps as written. */
const PUBLIC_SOURCE = "https://github.com/infinitary-labs/infinitary-apps";

/** The source app's name, as a word or as a command's prefix, outside a web address the map keeps. */
function expectNoSourceName(text: string): void {
  expect(mappedPartOf(text)).not.toContain("Infinitary");
  expect(mappedPartOf(text)).not.toContain("infinitary-");
}

const BACKENDS = ["pi", "claude", "antigravity"] as const;
const COMMANDS_NOTE = "Your commands: run `pomade-crew-task --help` for the list.";

const MODES: Record<string, <T>(work: () => T) => T> = {
  unset: (work) => work(),
  tools: (work) => withAppToolWords("tools", work),
  commands: (work) => withAppToolWords("commands", work),
};

describe("the Group Leader's system prompt", () => {
  for (const backend of BACKENDS) {
    for (const commandsNote of [undefined, COMMANDS_NOTE]) {
      for (const [mode, inMode] of Object.entries(MODES)) {
        it(`builds on ${backend}, ${commandsNote ? "with" : "without"} its commands, words ${mode}`, () => {
          const prompt = inMode(() => buildFirstmateSystemPrompt(backend, commandsNote));
          expect(prompt.startsWith(`${FIRSTMATE_PERSONA}, the user's calm desktop first officer`)).toBe(true);
          expect(prompt).toContain("GUIDES hold what only some turns need.");
          if (commandsNote) expect(prompt).toContain(commandsNote);
          expect(prompt.split(CREW_HOST_NOTE)).toHaveLength(2);
          expectNoSourceName(prompt);
        });
      }
    }
  }

  it("names Crew where Infinitary names itself", () => {
    expect(FIRSTMATE_PERSONA).toBe("You are the first mate aboard Crew");
    expect(buildFirstmateSystemPrompt()).toContain("You are the first mate aboard Crew");
  });

  it("serves Crew's host sentence right after the texts it shares with the crewmate", () => {
    for (const backend of BACKENDS) {
      const parts = buildFirstmateSystemPrompt(backend).split("\n\n");
      const handoffEnd = parts.indexOf(FIRSTMATE_HANDOFF.split("\n\n").at(-1) as string);
      expect(handoffEnd).toBeGreaterThan(0);
      expect(parts[handoffEnd + 1]).toBe(CREW_HOST_NOTE);
    }
  });

  it("keeps Infinitary's public source as Infinitary wrote it", () => {
    expect(buildFirstmateSystemPrompt()).toContain(
      `The same source is public at ${PUBLIC_SOURCE}; touch that project only when the captain asks.`,
    );
  });
});

/** The guide names the upstream module serves, read from its pinned copy. */
function upstreamGuideNames(): string[] {
  const path = "src/core/prompts/firstmateGuides.ts";
  const file = fileURLToPath(new URL(`../../upstream/infinitary/${path}`, import.meta.url));
  const source = ts.createSourceFile(path, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== "FIRSTMATE_GUIDES") continue;
      let value = declaration.initializer;
      while (value && (ts.isSatisfiesExpression(value) || ts.isAsExpression(value))) value = value.expression;
      if (!value || !ts.isObjectLiteralExpression(value)) break;
      return value.properties.map((property) => {
        const name = property.name;
        if (!name || !(ts.isIdentifier(name) || ts.isStringLiteral(name))) throw new Error("unnamed guide");
        return name.text;
      });
    }
  }
  throw new Error("FIRSTMATE_GUIDES not found upstream");
}

describe("the Group Leader's guides", () => {
  it("serves the guide names Infinitary serves at the pin, in its order", () => {
    expect(Object.keys(FIRSTMATE_GUIDES)).toEqual(upstreamGuideNames());
    expect(Object.keys(FIRSTMATE_GUIDES)).toEqual([
      "plans",
      "start-plan",
      "escalation",
      "follow-ups",
      "tradeoffs",
      "questions",
      "figures",
      "delivery",
      "task-settings",
      "outside-actions",
      "required-actions",
    ]);
  });

  it("names the read that answers a guide in the prompt", () => {
    expect(buildFirstmateSystemPrompt()).toContain(`app_state read ${GUIDE_READ}, args {"name": "<guide>"}`);
  });

  for (const name of Object.keys(FIRSTMATE_GUIDES) as (keyof typeof FIRSTMATE_GUIDES)[]) {
    it(`reads the ${name} guide by its name`, () => {
      for (const [mode, inMode] of Object.entries(MODES)) {
        const guide = inMode(() => FIRSTMATE_GUIDES[name]);
        expect(guide.trim(), mode).not.toBe("");
        expectNoSourceName(guide);
      }
    });
  }

  it("names each provider's crew speeds in the task-settings guide", () => {
    expect(FIRSTMATE_GUIDES["task-settings"]).toContain("Offers: Codex Fast/Ultrafast (Ultrafast 8× allowance/6× credits); Grok Fast");
  });
});

describe("the Group Leader's other words", () => {
  it("keeps five headings when its conversation folds", () => {
    expect(FIRSTMATE_SUMMARY_INSTRUCTIONS).toContain("1. The captain's live asks");
    expect(FIRSTMATE_SUMMARY_INSTRUCTIONS).toContain("5. Next step");
    expectNoSourceName(FIRSTMATE_SUMMARY_INSTRUCTIONS);
  });

  it("holds the built-in sequences with the plan step in place", () => {
    expect(SEQUENCES_SEED.startsWith("# Sequences")).toBe(true);
    expect(SEQUENCES_SEED).toContain("- plan: a read-only step. Research the code and the field");
    expect(SEQUENCES_SEED).not.toContain("${");
    expect(SEQUENCES_SKILL_HEADER).toContain("name: sequences");
    expectNoSourceName(SEQUENCES_SEED);
    expectNoSourceName(SEQUENCES_SKILL_HEADER);
  });
});

const COMPUTERS: ComputerChoiceComputer[] = [
  { computerId: null, name: "Studio Mac", here: true, status: "room", roomFor: 2, continued: false, using: true },
  { computerId: "c-2", name: "Office mini", here: false, status: "busy", continued: true, model: "openai-codex/gpt-6" },
];
const DIRECTIONS = ["Run QuizLab builds on the Office mini at night.", "Never use the Studio Mac after 9 PM."];
const NOW = { at: Date.UTC(2026, 11, 9, 22, 30), zone: "Europe/Berlin" };
const TASK = { title: "Add a quiz timer", goal: "A timer on every quiz", project: "QuizLab" };

/** Every question's words and every fact it reads, as one list of texts. */
function questionTexts(question: { instructions: string; criteria: Record<string, string> }): string[] {
  return [question.instructions, ...Object.values(question.criteria)];
}

describe("the questions to decision models", () => {
  const RENDERS: Record<string, () => string[]> = {
    eventScreen: () => [
      ...questionTexts(EVENT_SCREEN_QUESTION),
      JSON.stringify(eventScreenState({ waitsFor: "a mail from the school", event: "mail" }, { id: "m-1", summary: "Trip on Friday" })),
    ],
    tag: () => [
      ...questionTexts(tagQuestion({ name: "frontend", description: "work on the quiz screens" })),
      tagState({ ...TASK, userWords: "add a timer", parentTitle: "Quiz polish" }).adapterText ?? "",
    ],
    kind: () =>
      (["answer", "change", undefined] as const).flatMap((deliverable) => {
        const input = { taskId: "t-12", ...TASK, userWords: "add a timer", ...(deliverable ? { deliverable } : {}) };
        return [
          ...questionTexts(kindQuestionFor(deliverable)),
          buildClassifierPrompt(input),
          JSON.stringify(kindState(input).facts),
        ];
      }),
    merge: () => {
      const direction = { id: "k-1", origin: "captain-turn", heard: { from: "turn" as const }, revision: 1, scope: "QuizLab", text: DIRECTIONS[0] as string };
      return [
        ...questionTexts(mergeQuestion([direction])),
        ...questionTexts(readingQuestion(direction)),
        JSON.stringify(readingState(direction)),
        riskRadarFact(undefined),
        JSON.stringify(
          mergeState(
            {
              card: { title: "Merge the quiz timer", text: "Adds a timer." },
              files: [{ path: "src/quiz/timer.ts", status: "A", added: 40, deleted: null }],
              projectMerges: false,
              captainWords: "add a timer",
              automation: null,
              batchFix: false,
              care: "default",
              reviewAtHead: null,
              directions: [direction],
            },
            { "k-1": "ask-any-high" },
            "f00d",
          ).facts,
        ),
      ];
    },
    computer: () => [
      ...Object.values(computerChoiceQuestions(COMPUTERS)).flatMap(questionTexts),
      ...Object.values(signalQuestions(COMPUTERS, DIRECTIONS.length)).flatMap(questionTexts),
      SIGNALS_WORKING,
      JSON.stringify(
        computerChoiceState({ task: { ...TASK, delivers: "change", priority: 1 }, directions: DIRECTIONS, computers: COMPUTERS, now: NOW }, SIGNALS_VERSION).facts,
      ),
    ],
    hoursEnd: () => {
      const ask = hoursEndAsk({
        on: "c-2",
        tasks: [{ taskId: "t-12", ...TASK, delivers: "change", directions: DIRECTIONS }],
        computers: [
          { computerId: null, name: "Studio Mac", here: true, using: false },
          { computerId: "c-2", name: "Office mini", here: false },
        ],
        directions: DIRECTIONS,
        now: NOW,
      });
      return [...Object.values(ask.questions).flatMap(questionTexts), JSON.stringify(ask.state.facts), HOURS_END_WORDS.hoursEndWorking()];
    },
  };

  for (const [name, render] of Object.entries(RENDERS)) {
    it(`words the ${name} question`, () => {
      const texts = render();
      expect(texts.length).toBeGreaterThan(0);
      for (const text of texts) {
        expect(text.trim()).not.toBe("");
        expectNoSourceName(text);
      }
    });
  }

  it("names Crew's window where Infinitary's names its own", () => {
    expect(RENDERS.computer?.().join("\n")).toContain("the one Crew's window runs on");
    expect(RENDERS.hoursEnd?.().join("\n")).toContain("the computer Crew's window runs on");
  });
});
