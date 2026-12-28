// How the card's questions stood when a message was sent, in words: each question as the body asks it, and its answer.

import type { CardAnswer } from "pomade-kit/cards";

export type PickWords = { question: string; answer: string; isDefault: boolean };

const wordsOf = (node: Element | null | undefined): string => (node?.textContent ?? "").replace(/\s+/g, " ").trim();

/** By name, what the body asks; null for a value the card brings along, which asks nothing. */
export function questionsOf(body: string): ReadonlyMap<string, string | null> {
  const found = new Map<string, string | null>();
  // A document that is only parsed runs and loads nothing.
  for (const control of new DOMParser().parseFromString(body, "text/html").querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[name], select[name], textarea[name]")) {
    if (found.get(control.name)) continue;
    const isOption = control.type === "radio" || control.type === "checkbox";
    const asked = wordsOf(control.closest("fieldset")?.querySelector(":scope > legend")) || (isOption ? "" : [...(control.labels ?? [])].map((label) => labelWords(label)).join(" ").trim());
    found.set(control.name, control.type === "hidden" ? null : asked);
  }
  return found;
}

/** A label may hold its control, whose options are not its words. */
function labelWords(label: HTMLLabelElement): string {
  const copy = label.cloneNode(true) as Element;
  for (const control of copy.querySelectorAll("select, textarea")) control.remove();
  return wordsOf(copy);
}

/** A question that is no longer in the body goes by its name. */
export const picksOf = (answers: readonly CardAnswer[], questions: ReadonlyMap<string, string | null>): PickWords[] =>
  answers.flatMap(({ name, values, labels = [], written = "", skipped }) => {
    const asked = questions.get(name);
    const answer = [...values.map((value, at) => labels[at] || value), written].filter((each) => each !== "").join(", ");
    return asked === null || answer === "" ? [] : [{ question: asked || name, answer, isDefault: skipped === true }];
  });
