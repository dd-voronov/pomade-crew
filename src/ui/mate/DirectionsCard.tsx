// A group's standing directions in the main popup, those for every group with them: the new ones to keep or dismiss, and
// under them the approved ones. A line is changed where it stands, and dragged between the part for every group and the
// group's own. With it the button that opens it.

import type { HostClient } from "pomade-kit/sdk";
import { type PointerEvent, type ReactElement, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { Direction, DirectionsAnswer } from "../../directions/api";
import { Button } from "../core/Button";
import type { Loaded } from "../core/backend";
import { type Edited, editLine, moveLine, NOT_MOVED, NOT_SAVED, type Review, review } from "./directionCalls";
import { type LineEnds, LineTools, LineWords, type SaveEnd, useLineEdit } from "./DirectionLine";
import { approvedParts, goneWords, type Held, originWords, otherPlace, type Place, stillHeld, takes, withHeld } from "./directions";
import styles from "./DirectionsCard.module.css";
import { PopupFrame } from "./PopupFrame";
import { useLineDrag } from "./useLineDrag";

/** Beside "Waiting on you", which never counts these lines. */
export function DirectionsButton({ loaded, onPress }: { loaded: Loaded<DirectionsAnswer>; onPress: () => void }): ReactElement {
  const count = loaded.status === "ready" && loaded.value.status === "ok" ? loaded.value.newCount : 0;
  return (
    <Button size="small" hint={count > 0 ? `${count} new` : undefined} onPress={onPress}>
      Directions
      {count > 0 && <span className={styles.count}>{count}</span>}
    </Button>
  );
}

export type DirectionsCardProps = {
  host: HostClient;
  groupId: string;
  group: string;
  loaded: Loaded<DirectionsAnswer>;
  tools: ReactNode;
  width: number | undefined;
  /** Says a sentence over the screen. */
  tell: (words: string) => void;
  onChanged: () => void;
};

export function DirectionsCard({ host, groupId, group, loaded, tools, width, tell, onChanged }: DirectionsCardProps): ReactElement {
  /** Why something was not done, a paragraph each. */
  const [refusal, setRefusal] = useState<readonly string[]>();
  const [everHeld, setHeld] = useState<readonly Held[]>([]);
  const act = useActs();
  const list = useRef<HTMLDivElement>(null);
  const goTo = useGoTo(list);
  const lines = loaded.status === "ready" && loaded.value.status === "ok" ? loaded.value.lines : undefined;
  const held = stillHeld(everHeld, lines);
  const latest = useRef(lines);
  useEffect(() => {
    latest.current = lines;
  });
  const seen = lines?.map(({ id }) => id) ?? [];

  const press = (how: Review, { id }: Direction) => {
    setRefusal(undefined);
    void act(id, async () => {
      const said = await review(host, how, { groupId, id });
      if (said !== undefined) setRefusal([said]);
      else if (how !== "keep") tell("Removed. The Group Leader will not suggest it again.");
      onChanged();
    });
  };
  /** Says why it was not done; gives how it ended. */
  const ended = (made: Edited, not: string, line: Direction, words?: string): SaveEnd => {
    onChanged();
    if (made.status === "done") return "saved";
    setRefusal(made.status === "refused" ? [made.why] : goneWords(not, line, made.now, group, words));
    return made.status;
  };
  const save = async (line: Direction, words: string, byKey: boolean): Promise<SaveEnd> => {
    setRefusal(undefined);
    // As the list was when the field was opened: what came since is what another hand made of it.
    const before = held.find((each) => each.line.id === line.id)?.seen ?? seen;
    const end = await act(line.id, async () => {
      const made = await editLine(host, { groupId, id: line.id, text: words, seen: [...before] });
      if (made.status === "done") goTo({ id: made.id, ...(byKey ? { tool: "edit" } : {}) });
      return ended(made, NOT_SAVED, line, words);
    });
    return end ?? "refused";
  };
  const move = (line: Direction, to: Place, byButton: boolean) => {
    setRefusal(undefined);
    void act(line.id, async () => {
      const made = await moveLine(host, { groupId, id: line.id, to, seen });
      if (made.status === "done") {
        goTo({ id: made.id, ...(byButton ? { tool: "move" } : {}) });
        if (to !== line.list) tell(to === "everywhere" ? "Moved. It is for all groups now." : `Moved. It is for ${group} only now, and no longer for the other groups.`);
      }
      ended(made, NOT_MOVED, line);
    });
  };
  const { dragged, onPointerDown } = useLineDrag(list, (line, to) => move(line, to, false));

  const shown = withHeld(lines ?? [], held);
  const fresh = shown.filter(({ isNew }) => isNew);
  const rowOf = (line: Direction): RowProps => ({
    line,
    group,
    isDragged: dragged?.line.id === line.id,
    onPointerDown: otherPlace(line) ? (event) => onPointerDown(event, line) : undefined,
    isHeld: held.some((each) => each.line.id === line.id),
    onOpen: () => setHeld((all) => [...stillHeld(all, lines).filter((each) => each.line.id !== line.id), { line, at: shown.indexOf(line), seen }]),
    onClose: (how, byKey) => {
      if (byKey) goTo({ id: line.id, tool: "edit" });
      setHeld((all) => all.flatMap((each) => (each.line.id !== line.id ? [each] : how === "saved" ? [{ ...each, until: latest.current }] : [])));
    },
    onSave: (words, byKey) => save(line, words, byKey),
    onMove: (to) => move(line, to, true),
    onReview: (how) => press(how, line),
  });
  const foot = held.some((each) => !("until" in each)) ? "Enter saves, Esc leaves it as it was." : "Double-click one to change it. To add one, tell the Group Leader.";
  return (
    <PopupFrame tag="Directions" name={`${group} and every group`} tools={tools} width={width} foot={foot}>
      {refusal !== undefined && (
        <div className={styles.refusal} role="alert">
          {refusal.map((words, at) => (
            <p key={at}>{words}</p>
          ))}
        </div>
      )}
      <div ref={list} className={styles.body} data-dragging={dragged !== undefined || undefined}>
        {loaded.status === "silent" && <p className={styles.faint}>Crew’s background part does not answer. Asking again…</p>}
        {lines?.length === 0 && held.length === 0 && <p className={styles.faint}>No directions yet.</p>}
        {fresh.length > 0 && (
          <section aria-label="New, already in use">
            <h2>New, already in use</h2>
            <ul>
              {fresh.map((line) => (
                <NewLine key={line.id} {...rowOf(line)} />
              ))}
            </ul>
          </section>
        )}
        {approvedParts(shown, group).map(({ heading, place, lines: of }) => (
          <section key={heading} aria-label={heading} data-place={place} data-takes={(place && dragged && takes(place, dragged.line)) || undefined} data-over={(place && dragged?.over === place) || undefined}>
            <h2>{heading}</h2>
            {of.length === 0 && <p className={styles.faint}>None yet.</p>}
            <ul>
              {of.map((line) => (
                <ApprovedLine key={line.id} {...rowOf(line)} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {dragged &&
        createPortal(
          <div className={styles.dragged} style={{ left: dragged.left, top: dragged.top, width: dragged.width }} aria-hidden="true">
            <span>{dragged.line.text}</span>
          </div>,
          document.body,
        )}
    </PopupFrame>
  );
}

type RowProps = LineEnds & {
  line: Direction;
  group: string;
  isDragged: boolean;
  /** Undefined for a line that stays where it is. */
  onPointerDown: ((event: PointerEvent<HTMLElement>) => void) | undefined;
  onMove: (to: Place) => void;
  onReview: (how: Review) => void;
};

function ApprovedLine({ line, group, isDragged, onPointerDown, onMove, onReview, ...ends }: RowProps): ReactElement {
  const editing = useLineEdit(line, ends);
  return (
    <li className={styles.line} data-line={line.id} data-edited={editing.edit !== undefined || undefined} data-moves={onPointerDown !== undefined || undefined} data-dragged={isDragged || undefined} onPointerDown={onPointerDown}>
      <LineWords line={line} {...editing} />
      <LineTools line={line} group={group} to={otherPlace(line)} onEdit={() => editing.open(line.text.length)} onMove={onMove} onDelete={() => onReview("delete")} />
    </li>
  );
}

function NewLine({ line, group, isDragged, onPointerDown, onMove, onReview, ...ends }: RowProps): ReactElement {
  const editing = useLineEdit(line, ends);
  return (
    <li className={styles.fresh} data-line={line.id} data-edited={editing.edit !== undefined || undefined} data-moves={onPointerDown !== undefined || undefined} data-dragged={isDragged || undefined} onPointerDown={onPointerDown}>
      <div className={styles.text}>
        <LineWords line={line} {...editing} />
        <LineTools line={line} group={group} to={otherPlace(line)} onEdit={() => editing.open(line.text.length)} onMove={onMove} />
      </div>
      {line.why !== undefined && <p className={styles.why}>{line.why}</p>}
      <div className={styles.origin}>
        <span>{originWords(line, group)}</span>
        <Button size="small" name={`Dismiss: ${line.text}`} onPress={() => onReview("dismiss")}>
          Dismiss
        </Button>
        <Button size="small" look="primary" name={`Keep: ${line.text}`} onPress={() => onReview("keep")}>
          Keep
        </Button>
      </div>
    </li>
  );
}

/** Does one thing after the other, and no second one with a line whose first is under way: a press on one line also ends the edit of another. */
function useActs(): <T>(id: string, work: () => Promise<T>) => Promise<T | undefined> {
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const underWay = useRef(new Set<string>());
  return async (id, work) => {
    if (underWay.current.has(id)) return undefined;
    underWay.current.add(id);
    const made = last.current.then(work).finally(() => underWay.current.delete(id));
    last.current = made.catch(() => undefined);
    return made;
  };
}

/** Brings a line into view once it is drawn, and the keyboard to one of its buttons when it came from there. */
function useGoTo(list: RefObject<HTMLElement | null>): (to: { id: string; tool?: string }) => void {
  const wanted = useRef<{ id: string; tool?: string }>(undefined);
  useEffect(() => {
    const { id, tool } = wanted.current ?? {};
    const line = id === undefined ? null : list.current?.querySelector(`[data-line="${id}"]:not([data-edited])`);
    if (!line) return;
    wanted.current = undefined;
    line.scrollIntoView({ block: "nearest" });
    if (tool !== undefined) line.querySelector<HTMLElement>(`[data-tool="${tool}"]`)?.focus({ preventScroll: true });
  });
  return (to) => void (wanted.current = to);
}
