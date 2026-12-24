/**
 * What an agent was given to read, in parts that say where each came from.
 * Whoever joins a text out of several sources keeps the parts beside it;
 * nothing finds a part again by looking through the finished text.
 */

/** Where a part came from. */
export type GivenFrom =
  /** The app's own words for the role. */
  | { kind: "role" }
  | { kind: "runbooks" }
  /** A file, and the one that imports it. */
  | { kind: "file"; path: string; importedBy?: string }
  /** The group's document. */
  | { kind: "group"; path: string }
  /** What it is told of the other groups. */
  | { kind: "groups" }
  | { kind: "directions" }
  /** The task as its crewmate is given it. */
  | { kind: "brief" }
  /** The first mate's facts of its group as they stood. */
  | { kind: "state" }
  /** What the app tells of the computers and the time zone. */
  | { kind: "note" }
  /** Words of the app that only stand around a part: the next one, or with `after` the one before. */
  | { kind: "frame"; after?: true }
  /** A text whose parts could not be told apart. */
  | { kind: "whole" };

export type GivenPiece = { from: GivenFrom; text: string };

/** A text the host gives: in its parts, or whole. */
export type Given = string | readonly GivenPiece[];

export function givenText(given: Given): string {
  return typeof given === "string" ? given : given.map(({ text }) => text).join("");
}

/** `from` is what a text given whole is. */
export function givenPieces(given: Given, from: GivenFrom): GivenPiece[] {
  return typeof given === "string" ? (given ? [{ from, text: given }] : []) : [...given];
}

export const frame = (text: string, after?: true): GivenPiece => ({
  from: { kind: "frame", ...(after ? { after } : {}) },
  text,
});

/**
 * `pieces` as the parts of `text`, for a text that others added to at its
 * end (`rest` says what that is). Parts that are not how it begins are not
 * its parts, and it stands whole.
 */
export function piecesOf(
  text: string,
  pieces: readonly GivenPiece[],
  rest: GivenFrom = { kind: "whole" },
): GivenPiece[] {
  const known = givenText(pieces);
  if (!text.startsWith(known)) return text ? [{ from: { kind: "whole" }, text }] : [];
  const added = text.slice(known.length);
  return [...pieces.filter((piece) => piece.text !== ""), ...(added ? [{ from: rest, text: added }] : [])];
}

/** Sections joined by an empty line, those that follow each other from one source as one part. */
export function joinSections(sections: readonly GivenPiece[]): GivenPiece[] {
  const joined: GivenPiece[] = [];
  for (const section of sections) {
    const last = joined.at(-1);
    if (last && last.from.kind === section.from.kind && section.from.kind === "role")
      last.text += `\n\n${section.text}`;
    else joined.push(...(last ? [frame("\n\n")] : []), { ...section });
  }
  return joined;
}
