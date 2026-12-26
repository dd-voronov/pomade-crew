// The words of one direction in the Directions popup, changed where they stand: by a double-click or the pencil beside
// them. Enter or a press elsewhere saves, Esc puts back what was there, and so does a text that is left empty.

import { type KeyboardEvent, type ReactElement, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import type { Direction } from "../../directions/api";
import { oneLine } from "../../directions/document";
import { PencilIcon, ToPartIcon } from "../core/icons";
import { type Place, placeWords } from "./directions";
import styles from "./DirectionsCard.module.css";

/** `refused`: the field stays open with the Owner's words. */
export type SaveEnd = "saved" | "refused" | "gone";

/**
 * `open` has the field, `saving` waits for the backend and `saved` for the list to follow; both show the Owner's words as
 * the line's.
 */
type Edit = { step: "open" | "saving" | "saved"; draft: string; caret?: number };

export type LineEdit = {
  edit: Edit | undefined;
  /** `caret` is where the keyboard goes in the text. */
  open: (caret: number) => void;
  type: (draft: string) => void;
  /** `byKey`: the keyboard comes back to the line. */
  finish: (how: "save" | "leave", byKey: boolean) => void;
};

export type LineEnds = {
  /** The list keeps the line as it is shown, from `onOpen` on. */
  isHeld: boolean;
  onOpen: () => void;
  /** After `saved` it is held until the list has the new words. */
  onClose: (how: "left" | "saved", byKey: boolean) => void;
  onSave: (words: string, byKey: boolean) => Promise<SaveEnd>;
};

export function useLineEdit(line: Direction, { isHeld, onOpen, onClose, onSave }: LineEnds): LineEdit {
  const [last, setEdit] = useState<Edit>();
  const edit = last?.step === "saved" && !isHeld ? undefined : last;
  const finish = (how: "save" | "leave", byKey: boolean) => {
    if (edit?.step !== "open") return;
    const words = oneLine(edit.draft);
    if (how === "leave" || words === "" || words === line.text) {
      setEdit(undefined);
      return onClose("left", byKey);
    }
    setEdit({ step: "saving", draft: words });
    void onSave(words, byKey).then((end) => {
      // Without a caret the keyboard is left where it has gone to.
      setEdit(end === "refused" ? { step: "open", draft: words, ...(byKey ? { caret: words.length } : {}) } : end === "saved" ? { step: "saved", draft: words } : undefined);
      if (end !== "refused") onClose(end === "saved" ? "saved" : "left", false);
    });
  };
  // A popup that goes away with the field open was left for something else.
  const leave = useRef<() => void>(undefined);
  useEffect(() => {
    leave.current = () => finish("save", false);
  });
  useEffect(() => () => leave.current?.(), []);
  return {
    edit,
    open(caret) {
      if (edit) return;
      setEdit({ step: "open", draft: line.text, caret });
      onOpen();
    },
    type: (draft) => setEdit((now) => (now?.step === "open" ? { step: "open", draft } : now)),
    finish,
  };
}

/** The words, or the field in their very place. */
export function LineWords({ line, edit, open, type, finish }: LineEdit & { line: Direction }): ReactElement {
  const isOpen = edit?.step === "open";
  return (
    <div
      className={styles.words}
      data-open={isOpen || undefined}
      onDoubleClick={({ currentTarget }) => {
        // At the end of the word that was pressed.
        const { focusNode, anchorOffset = 0, focusOffset = 0 } = getSelection() ?? {};
        open(focusNode?.nodeType === Node.TEXT_NODE && currentTarget.contains(focusNode) ? Math.max(anchorOffset, focusOffset) : line.text.length);
      }}
    >
      {/* Under the field it stays and gives it its size, with the same breaks. */}
      <span>{edit?.draft === "" ? "\u200b" : (edit?.draft ?? line.text)}</span>
      {isOpen && <Field name={line.text} edit={edit} type={type} finish={finish} />}
    </div>
  );
}

function Field({ name, edit: { draft, caret }, type, finish }: Pick<LineEdit, "type" | "finish"> & { name: string; edit: Edit }): ReactElement {
  const field = useRef<HTMLTextAreaElement>(null);
  const first = useRef(caret);
  useLayoutEffect(() => {
    if (first.current === undefined) return;
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(first.current, first.current);
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
    event.preventDefault();
    event.stopPropagation();
    // An Enter still held from the press on the pencil saves nothing.
    if (!event.repeat) finish(event.key === "Enter" ? "save" : "leave", true);
  };
  return (
    <textarea
      ref={field}
      rows={1}
      aria-label={`Change: ${name}`}
      value={draft}
      // A direction is one line.
      onChange={({ target }) => type(target.value.replace(/\s*[\r\n]+\s*/g, " "))}
      onKeyDown={onKeyDown}
      onBlur={({ currentTarget }) => {
        // The window itself lost the keyboard, and the field gets it back with it: a half-written line is not saved for that.
        if (document.activeElement !== currentTarget) finish("save", false);
      }}
    />
  );
}

const Tool = ({ tool, name, title, onPress, children }: { tool: string; name: string; title: string; onPress: () => void; children: ReactNode }): ReactElement => (
  <button type="button" className={styles.tool} data-tool={tool} aria-label={`${title}: ${name}`} title={title} onClick={onPress}>
    {children}
  </button>
);

/** The quiet buttons at a line's right, for the pointer on it and for the keyboard. `to`: the part it can be moved to. */
export function LineTools({ line, group, to, onEdit, onMove, onDelete }: { line: Direction; group: string; to: Place | undefined; onEdit: () => void; onMove: (to: Place) => void; onDelete?: () => void }): ReactElement {
  return (
    <div className={styles.tools}>
      <Tool tool="edit" name={line.text} title="Edit" onPress={onEdit}>
        <PencilIcon />
      </Tool>
      {to && (
        <Tool tool="move" name={line.text} title={`Move to ${placeWords(to, group)}`} onPress={() => onMove(to)}>
          <ToPartIcon up={to === "everywhere"} />
        </Tool>
      )}
      {onDelete && (
        <Tool tool="delete" name={line.text} title="Delete" onPress={onDelete}>
          ×
        </Tool>
      )}
    </div>
  );
}
