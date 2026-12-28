// The line under a card's title: what the user asked for, or did, that its work came from. A press unfolds it.

import { type ReactElement, useState } from "react";

import { CaretIcon } from "../core/icons";
import { fullTime, shortTime } from "../core/time";
import styles from "./Asked.module.css";
import { askedWords, type CardAsked } from "./askedWords";

/** `sought`: the words the user looks for in the card; "" for none. It unfolds where they are in it. */
export function Asked({ asked, now, sought }: { asked: CardAsked; now: number; sought: string }): ReactElement {
  const [opened, setOpened] = useState(false);
  const { lead, words, more } = askedWords(asked);
  const open = opened || (sought.trim() !== "" && `${words} ${more}`.toLowerCase().includes(sought.toLowerCase()));
  return (
    <button
      type="button"
      className={styles.asked}
      aria-expanded={open}
      title={open ? "Fold it" : "Show all of it"}
      onClick={() => {
        // The click that ends the selecting of words folds nothing.
        if (getSelection()?.isCollapsed !== false) setOpened(!open);
      }}
    >
      <CaretIcon />
      <b>{lead}</b>
      <time title={fullTime(asked.at)}>{shortTime(asked.at, now)}</time>
      <span>
        {words}
        {open && more !== "" && <small>{more}</small>}
      </span>
    </button>
  );
}
