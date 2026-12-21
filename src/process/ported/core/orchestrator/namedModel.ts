import { namesOffering, parseOfferingKey } from "@shared/modelSlots";

/**
 * The model a task's user named (`override_model_id`) beside the model that
 * took it (FI3-444). A start never falls back to another model: it waits for
 * a computer that serves the named model (`evaluatePlacement`).
 * The Firstmate still hears which model took a started task, so it never
 * reports the named model on its own word. `took` is the record's dispatched
 * model, `provider/id`, or null when none is recorded. `served` is routing's
 * own answer when it is read: whether `took` is the offering routing
 * resolved the name to and chose (`Router.servedChoice`).
 */
export type NamedModel = { named: string; took: string | null; served?: boolean };


/**
 * Whether the model that took it is the one named: routing's answer when it
 * was read, since one name can be a whole key on one provider and an own id
 * on another; otherwise its whole `provider/model` key or its own id.
 */
function servedNamed({ named, took, served }: NamedModel): boolean {
  if (!took) return false;
  return served ?? namesOffering(named, parseOfferingKey(took));
}


/**
 * The words for it, to follow a start: `on X`, `on X: Y was not available`,
 * or that no model is recorded, so the named one is not confirmed.
 */
export function namedModelWords(model: NamedModel): string {
  if (!model.took) return `with no model recorded, so ${model.named} is not confirmed`;
  return servedNamed(model)
    ? `on ${model.took}`
    : `on ${model.took}: ${model.named} was not available`;
}
