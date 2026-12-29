// A popup of the Group Leader's screen that is no card: its head with what it is, its buttons and its foot.

import type { ReactElement, ReactNode } from "react";

import { KindTag } from "../core/Chip";
import { BackIcon } from "../core/icons";
import styles from "./PopupFrame.module.css";

export type PopupFrameProps = {
  /** What it holds, in a word: "Task". */
  tag: string;
  name: string;
  /** The way back to the popup it was opened from; `to` names that one. */
  back?: { to: string; onPress: () => void } | undefined;
  /** Between the name and the popup's own buttons. */
  actions?: ReactNode;
  tools: ReactNode;
  foot?: ReactNode;
  /** Its foot takes two lines where there is little room. */
  collapses?: boolean;
  /** The most it widens to; without it as wide as its place. */
  width?: number | undefined;
  children: ReactNode;
};

export function PopupFrame({ tag, name, back, actions, tools, foot, collapses, width, children }: PopupFrameProps): ReactElement {
  return (
    <section className={styles.popup} data-popup="" data-collapses={collapses || undefined} aria-label={`${tag}: ${name}`} style={{ maxWidth: width }}>
      <header className={styles.head} data-back={back !== undefined || undefined}>
        {back && (
          <button type="button" className={styles.back} title={`Back to ${back.to}`} aria-label={`Back to ${back.to}`} onClick={back.onPress}>
            <BackIcon />
            Back
          </button>
        )}
        <KindTag>{tag}</KindTag>
        <span className={styles.name}>{name}</span>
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
