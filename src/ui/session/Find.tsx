// ⌘F in a session: every match is marked, and Enter goes to the next one up or down. While it is there all lines are drawn.

import { type KeyboardEvent, type ReactElement, type RefObject, useEffect, useRef, useState } from "react";

import styles from "./Session.module.css";

const ALL = "session-found";
const HERE = "session-found-here";

/** Each place in the lines under `root` where the words are, in reading order, whatever their case. */
export function matchesIn(root: Node, words: string): Range[] {
  const sought = words.toLowerCase();
  const found: Range[] = [];
  if (sought === "") return found;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = (node.textContent ?? "").toLowerCase();
    for (let at = text.indexOf(sought); at >= 0; at = text.indexOf(sought, at + sought.length)) {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + sought.length);
      found.push(range);
    }
  }
  return found;
}

export type FindProps = {
  log: RefObject<HTMLElement | null>;
  /** Changes with the lines, whose places are then looked for again. */
  version: unknown;
  onClose: () => void;
};

export function Find({ log, version, onClose }: FindProps): ReactElement {
  const [words, setWords] = useState("");
  /** Counted from the last match, where the reader is at first. */
  const [back, setBack] = useState(0);
  const [count, setCount] = useState(0);
  const shown = useRef("");
  const at = count === 0 ? -1 : count - 1 - back;

  useEffect(() => {
    const box = log.current;
    if (!box) return;
    const found = matchesIn(box, words);
    setCount(found.length);
    const here = found[found.length - 1 - back];
    CSS.highlights.set(ALL, new Highlight(...found.filter((each) => each !== here)));
    CSS.highlights.set(HERE, here ? new Highlight(here) : new Highlight());
    // Another match comes into sight; new lines alone move nothing.
    const name = `${words}/${back}`;
    if (!here || shown.current === name) return;
    shown.current = name;
    const [place, line] = [box.getBoundingClientRect(), here.getBoundingClientRect()];
    if (line.top < place.top + 48 || line.bottom > place.bottom) box.scrollTop += line.top - place.top - place.height / 2;
  }, [log, words, back, version]);
  useEffect(
    () => () => {
      CSS.highlights.delete(ALL);
      CSS.highlights.delete(HERE);
    },
    [],
  );

  const step = (by: 1 | -1) => count > 0 && setBack((back - by + count) % count);
  return (
    <div
      className={styles.find}
      role="search"
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        // It closes this alone, and not the popup.
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <input
        ref={(input) => input?.focus()}
        type="text"
        aria-label="Find in this session"
        placeholder="Find"
        spellCheck={false}
        value={words}
        onChange={({ target }) => {
          setWords(target.value);
          setBack(0);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          step(event.shiftKey ? 1 : -1);
        }}
      />
      <span className={styles.findCount} role="status">
        {words === "" ? "" : count === 0 ? "None" : `${(at + 1).toLocaleString("en-US")} of ${count.toLocaleString("en-US")}`}
      </span>
      <button type="button" title="Previous match (↩)" aria-label="Previous match" data-in-a-row="" disabled={count === 0} onClick={() => step(-1)}>
        ↑
      </button>
      <button type="button" title="Next match (⇧↩)" aria-label="Next match" data-in-a-row="" disabled={count === 0} onClick={() => step(1)}>
        ↓
      </button>
      <button type="button" title="Close (Esc)" aria-label="Close find" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
