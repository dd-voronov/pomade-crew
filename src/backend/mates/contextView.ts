// What a Group Leader's conversation has read of its facts, section by section: its first context carries every one
// whole, a later one only what is not as it read it last. The form is Infinitary's (upstream
// `src/core/orchestrator/contextDelivery.ts`), whose words say how to read it.

import { createHash } from "node:crypto";

import { DELIVERY_CHANGES, DELIVERY_COMPLETE } from "../../process/ported/core/orchestrator/contextDelivery.ts";

/** One value, undefined while there is none, or rows by a lasting id. */
export type Section = { whole: unknown } | { rows: readonly { id: string; value: unknown }[] };
export type Sections = Readonly<Record<string, Section>>;

/** A digest of each section, or of each of its rows, as the conversation read them. */
export type View = Record<string, string | Record<string, string>>;

const digestOf = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

/** What to tell a conversation that has read `before`, undefined for one that has read nothing, and what it knows then. */
export function changesSince(before: View | undefined, sections: Sections): { told: Record<string, unknown>; view: View } {
  const told: Record<string, unknown> = { delivery: before ? DELIVERY_CHANGES : DELIVERY_COMPLETE };
  const view: View = {};
  const gone: string[] = [];
  for (const [name, section] of Object.entries(sections)) {
    const was = before?.[name];
    if ("whole" in section) {
      if (section.whole === undefined) {
        if (typeof was === "string") gone.push(name);
        continue;
      }
      const digest = digestOf(section.whole);
      view[name] = digest;
      if (was !== digest) told[name] = section.whole;
      continue;
    }
    const known = typeof was === "object" ? was : {};
    const rows = Object.fromEntries(section.rows.map(({ id, value }) => [id, digestOf(value)]));
    view[name] = rows;
    const changed = section.rows.filter(({ id }) => known[id] !== rows[id]).map(({ value }) => value);
    const removed = Object.keys(known).filter((id) => !Object.hasOwn(rows, id));
    if (!before) {
      if (changed.length > 0) told[name] = changed;
    } else if (changed.length > 0 || removed.length > 0) {
      told[name] = { ...(changed.length > 0 ? { changed } : {}), ...(removed.length > 0 ? { removed } : {}) };
    }
  }
  if (gone.length > 0) told.removed_sections = gone;
  return { told, view };
}
