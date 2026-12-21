import { z } from "../../local/zod.ts";

/**
 * An offering: one model as one provider serves it. Decision C stands -
 * the same model id on two providers is two offerings, keyed provider/id.
 */
export function offeringKey(model: { provider: string; id: string }): string {
  return `${model.provider}/${model.id}`;
}

/**
 * Whether a model a person named (`override_model_id`) is this offering: its
 * whole provider/id key, or its own id. A model's own id may itself hold a
 * slash (a custom connection keeps its server's ids, such as
 * claude/claude-haiku-5-5), so a slash never means the name is a key.
 */
export function namesOffering(name: string, ref: { provider: string; id: string }): boolean {
  return offeringKey(ref) === name || ref.id === name;
}


export function parseOfferingKey(key: string): { provider: string; id: string } {
  const slash = key.indexOf("/");
  if (slash <= 0 || slash === key.length - 1) return { provider: "", id: key };
  return { provider: key.slice(0, slash), id: key.slice(slash + 1) };
}


export const reasoningChoiceSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);
