// What stands in the popup beside a card. The screen owns the place: the head, the stack, the sizes. What fills it, a
// live terminal or a file, comes from here, one element an item.

import type { ReactElement, ReactNode } from "react";

import styles from "./beside.module.css";
import type { BesideItem } from "./popups";

/** Draws an item under its head, at the full size of the place; it is taken away when the item is rolled up or closed. */
export type BesideFill = (item: BesideItem) => ReactNode;

const NOT_HERE: Record<BesideItem["kind"], { title: string; words: string }> = {
  terminal: { title: "The terminal cannot be shown here yet", words: "“Open in project” goes to it in its own tab." },
  file: { title: "The file cannot be shown here yet", words: "“Open in project” opens it in a tab." },
};

/** Until Pomade can put its terminals and files into an app's frame. */
export const fillBeside: BesideFill = ({ kind }): ReactElement => (
  <div className={styles.notHere}>
    <b>{NOT_HERE[kind].title}</b>
    <span>{NOT_HERE[kind].words}</span>
  </div>
);
