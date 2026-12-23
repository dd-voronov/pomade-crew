// The files Crew took out of what lands, since each is a copy of a private one, and the user's way to put one back.

import { type ReactElement, useId, useState } from "react";

import type { CardLeftOut } from "../../cards/api";
import { Button } from "../core/Button";
import styles from "./LeftOut.module.css";

/** A file and the content it has: a choice about it holds for that content alone. */
export const versionOf = ({ path, hash }: Pick<CardLeftOut, "path" | "hash">): string => `${hash} ${path}`;

/** What each button does, now and `later`. */
const HINTS = {
  putBack: ["Let this file land with the merge", "Have a new version of this card with this file in it"],
  leaveOut: ["Keep this file out of the merge", "Have a new version of this card without this file"],
} as const;

const count = (n: number): string => (n === 1 ? "1 private file" : `${n} private files`);

export type LeftOutProps = {
  files: readonly CardLeftOut[];
  /** The merge is done. */
  landed: boolean;
  /** The branch follows a choice with the card's next version, and not with the press on Merge. */
  later?: boolean;
  /** Puts a file back, or leaves it out again; `off` while an answer is on its way, undefined when there is no choice. */
  onTurn: ((file: CardLeftOut) => void) | "off" | undefined;
};

export function LeftOut({ files, landed, later = false, onTurn }: LeftOutProps): ReactElement {
  const [open, setOpen] = useState(false);
  const id = useId();
  const back = files.filter((file) => file.back && !file.waits).length;
  const coming = files.filter((file) => file.back && file.waits).length;
  const going = files.filter((file) => !file.back && file.waits).length;
  const out = files.length - back - coming - going;
  const words = [
    ...(out > 0 ? [`${count(out)} ${landed ? "did" : "will"} not land`] : []),
    ...(back > 0 ? [landed ? `${back} landed on your word` : `${back} will land`] : []),
    ...(coming > 0 ? [`${coming} will be in the card’s next version`] : []),
    ...(going > 0 ? [`${going} will be out of the card’s next version`] : []),
  ].join(" · ");
  return (
    <section className={styles.leftOut} aria-label="Left out">
      <div className={styles.head}>
        <span className={styles.tag}>LEFT OUT</span>
        <span className={styles.words} role="status">
          {words}
        </span>
        <Button size="small" look="ghost" name={open ? "Show less of the files left out" : "Show the files left out"} expands={{ id, open }} onPress={() => setOpen(!open)}>
          {open ? "Show less" : "Show"}
        </Button>
      </div>
      {open && (
        <ul id={id} className={styles.list} aria-label="Files left out">
          {files.map((file) => {
            const { path, original, same, back: lands, waits } = file;
            return (
              <li key={versionOf(file)} className={styles.row}>
                <span className={styles.names}>
                  <span title={path}>{path}</span>
                  <span className={styles.from} title={original}>
                    {same ? "Same as" : "Nearly the same as"} {original}
                  </span>
                </span>
                <span className={styles.turn}>
                  {(lands || waits) && <span className={styles.lands}>{waits ? (lands ? "In the next version" : "Not in the next version") : landed ? "Landed" : "Will land"}</span>}
                  {onTurn && (
                    <Button
                      size="small"
                      name={`${lands ? "Leave out" : "Put back"} ${path}`}
                      onPress={onTurn === "off" ? undefined : () => onTurn(file)}
                      hint={HINTS[lands ? "leaveOut" : "putBack"][later ? 1 : 0]}
                    >
                      {lands ? "Leave out" : "Put back"}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
