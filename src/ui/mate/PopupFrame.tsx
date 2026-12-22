// A popup of the first mate's screen that is no card: its head with what it is, its buttons and its foot.

import type { ReactElement, ReactNode } from "react";

import { KindTag } from "../core/Chip";
import styles from "./PopupFrame.module.css";

export type PopupFrameProps = {
  /** What it holds, in a word: "Task". */
  tag: string;
  name: string;
  /** The whole name, when `name` is a short one. */
  hint?: string;
  /** Between the name and the popup's own buttons. */
  actions?: ReactNode;
  tools: ReactNode;
  foot?: ReactNode;
  /** The most it widens to; without it as wide as its place. */
  width?: number | undefined;
  /** It covers the other popup. */
  whole?: boolean;
  children: ReactNode;
};

export function PopupFrame({ tag, name, hint, actions, tools, foot, width, whole = false, children }: PopupFrameProps): ReactElement {
  return (
    <section className={styles.popup} data-popup="" data-whole={whole || undefined} aria-label={`${tag}: ${name}`} style={{ maxWidth: width }}>
      <header className={styles.head}>
        <KindTag>{tag}</KindTag>
        <span className={styles.name} title={hint}>
          {name}
        </span>
        {actions}
        {tools}
      </header>
      {children}
      {foot !== undefined && <footer className={styles.foot}>{foot}</footer>}
    </section>
  );
}

/** The two buttons every popup's head ends in. */
export function PopupTools({ whole, onWhole, close, onClose }: { whole: boolean; onWhole: () => void; close: "Put aside" | "Close"; onClose: () => void }): ReactElement {
  const size = whole ? "Back to its place" : "Whole area";
  return (
    <>
      <button type="button" className={styles.tool} aria-label={size} title={size} onClick={onWhole}>
        ⤢
      </button>
      <button type="button" className={styles.tool} aria-label={close} title={close} onClick={onClose}>
        {close === "Close" ? "×" : "–"}
      </button>
    </>
  );
}
