// The ids and revisions of standing directions for an engine. In Crew's lists a line's id is made of its words, so a line
// that was changed is another one. An engine rests a consent on an id with its revision, so both are told here from Crew's
// record: a line keeps its id through the changes the record has, each change is one more revision, and the id of a line
// that went is never given to a later one.

import type { Heard } from "../../directions/api.ts";
import type { RecordEvent } from "../directionLists.ts";

export type Step = { op: "publish" | "revise"; text: string; why: string; at: number; heard?: Heard };
/** `steps`: the earliest first. */
export type Named = { name: string; steps: readonly Step[] };

const stepOf = (op: Step["op"], { text, why = "", at, heard }: RecordEvent): Step => ({ op, text, why, at, ...(heard ? { heard } : {}) });

/** Gives each line's name, by its id in the lists. `events`: the earliest first. */
export function directionNames(events: readonly RecordEvent[]): (id: string) => Named {
  const now = new Map<string, Named>();
  /** Lines taken from one list, perhaps on their way into the other: a replacement there names them. */
  const withdrawn = new Map<string, Named>();
  const times = new Map<string, number>();
  const seen = (id: string): void => void times.set(id, (times.get(id) ?? 0) + 1);
  /** The id itself while the record has never told of it. */
  const fresh = (id: string): Named => ({ name: times.has(id) ? `${id}-${times.get(id)}` : id, steps: [] });

  for (const event of events) {
    const { kind, id, before, asked } = event;
    const from = before?.id ?? id;
    const known = now.get(from) ?? (kind === "replaced" ? withdrawn.get(from) : undefined) ?? fresh(from);
    now.delete(from);
    withdrawn.delete(from);
    if (kind === "added") now.set(id, { name: asked ?? fresh(id).name, steps: [stepOf("publish", event)] });
    else if (kind === "replaced" || kind === "kept") now.set(id, { ...known, steps: [...known.steps, stepOf("revise", event)] });
    else if (kind === "withdrawn") withdrawn.set(id, known);
    seen(id);
    if (before && before.id !== id) seen(before.id);
  }
  return (id) => now.get(id) ?? fresh(id);
}
