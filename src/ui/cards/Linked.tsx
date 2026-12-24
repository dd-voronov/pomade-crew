// A card's plain text, its title or a line of its thread, with its code and with the names of files as links.

import { Fragment, type ReactElement } from "react";

import type { CardFileLink } from "../../cards/api";
import { type Run, runsOf } from "../../cards/codeMarks";
import { linkHint } from "../../cards/fileNames";
import code from "../core/CodeText.module.css";
import type { Point } from "./CardBody";
import styles from "./Linked.module.css";

/** `link` is its number in the card's list, `at` a point under the name; `apart`: pressed with Cmd. */
export type OnOpenFile = (link: number, at: Point, apart: boolean) => void;

export function Linked({ text, links, onOpenFile }: { text: string; links: readonly CardFileLink[]; onOpenFile: OnOpenFile }): ReactElement {
  const drawn = ({ text: words, link }: Run["pieces"][number], index: number) => {
    const found = link === undefined ? undefined : links[link];
    if (link === undefined || !found) return words;
    return (
      <a
        key={index}
        href="#"
        className={styles.file}
        title={linkHint(found)}
        onClick={(event) => {
          event.preventDefault();
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          onOpenFile(link, { x: left, y: bottom }, event.metaKey || event.ctrlKey);
        }}
      >
        {words}
      </a>
    );
  };
  return (
    <>
      {runsOf(text, links).map((run, index) =>
        run.code ? (
          <code key={index} className={code.code}>
            {run.pieces.map(drawn)}
          </code>
        ) : (
          <Fragment key={index}>{run.pieces.map(drawn)}</Fragment>
        ),
      )}
    </>
  );
}
