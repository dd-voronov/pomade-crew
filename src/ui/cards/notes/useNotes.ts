// The comments the user is making on parts of an open card: comment mode, writing in the box, the ones that wait to be
// sent. What the card's frame reports of a part is cleaned and bounded before it is shown or kept.

import type { PageMark, PageMessage, SelectionPlace } from "pomade-kit/page-comments";
import { useCallback, useMemo, useState } from "react";

import { type CardNote, cleanPart, NOTES_MAX, type NotedPart } from "../../../cards/notes";
import type { UnsentNote } from "./unsent";

/** The box of a new comment: the part it is on, where that part is in the frame, and what is typed. */
export type OpenBox = { part: NotedPart; anchor: UnsentNote["anchor"]; place: SelectionPlace; frame: HTMLElement; words: string; of: "words" | "part" };

type Made = {
  notes: readonly UnsentNote[];
  box?: OpenBox | undefined;
  /** Comment mode: a click on the card, or a selection in it, opens the box. */
  commenting: boolean;
  /** The one that is being changed. */
  editing?: { id: string; words: string } | undefined;
};

/** The mark of the part whose comment is being written. */
const DRAFT_MARK = "draft";
let made = 0;
const newId = (): string => `${Date.now().toString(36)}-${++made}`;

/** What is typed in the box becomes a comment; an empty box is gone. */
const boxKept = ({ box, ...rest }: Made): Made => (box && box.words.trim() !== "" ? { ...rest, notes: [...rest.notes, { ...box.part, comment: box.words.trim(), id: newId(), anchor: box.anchor }] } : rest);
/** What is typed in the one that is being changed becomes its words; an empty field changes nothing. */
const editKept = ({ editing, ...rest }: Made): Made => {
  const comment = editing?.words.trim() ?? "";
  return comment === "" ? rest : { ...rest, notes: rest.notes.map((note) => (note.id === editing?.id ? { ...note, comment } : note)) };
};
const allKept = (old: Made): Made => editKept(boxKept(old));

export type Notes = ReturnType<typeof useNotes>;

/** `lit`: the parts of the comments that wait are lit on the card. */
export function useNotes(kept: readonly UnsentNote[], lit: boolean, onActed: (() => void) | undefined) {
  const [state, setState] = useState<Made>({ notes: kept, commenting: false });
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  /** The one the pointer is on, whose part is lit more. */
  const [pointed, setPointed] = useState<string>();
  const { notes, box, commenting, editing } = state;

  const anchor = box?.anchor;
  const marks = useMemo(
    (): PageMark[] => [
      ...(lit ? notes.map((note) => ({ id: note.id, anchor: note.anchor, look: note.id === pointed && !anchor ? ("active" as const) : ("comment" as const) })) : []),
      ...(anchor ? [{ id: DRAFT_MARK, anchor, look: "draft" as const }] : []),
    ],
    [notes, anchor, lit, pointed],
  );

  const onPage = useCallback(
    (message: PageMessage, frame: HTMLElement) => {
      const begin = (part: NotedPart, begun: Pick<OpenBox, "anchor" | "place" | "of">) => {
        onActed?.();
        setState((old) => {
          if (!old.commenting) return old;
          const next = allKept(old);
          return next.notes.length >= NOTES_MAX ? { ...next, commenting: false } : { ...next, box: { part, frame, words: "", ...begun } };
        });
      };
      switch (message.type) {
        case "selection": {
          const { selection } = message;
          if (selection) begin(cleanPart({ kind: "text", label: "", heading: selection.heading, path: "", quote: selection.text }), { anchor: selection.anchor, place: selection.place, of: "words" });
          break;
        }
        case "pick": {
          const { pick } = message;
          // An area is no part of a card.
          if (pick.kind === "block") begin(cleanPart({ kind: pick.role, label: pick.label, heading: "", path: pick.path, quote: pick.text }), { anchor: pick.anchor, place: pick.place, of: "part" });
          break;
        }
        case "moved":
        case "pick-moved": {
          const of = message.type === "moved" ? "words" : "part";
          setState((old) => (old.box?.of === of ? { ...old, box: { ...old.box, place: message.place } } : old));
          break;
        }
        case "marks":
          setGone(new Set(message.marks.flatMap(({ id, found }) => (found ? [] : [id]))));
          break;
        case "mode":
          setState((old) => (message.on ? old : { ...boxKept(old), commenting: false }));
          break;
        case "ready":
        case "click":
        case "outlines":
      }
    },
    [onActed],
  );

  return {
    notes,
    /** What is typed counts as said, in the box and in the one that is being changed. */
    all: useMemo(() => allKept(state).notes, [state]),
    marks,
    commenting,
    isFull: notes.length >= NOTES_MAX,
    comment: (on: boolean) => setState((old) => ({ ...boxKept(old), commenting: on })),
    box,
    write: (words: string) => setState((old) => (old.box ? { ...old, box: { ...old.box, words } } : old)),
    /** Closes the box; `keep`: with what is typed in it as a comment. */
    close: (keep: boolean) => setState((old) => (keep ? boxKept(old) : { ...old, box: undefined })),
    editing,
    edit: (next: Made["editing"]) => setState((old) => ({ ...(next?.id === old.editing?.id ? old : allKept(old)), editing: next })),
    /** Leaves the field as it was before the change. */
    leave: () => setState((old) => ({ ...old, editing: undefined })),
    save: () => setState(editKept),
    /** Closes the box and the field and keeps what is typed in them; answers how many comments there are then. */
    settle: () => {
      const next = allKept(state);
      setState(next);
      return next.notes.length;
    },
    remove: (id: string) => setState((old) => ({ ...old, notes: old.notes.filter((note) => note.id !== id), editing: old.editing?.id === id ? undefined : old.editing })),
    clear: () => setState({ notes: [], commenting: false }),
    gone,
    point: setPointed,
    onPage,
  };
}

/** What is sent of a comment: not where it is drawn. */
export const sentNote = ({ kind, label, heading, path, quote, comment }: UnsentNote): CardNote => ({ kind, label, heading, path, quote, comment });
