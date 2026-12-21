// What a crewmate is told, as the ported text builds it: its system prompt for a Quick fix and a
// Careful build, Crew's host sentence in the slot kept for it, the brief of a plan, the review
// brief, and every text the three ported modules export, each rendered and free of the source
// app's name.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { CREW_HOST_NOTE } from "./hostNote.ts";
import { withAppToolWords } from "./ported/core/axi/appToolWords.ts";
import * as intentBrief from "./ported/core/orchestrator/intentBrief.ts";
import { CONTRIBUTION_DELIVERY_WORDS } from "./ported/core/forge/contributions.ts";
import { contextSavedKnowledge, renderBriefKnowledge, renderReferenceImport } from "./ported/core/knowledge/context.ts";
import { decisionCardsBriefLine } from "./ported/core/orchestrator/automaticChoice.ts";
import { deliveryText } from "./ported/core/orchestrator/briefLines.ts";
import { FLEET_STARTED_CHANGE_WORDS } from "./ported/core/orchestrator/crewStartedWords.ts";
import * as reviewBrief from "./ported/core/orchestrator/reviewBrief.ts";
import { renderSideEffectSection } from "./ported/core/orchestrator/sideEffectBrief.ts";
import { renderIntoLine } from "./ported/core/orchestrator/taskInto.ts";
import { captainCompletionHeadings, captainLanguageFact } from "./ported/core/prompts/captainLanguage.ts";
import { startDirectionCrewWords } from "./ported/core/prompts/startDirection.ts";
import * as piResources from "./ported/core/pi/piResources.ts";
import { mappedPartOf } from "./wordMap.ts";

const {
  buildCrewmateSystemPrompt,
  buildKindClassifierInstruction,
  crewmateBackendNote,
  crewmateComputersNote,
  crewmateLanguageNote,
  crewmateSearchLine,
  crewmateTimeZoneNote,
} = piResources;

/** The source app's name, as a word or as a command's prefix, outside a web address the map keeps. */
function expectNoSourceName(text: string): void {
  expect(mappedPartOf(text)).not.toContain("Infinitary");
  expect(mappedPartOf(text)).not.toContain("infinitary-");
}

/** Each way a caller sets the words a text names tools in. */
const MODES: Record<string, <T>(work: () => T) => T> = {
  unset: (work) => work(),
  tools: (work) => withAppToolWords("tools", work),
  commands: (work) => withAppToolWords("commands", work),
};

const BACKENDS = ["pi", "claude", "antigravity"] as const;

/** A crewmate's prompt with every optional passage served, at the given rigor. */
function crewmatePrompt(
  backend: (typeof BACKENDS)[number],
  rigor: "quick" | "reviewed",
): string {
  return buildCrewmateSystemPrompt(
    backend,
    "/Users/me/.crew/evidence/QL-12",
    "/Users/me/.crew/cards/QL-12",
    true,
    { delivery: "direct-pr", rigor },
    "/Users/me/.crew/temp/QL-12",
    { workers: [{ name: "Studio Mac", ssh: true }], files: true },
    true,
    true,
    undefined,
    "use",
    true,
    { name: "German (de)", headings: ["Warum", "Was sich geändert hat", "Vorher", "Nachher"] },
    "main",
    { tool: "web_search" },
    false,
    false,
    "auto",
  );
}

describe("the crewmate's system prompt", () => {
  for (const backend of BACKENDS) {
    for (const [mode, inMode] of Object.entries(MODES)) {
      it(`builds for a Quick fix on ${backend}, words ${mode}`, () => {
        const prompt = inMode(() => crewmatePrompt(backend, "quick"));
        expect(prompt).toContain("# Quick rigor");
        expect(prompt).not.toContain("# Careful");
        expect(prompt).toContain("Never combine your commits");
        expectNoSourceName(prompt);
      });

      it(`builds for a Careful build on ${backend}, words ${mode}`, () => {
        const prompt = inMode(() => crewmatePrompt(backend, "reviewed"));
        expect(prompt).toContain("# Default rigor");
        expect(prompt).toContain("# Careful");
        expectNoSourceName(prompt);
      });
    }
  }

  it("names Crew where Infinitary names itself", () => {
    expect(crewmatePrompt("pi", "quick")).toContain("a background worker aboard Crew");
  });

  it("serves Crew's host sentence right after the backend note", () => {
    for (const backend of BACKENDS) {
      const parts = crewmatePrompt(backend, "quick").split("\n\n");
      const backendNote = parts.indexOf(crewmateBackendNote(backend));
      expect(backendNote).toBeGreaterThan(0);
      expect(parts[backendNote + 1]).toBe(CREW_HOST_NOTE);
    }
  });

  it("serves the host sentence once to every crewmate, a backend named or not", () => {
    expect(crewmatePrompt("claude", "reviewed").split(CREW_HOST_NOTE)).toHaveLength(2);
    expect(buildCrewmateSystemPrompt().split("\n\n")).toContain(CREW_HOST_NOTE);
  });

  it("words the lines a turn sends beside it", () => {
    const lines = [
      crewmateTimeZoneNote("Europe/Berlin (UTC+01:00)"),
      crewmateLanguageNote({ name: "German (de)" }),
      crewmateComputersNote({ here: "Studio Mac", workers: [{ name: "Studio Mac" }] }),
      crewmateSearchLine(null, true),
      crewmateSearchLine(null, false),
    ];
    for (const line of lines) {
      expect(line.trim()).not.toBe("");
      expectNoSourceName(line);
    }
  });

  it("words the kind classifier's instruction", () => {
    const instruction = buildKindClassifierInstruction();
    expect(instruction.startsWith(piResources.KIND_CLASSIFIER_OPENING)).toBe(true);
    expectNoSourceName(instruction);
  });
});

const PLAN = {
  goal: "Plan a timer for each QuizLab question.",
  userWords: "Can each question have its own timer? Plan it first.",
  constraints: [{ kind: "read-only" as const }],
};

describe("a crewmate's brief", () => {
  for (const [mode, inMode] of Object.entries(MODES)) {
    it(`renders for a plan, words ${mode}`, () => {
      const brief = inMode(() =>
        [
          intentBrief.renderIntentBrief(PLAN, "direct-pr"),
          intentBrief.renderRigorSection("standard"),
          intentBrief.renderFiledAtLine(Date.UTC(2026, 0, 5, 9, 30), "Europe/Berlin"),
          intentBrief.renderAnswerShapeSection(false, "plan"),
        ].join("\n\n"),
      );
      expect(brief).toContain(PLAN.userWords);
      expect(brief).toContain(`Goal: ${PLAN.goal}`);
      expect(brief).toContain("read-only: find the answer without changing anything");
      expect(brief).toContain("Delivery: direct-pr");
      expectNoSourceName(brief);
    });
  }

  it("renders the review brief", () => {
    for (const [mode, inMode] of Object.entries(MODES)) {
      const brief = inMode(() =>
        reviewBrief.renderReviewBrief(
          { goal: "Add a timer to each quiz question.", userWords: "Give each question a timer." },
          "direct-pr",
          {
            builderTitle: "Add a quiz timer",
            branch: "crew/ql-12-quiz-timer",
            headSha: "0123456789abcdef0123456789abcdef01234567",
            builderReport: "Added a per-question timer with tests.",
            changedFiles: ["src/quiz/timer.ts", "src/quiz/timer.test.ts"],
            captainCard: { title: "Add a quiz timer", body: "<p>A timer on every question.</p>" },
          },
        ),
      );
      expect(brief, mode).toContain(reviewBrief.REVIEW_BRIEF_OPENING);
      expect(brief, mode).toContain("Give each question a timer.");
      expectNoSourceName(brief);
    }
  });
});

describe("the parts a crewmate's brief splices in", () => {
  const PARTS: Record<string, () => string | readonly (string | undefined)[]> = {
    deliveryText: () => (["direct-pr", "queue-pr", "local-only"] as const).map(deliveryText),
    decisionCardsBriefLine: () => [
      decisionCardsBriefLine("recommend", "task"),
      decisionCardsBriefLine("choose", "project"),
    ],
    renderSideEffectSection: () => [
      renderSideEffectSection([
        { id: "t-12", key: "QL-12", title: "Add a quiz timer", status: "done", closedReason: "merged", delivery: { mergedSha: "abc1234" } },
        { id: "t-13", key: "QL-13", title: "Style the timer", status: "done", closedReason: "answered", outcomeSummary: "Kept the style." },
        { id: "t-14", key: "QL-14", title: "Read the release notes", status: "done", shape: { unsafe_data_reader: true }, outcome: "Notes read." },
        { id: "t-15", key: "QL-15", title: "Ship the timer", status: "open" },
      ]),
      renderSideEffectSection([], "tag", "^v\\d+", "v2.1.0"),
    ],
    renderIntoLine: () => [true, false].map((alone) => renderIntoLine({ into: "release/2.1", alone })),
    CONTRIBUTION_DELIVERY_WORDS: () => CONTRIBUTION_DELIVERY_WORDS,
    FLEET_STARTED_CHANGE_WORDS: () => FLEET_STARTED_CHANGE_WORDS,
    startDirectionCrewWords: () => startDirectionCrewWords({ id: "d-3" }),
    renderBriefKnowledge: () => [
      renderBriefKnowledge({ state: "held", counts: { personal: 3, sources: 1, findings: 13 } }),
      renderBriefKnowledge({ state: "unavailable", reason: "the collection is locked" }),
      contextSavedKnowledge({ state: "held", counts: { personal: 1, sources: 0, findings: 0 } }),
    ],
    renderReferenceImport: () => renderReferenceImport(),
    captainLanguageFact: () => captainLanguageFact(),
  };

  for (const [name, render] of Object.entries(PARTS)) {
    it(`${name} words a part of the brief`, () => {
      for (const [mode, inMode] of Object.entries(MODES)) {
        const rendered = inMode(render);
        const texts = typeof rendered === "string" ? [rendered] : rendered;
        expect(texts.length, mode).toBeGreaterThan(0);
        for (const text of texts) {
          expect(text?.trim(), mode).toBeTruthy();
          expectNoSourceName(text ?? "");
        }
      }
    });
  }

  it("says how each wait of a side-effect task closed, from the record", () => {
    const section = renderSideEffectSection([
      { id: "t-12", key: "QL-12", title: "Add a quiz timer", status: "done", closedReason: "merged", delivery: { mergedSha: "abc1234" } },
      { id: "t-15", key: "QL-15", title: "Ship the timer", status: "open" },
    ]);
    expect(section).toContain('- QL-12 "Add a quiz timer": merged at commit abc1234');
    expect(section).toContain('- QL-15 "Ship the timer": still open');
  });

  it("asks for no merge card headings of its own in English, the language Crew serves", () => {
    expect(captainCompletionHeadings()).toBeUndefined();
  });
});

const PORTED_MODULES = {
  "src/core/pi/piResources.ts": piResources,
  "src/core/orchestrator/intentBrief.ts": intentBrief,
  "src/core/orchestrator/reviewBrief.ts": reviewBrief,
} as const;

/** The value names an upstream module exports, read from its pinned copy. */
function upstreamExports(path: string): string[] {
  const file = fileURLToPath(new URL(`../../upstream/infinitary/${path}`, import.meta.url));
  const source = ts.createSourceFile(path, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const names: string[] = [];
  for (const statement of source.statements) {
    const exported = ts.canHaveModifiers(statement)
      ? ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
      : false;
    if (ts.isFunctionDeclaration(statement) && exported && statement.name) names.push(statement.name.text);
    if (ts.isVariableStatement(statement) && exported) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text);
      }
    }
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly && statement.exportClause) {
      if (ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          if (!element.isTypeOnly) names.push(element.name.text);
        }
      }
    }
  }
  return names;
}

describe("the exports of the three modules", () => {
  for (const [path, module] of Object.entries(PORTED_MODULES)) {
    it(`${path} exports every value upstream exports`, () => {
      const names = upstreamExports(path);
      expect(names.length).toBeGreaterThan(0);
      expect(names.filter((name) => !(name in module))).toEqual([]);
    });

    it(`${path}: every text constant is free of the source app's name`, () => {
      for (const [name, value] of Object.entries(module)) {
        if (typeof value === "string") {
          expect(value.trim(), name).not.toBe("");
          expectNoSourceName(value);
        }
      }
    });
  }

  /** A sample call of every exported function that words a crewmate's text. */
  const RENDERS: Record<string, () => string | readonly string[]> = {
    crewmateBackendNote: () => BACKENDS.map((backend) => crewmateBackendNote(backend, "run_command")),
    crewmateEvidenceNote: () => piResources.crewmateEvidenceNote("/Users/me/.crew/evidence/QL-12"),
    crewmateTempNote: () => [true, false].map((files) => piResources.crewmateTempNote("/tmp/ql-12", files)),
    crewmateTimeZoneNote: () => crewmateTimeZoneNote("Europe/Berlin (UTC+01:00)"),
    crewmateLanguageNote: () => crewmateLanguageNote({ name: "German (de)", headings: ["Warum"] }),
    captainPlaceRule: () => piResources.captainPlaceRule("commands"),
    crewmateComputersNote: () =>
      crewmateComputersNote({ workers: [{ name: "Studio Mac", ownName: "studio", sameComputer: true, ssh: true }] }),
    crewmateCardBodiesNote: () => piResources.crewmateCardBodiesNote("/Users/me/.crew/cards/QL-12"),
    careGuideFor: () => piResources.careGuideFor({ delivery: "local-only", rigor: "standard" }),
    projectSkillsLine: () => [true, false].map((none) => piResources.projectSkillsLine(none)),
    crewApprovalNote: () => (["auto", "ask"] as const).map((mode) => piResources.crewApprovalNote(mode)),
    buildCrewmateSystemPrompt: () => crewmatePrompt("pi", "quick"),
    crewmateBrowserLine: () => piResources.crewmateBrowserLine(),
    crewmateSearchLine: () => crewmateSearchLine({ tool: "web_search", loadsBy: "ToolSearch" }, true),
    buildKindClassifierInstruction: () => buildKindClassifierInstruction(),
    withApprovalWords: () =>
      intentBrief.withApprovalWords(intentBrief.renderIntentBrief(PLAN, undefined), PLAN.userWords, ["Note: keep it short."]),
    renderIntentBrief: () =>
      intentBrief.renderIntentBrief(
        { ...PLAN, kind: "personal-ui" },
        undefined,
        { ongoing: true, workspaceDir: "/Users/me/Workspace", surfaces: [] },
        { project: "QuizLab", folder: "/Users/me/QuizLab" },
      ),
    renderEscalationBrief: () =>
      intentBrief.renderEscalationBrief(PLAN, "queue-pr", {
        attempt: 2,
        previousKey: "QL-11",
        tier: "strong",
        previousOutcome: "The timer drifted.",
        previousWork: "refs/crew/kept/ql-11",
        previousPullRequest: { number: 7, branch: "crew/ql-11" },
      }),
    renderFollowupBrief: () =>
      intentBrief.renderFollowupBrief(
        {
          goal: "Pause the timer when the window hides.",
          why: "Found while testing QL-12.",
          filedBy: "QL-12",
          originTitle: "Add a quiz timer",
          originKey: "QL-12",
          merged: { siblings: ["QL-14 \"Ship the timer\""], waitsFor: [] },
        },
        "direct-pr",
      ),
    withDeliveryLine: () => intentBrief.withDeliveryLine("Goal: plan it.", "local-only"),
    renderAfterMergeFacts: () => intentBrief.renderAfterMergeFacts("QL-12", { siblings: ["QL-14"], waitsFor: ["QL-13"] }),
    renderRigorSection: () => (["quick", "standard", "reviewed"] as const).map(intentBrief.renderRigorSection),
    renderFiledAtLine: () => intentBrief.renderFiledAtLine(Date.UTC(2026, 0, 5, 9, 30), "Asia/Tokyo"),
    renderOperationShapeSection: () => [true, false].map(intentBrief.renderOperationShapeSection),
    renderPicturesSection: () =>
      intentBrief.renderPicturesSection({ riding: [{ name: "timer.png" }], more: [{ name: "menu.png", path: "/tmp/menu.png" }], missing: 1 }),
    answerMarkWords: () => intentBrief.answerMarkWords("commands"),
    renderAnswerShapeSection: () => [intentBrief.renderAnswerShapeSection(true), intentBrief.renderAnswerShapeSection(false, "retrieval")],
    unsafeDataReaderWords: () => intentBrief.unsafeDataReaderWords(),
    retrievalBoundaryWords: () => intentBrief.retrievalBoundaryWords("tools"),
    renderResultShapeSection: () => intentBrief.renderResultShapeSection({ type: "object" }),
    renderProgramsWithheldLine: () => (["personal", "off"] as const).map(intentBrief.renderProgramsWithheldLine),
    renderProgramPartSection: () => intentBrief.renderProgramPartSection({ key: "QL-20", title: "Timer program" }),
    renderBranchFromLine: () => intentBrief.renderBranchFromLine({ key: "QL-12", title: "Add a quiz timer", ref: "abc1234" }),
    renderMergeFromLine: () =>
      intentBrief.renderMergeFromLine(
        [{ key: "QL-12", title: "Add a quiz timer", ref: "abc1234" }],
        [{ key: "QL-13", title: "Style the timer", why: "dropped" }],
        "part",
      ),
    renderBranchFromCarriedLine: () =>
      intentBrief.renderBranchFromCarriedLine({ key: "QL-12", title: "Add a quiz timer", ref: "abc1234", carried: "def5678" }),
    renderBuiltOnLine: () =>
      intentBrief.renderBuiltOnLine({ key: "QL-12", title: "Add a quiz timer", branch: "crew/ql-12", head: "abc1234" }),
    codeElsewhereLine: () => intentBrief.codeElsewhereLine({ repository: "QuizLab Docs", change: { kind: "pull request", label: "#4" }, merged: false }),
    renderBasisSection: () =>
      (["basis", "origin", "replacement"] as const).map((source) =>
        intentBrief.renderBasisSection({ key: "QL-12", title: "Add a quiz timer", outcome: "Planned the timer." }, source),
      ),
    renderReviewedPlanSection: () =>
      intentBrief.renderReviewedPlanSection("QL-13", { key: "QL-12", title: "Plan a quiz timer", choice: "Approve" }),
    renderAnswerBasisSection: () =>
      intentBrief.renderAnswerBasisSection({ key: "QL-12", title: "Plan a quiz timer", answers: ["Length: 30 s"] }),
    renderFolderRepairBrief: () =>
      intentBrief.renderFolderRepairBrief({
        project: "QuizLab",
        folder: "/Users/me/QuizLab",
        cause: "dirty",
        branch: "main",
        after: "QL-12",
      }),
    renderPullRepairBrief: () =>
      intentBrief.renderPullRepairBrief({
        project: "QuizLab",
        folder: "/Users/me/QuizLab",
        pull: { number: 7, label: "#7", branch: "crew/ql-11" },
        after: "QL-11",
        after_id: "task-11",
      }),
    pushConditionLine: () => reviewBrief.pushConditionLine(undefined),
    outgrownPlanRules: () => reviewBrief.outgrownPlanRules(),
    renderRepairAssessmentBrief: () =>
      reviewBrief.renderRepairAssessmentBrief({
        builderTitle: "Add a quiz timer",
        change: "#7",
        approvedHead: "abc1234",
        fromHead: "abc1234",
        toHead: "def5678",
        newBase: "0a1b2c3",
        paths: { approved: ["src/quiz/timer.ts"], repaired: ["src/quiz/timer.ts", "src/quiz/menu.ts"] },
        evidence: "The suite passed at def5678.",
        validation: "none planned",
      }),
  };

  for (const [name, render] of Object.entries(RENDERS)) {
    it(`${name} words a crewmate's text`, () => {
      for (const [mode, inMode] of Object.entries(MODES)) {
        const rendered = inMode(render);
        const texts = typeof rendered === "string" ? [rendered] : rendered;
        expect(texts.length, mode).toBeGreaterThan(0);
        for (const text of texts) {
          expect(text.trim(), mode).not.toBe("");
          expectNoSourceName(text);
        }
      }
    });
  }
});
