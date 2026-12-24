// What an agent is told once of standing directions that ended or changed. The engine's twin,
// `engine/src/core/knowledge/endedDirections.ts`, says the same, which a test holds.

/** A standing direction as a conversation was told it last. */
export type HeldDirection = { id: string; text: string; scopeName: string };

/**
 * What a conversation is told once of the directions it was told that hold no
 * more. The list it gets with this shows only what holds now, while its older
 * messages still have the old words, which a model goes on keeping to.
 * Undefined when every one still holds, and for a conversation that was told none.
 */
export function endedDirections(told: readonly HeldDirection[] | undefined, now: readonly HeldDirection[] | undefined): string | undefined {
  if (!told || !now) return undefined;
  const lines = told.flatMap((was) => {
    // One written anew in the same words, for the same place or another, is no other direction.
    const is = now.find(({ id }) => id === was.id) ?? now.find(({ text }) => text === was.text);
    if (!is) return [`- taken back: ${JSON.stringify(was.text)}`];
    if (is.text !== was.text) return [`- changed: ${JSON.stringify(was.text)} is now ${JSON.stringify(is.text)}`];
    return is.scopeName === was.scopeName ? [] : [`- ${JSON.stringify(was.text)} was for ${was.scopeName} and is now for ${is.scopeName}`];
  });
  if (lines.length === 0) return undefined;
  return [
    "Standing directions you were told before have ended or changed. From now on their old words hold no more, wherever this conversation still has them, in a message, a card, a task or a summary: do not act on them and do not name them as a reason. The list after these lines is what holds.",
    ...lines,
  ].join("\n");
}
