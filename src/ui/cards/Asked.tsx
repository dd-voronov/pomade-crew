// The line under a card's title: what the user asked for, or did, that its work came from. A press unfolds it.

import { type ReactElement, useState } from "react";

import { CaretIcon } from "../core/icons";
import { fullTime, shortTime } from "../core/time";
import styles from "./Asked.module.css";
import { askedWords, type CardAsked } from "./askedWords";

export function Asked({ asked, now }: { asked: CardAsked; now: number }): ReactElement {
  const [open, setOpen] = useState(false);
  const { lead, words, more } = askedWords(asked);
  return (
    <button
      type="button"
      className={styles.asked}
      aria-expanded={open}
      title={open ? "Fold it" : "Show all of it"}
      onClick={() => {
        // The click that ends the selecting of words folds nothing.
        if (getSelection()?.isCollapsed !== false) setOpen(!open);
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
