import * as m from "../../local/shared/i18n/messages.generated.ts";

import type { NotePlace as CrewNotePlace } from "../../local/shared/cardNotes.ts";
export type NotePlace = CrewNotePlace;
import type { PlaceBox as CrewPlaceBox } from "../../local/shared/cardNotes.ts";
export type PlaceBox = CrewPlaceBox;
import type { NotePage as CrewNotePage } from "../../local/shared/cardNotes.ts";
export type NotePage = CrewNotePage;

import type { NoteWhere as CrewNoteWhere } from "../../local/shared/cardNotes.ts";
export type NoteWhere = CrewNoteWhere;

import type { CardNote as CrewCardNote } from "../../local/shared/cardNotes.ts";
export type CardNote = CrewCardNote;
export const EMPTY_NOTE = m.cardNoteEmpty();

/**
 * Each note's mark number, or undefined for a note with no place: marks are numbered in the
 * order queued, and the marked picture a reply carries draws the same numbers.
 */
export function markNumbers(notes: readonly CardNote[]): (number | undefined)[] {
  let next = 0;
  return notes.map((note) => (note.place ? ++next : undefined));
}


export function placeBounds(place: NotePlace): PlaceBox {
  const points = [
    ...(place.box
      ? [
          { x: place.box.x, y: place.box.y },
          { x: place.box.x + place.box.width, y: place.box.y + place.box.height },
        ]
      : []),
    ...(place.lines ?? []).flat(),
  ];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** A place as the crew reads it: English, since the words are served to a model. */
export function placeWords(place: NotePlace, mark: number | undefined): string {
  // i18n-exempt: served to a model
  const which = place.picture === undefined ? "" : `, picture ${place.picture} of its part`;
  // i18n-exempt: served to a model
  const within = `in the ${place.width}×${place.height} picture${which}`;
  const box = place.box;
  const lines = place.lines?.length ?? 0;
  // i18n-exempt: served to a model
  const drawn =
    lines > 0
      ? (({ x, y, width, height }) =>
          `${lines === 1 ? "a line" : `${lines} lines`} drawn within ${x},${y} ${width}×${height}`)(
          placeBounds({ ...place, box: undefined }),
        )
      : "";
  // i18n-exempt: served to a model
  const boxed = !box
    ? ""
    : box.width === 0 && box.height === 0
      ? `spot at ${box.x},${box.y}`
      : `box ${box.x},${box.y} ${box.width}×${box.height}`;
  // i18n-exempt: served to a model
  return `${mark === undefined ? "" : `mark ${mark}, `}${[boxed, drawn].filter(Boolean).join(" and ")} ${within}`;
}

/** What a page note names besides its place: the page's address, and what its outline reads under the mark. */
function pageWords(page: NotePage): { address: string; under: string } {
  return {
    address: page.url ? ` (${page.url})` : "",
    under: page.under
      ? `, on ${page.under.role}${page.under.name ? ` ${JSON.stringify(page.under.name)}` : ""}`
      : "",
  };
}

export function pointedAtLines(notes: readonly CardNote[]): string[] {
  if (!notes.length) return [];
  const marks = markNumbers(notes);
  return [
    "Pointed at:",
    ...notes.map((note, index) => {
      const page = note.page ? pageWords(note.page) : undefined;
      const span = note.span
        ? ` (characters ${note.span.start}–${note.span.end}${note.span.endPart !== undefined ? `, ending in the part at body offset ${note.span.endPart}` : ""})`
        : "";
      const place = note.place ? `, ${placeWords(note.place, marks[index])}` : "";
      // i18n-exempt: served only to a model
      const where = page
        ? page.under
        : `, body line ${note.line}${note.where ? whereWords(note.where) : ""}`;
      // i18n-exempt: served only to a model
      const comment = note.comment
        ? `, the captain wrote: ${JSON.stringify(note.comment)}`
        : `: ${EMPTY_NOTE}`;
      return `- ${note.kind} ${JSON.stringify(note.excerpt)}${page?.address ?? ""}${span}${place}${where}${comment}`;
    }),
    ...(marks.some((mark) => mark !== undefined) ? [MARKED_PICTURES_LINE] : []),
  ];
}

/** A note's place in words, after its body line: served to a model, so English. */
function whereWords(where: NoteWhere): string {
  if (!where.found)
    // i18n-exempt: served to a model
    return where.why === "gone"
      ? ", place not found: its part is not in the card as the captain answered it"
      : ", place not found: those characters no longer hold the quoted words in the card as the captain answered it";
  // i18n-exempt: served to a model
  return [
    where.line ? `, in ${JSON.stringify(where.line)}` : "",
    where.question ? `, under question ${JSON.stringify(where.question)}` : "",
    where.heading ? `, under heading ${JSON.stringify(where.heading)}` : "",
    where.row
      ? `, in the row for ${where.row.task} ${JSON.stringify(where.row.title)} (card ${where.row.card})`
      : "",
  ].join("");
}

/**
 * What follows the notes when any has a place: where the crew sees the marks. A note that
 * reached the sending window through the card's draft rides without its picture, so the line
 * also says what to go by then. Served to a model, so English.
 */
// i18n-exempt: served to a model
export const MARKED_PICTURES_LINE =
  "Each numbered mark is drawn on a marked picture attached to this message, one per marked picture or page. If no marked picture is attached, go by the place each line gives.";

