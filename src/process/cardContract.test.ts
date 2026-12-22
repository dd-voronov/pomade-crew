// The ported card contract as its readers are served it: every exported text, in each words mode
// and for each reader, carries Crew's names and none of Infinitary's.

import { describe, expect, it } from "vitest";

import {
  keepAppToolMentions,
  renderKeptAppToolMentions,
  withAppToolWords,
  withSeatWords,
} from "./ported/core/axi/appToolWords.ts";
import * as contract from "./ported/core/prompts/cardContract.ts";

const MODES = [undefined, "tools", "commands"] as const;

/** Each way a caller sets the words a text names tools in. */
const CONTEXTS: Record<string, <T>(work: () => T) => T> = {
  unset: (work) => work(),
  tools: (work) => withAppToolWords("tools", work),
  commands: (work) => withAppToolWords("commands", work),
  "first mate on commands": (work) => withSeatWords(() => true, work),
  kept: (work) => keepAppToolMentions(work),
};

/** Every text the module exports, rendered every way a caller can render it. */
function renderedTexts(): { name: string; text: string }[] {
  const texts: { name: string; text: string }[] = [];
  const collect = (name: string, value: unknown): void => {
    if (typeof value === "string") texts.push({ name, text: value });
    else if (Array.isArray(value)) value.forEach((item, index) => collect(`${name}[${index}]`, item));
    else if (typeof value === "object" && value !== null) {
      for (const [key, item] of Object.entries(value)) collect(`${name}.${key}`, item);
    }
  };
  for (const [name, value] of Object.entries(contract)) {
    if (typeof value !== "function") {
      collect(name, value);
      continue;
    }
    const render = value as (mode?: "tools" | "commands") => unknown;
    for (const [context, run] of Object.entries(CONTEXTS)) {
      for (const mode of MODES) {
        const rendered = run(() => render(mode));
        collect(`${name}(${mode ?? ""}) ${context}`, rendered);
        if (context === "kept" && typeof rendered === "string") {
          collect(`${name}(${mode ?? ""}) kept, read in commands`, renderKeptAppToolMentions(rendered, "commands"));
        }
      }
    }
  }
  return texts;
}

/** What each reader is served of the contract. */
const BY_READER = {
  firstmate: [contract.FIRSTMATE_CARD_AUTHORING, contract.FIRSTMATE_HANDOFF, contract.FIRSTMATE_EMIT_CARD_DESCRIPTION],
  crewmate: [contract.CREWMATE_CARD_AUTHORING, contract.CREWMATE_HANDOFF, contract.CREWMATE_EMIT_CARD_DESCRIPTION],
  answer: [contract.ANSWER_CARD_AUTHORING, contract.ANSWER_HANDOFF],
  basis: [contract.BASIS_HANDOFF],
  plans: [contract.FIRSTMATE_PLANS_GUIDE],
  tradeoffs: [contract.FIRSTMATE_TRADEOFFS_GUIDE],
  questions: [contract.FIRSTMATE_QUESTIONS_GUIDE],
  figures: [contract.FIRSTMATE_FIGURES_GUIDE],
  "outside-actions": [contract.FIRSTMATE_OUTSIDE_ACTIONS_GUIDE],
};

describe("the ported card contract", () => {
  it("serves each reader its own text", () => {
    for (const [reader, texts] of Object.entries(BY_READER)) {
      for (const text of texts) expect(text.length, reader).toBeGreaterThan(100);
    }
    expect(contract.CREWMATE_CARD_AUTHORING).not.toBe(contract.FIRSTMATE_CARD_AUTHORING);
  });

  it("names no Infinitary and no infinitary- command in any text, for any reader or words mode", () => {
    const texts = renderedTexts();
    expect(texts.length).toBeGreaterThan(300);
    const leaks = texts.filter(({ text }) => /Infinitary|infinitary-/i.test(text)).map(({ name }) => name);
    expect(leaks).toEqual([]);
  });

  it("carries Crew's words where Infinitary's stood", () => {
    expect(contract.CARD_PARAMS.actions).toContain("such as integrations and inbox for the Crew command switch");
    expect(contract.ANSWER_CARD_AUTHORING).toContain("for Crew, the design system above");
    expect(contract.cardMechanics("commands")).toContain("pomade-crew-card close");
    expect(contract.cardReply("commands")).toContain("pomade-crew-card emit with SAME id");
    expect(contract.cardMechanics("tools")).toContain("an obsolete one closes with close_card.");
  });
});
