// Crew's stand-in for upstream `src/core/session/tools.ts`, the tool spec both of Infinitary's
// model runtimes serve from. The ported tool data reads only its two schema builders; the declaring
// calls and the code that binds and runs a tool are not ported.

import type { StoryShape } from "../../shared/changePresentation.ts";
import type { TUnsafe } from "../../typebox.ts";

/** A parameter that takes one of a fixed set of words: a string with an `enum`, as upstream writes it. */
export function stringEnum<const T extends readonly string[]>(values: T, options?: { description?: string }): TUnsafe<T[number]> {
  return { type: "string", enum: [...values], ...(options?.description !== undefined ? { description: options.description } : {}) };
}

/**
 * A parameter whose shape a zod schema owns upstream. Crew holds no such schema
 * (`shared/changePresentation.ts`), so the parameter holds its description and names the shape it
 * stands for under `shapeOf`.
 */
export function zodParameter<T>(schema: StoryShape, options?: { description?: string; dropPatterns?: boolean }): TUnsafe<T> {
  return { shapeOf: schema.shapeOf, ...(options?.description !== undefined ? { description: options.description } : {}) };
}
