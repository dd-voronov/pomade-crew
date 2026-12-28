// ⌘F in a card: each match in its title, its text and its conversation is marked, and Enter goes to the next one down.
// The text is a frame of its own, which finds and marks its matches itself (`body/bridge.ts`).

import { type KeyboardEvent, type ReactElement, type RefObject, useEffect, useRef, useState } from "react";

import { findWords } from "./body/findWords.js";
import type { CardBodyHandle } from "./CardBody";
import styles from "./FindInCard.module.css";

const ALL = "crew-found";
const HERE = "crew-found-here";
/** What of the page is looked through; the body stands between the first parts and the others. */
export const SEEK = { "data-seek": "" };

export type FindInCardProps = {
  card: RefObject<HTMLElement | null>;
  body: RefObject<CardBodyHandle | null>;
  /** Where the body stands. */
  text: RefObject<HTMLElement | null>;
  words: string;
  onWords: (words: string) => void;
  /** What the body told last. */
  found: { words: string; count: number };
  /** Changes with what the card shows, whose matches are then looked for again. */
  version: string;
  onClose: () => void;
};

export function FindInCard({ card, body, text, words, onWords, found, version, onClose }: FindInCardProps): ReactElement {
  const [here, setHere] = useState(0);
  const [places, setPlaces] = useState<{ above: Range[]; below: Range[] }>({ above: [], below: [] });
  useEffect(() => {
    const isAbove = (part: Element): boolean => text.current !== null && (part.compareDocumentPosition(text.current) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const parts = [...(card.current?.querySelectorAll("[data-seek]") ?? [])];
    const of = (above: boolean): Range[] => parts.filter((part) => isAbove(part) === above).flatMap((part) => findWords(part, words));
    setPlaces({ above: of(true), below: of(false) });
  }, [card, text, words, version]);
  useEffect(() => body.current?.find(words), [body, words]);

  const { above, below } = places;
  /** The body has said where these very words are. */
  const isKnown = found.words === words;
  const count = isKnown ? above.length + found.count + below.length : 0;
  const at = count === 0 ? 0 : here % count;
  const stood = useRef("");
  useEffect(() => {
    if (!isKnown) return;
    const one = at < above.length ? above[at] : below[at - above.length - found.count];
    CSS.highlights.set(ALL, new Highlight(...[...above, ...below].filter((each) => each !== one)));
    CSS.highlights.set(HERE, one ? new Highlight(one) : new Highlight());
    // Another match comes into sight; new lines alone move nothing.
    const name = `${words}/${at}`;
    const moves = count > 0 && stood.current !== name;
    if (moves) stood.current = name;
    body.current?.stand(one || count === 0 ? -1 : at - above.length, moves);
    if (one && moves) bringIntoSight(one);
  }, [body, words, isKnown, above, below, at, found.count, count]);
  useEffect(() => {
    const frame = body.current;
    return () => {
      for (const name of [ALL, HERE]) CSS.highlights.delete(name);
      frame?.find("");
    };
  }, [body]);

  const step = (by: 1 | -1) => count > 0 && setHere((at + by + count) % count);
  return (
    <div className={styles.find} data-find="" role="search">
      <input
        ref={takeKeys}
        type="text"
        aria-label="Find in this card"
        placeholder="Find in this card"
        spellCheck={false}
        value={words}
        onChange={({ target }) => {
          onWords(target.value);
          setHere(0);
        }}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          step(event.shiftKey ? -1 : 1);
        }}
      />
      <span role="status">{words.trim() === "" || !isKnown ? "" : count === 0 ? "None" : `${(at + 1).toLocaleString("en-US")} of ${count.toLocaleString("en-US")}`}</span>
      <button type="button" title="Previous match (⇧↩)" aria-label="Previous match" data-in-a-row="" disabled={count === 0} onClick={() => step(-1)}>
        ↑
      </button>
      <button type="button" title="Next match (↩)" aria-label="Next match" data-in-a-row="" disabled={count === 0} onClick={() => step(1)}>
        ↓
      </button>
      <button type="button" title="Close (Esc)" aria-label="Close find" onClick={onClose}>
        ×
      </button>
    </div>
  );
}

const takeKeys = (input: HTMLInputElement | null): void => input?.focus({ preventScroll: true });

/** In whichever part of the card scrolls around it. */
function bringIntoSight(place: Range): void {
  let box = place.startContainer.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  if (!box) return;
  const [room, line] = [box.getBoundingClientRect(), place.getBoundingClientRect()];
  if (line.top < room.top || line.bottom > room.bottom) box.scrollTop += line.top - room.top - room.height / 2;
}
