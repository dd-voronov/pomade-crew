// A card's plain text, its title or a line of its thread, with the names of files as links.

import type { ReactElement } from "react";

import type { CardFileLink } from "../../cards/api";
import { linkHint, namesInText, piecesOf } from "../../cards/fileNames";
import type { Point } from "./CardBody";
import styles from "./Linked.module.css";

/** `link` is its number in the card's list, `at` a point under the name; `apart`: pressed with Cmd. */
export type OnOpenFile = (link: number, at: Point, apart: boolean) => void;

export function Linked({ text, links, onOpenFile }: { text: string; links: readonly CardFileLink[]; onOpenFile: OnOpenFile }): ReactElement {
  if (links.length === 0) return <>{text}</>;
  return (
    <>
      {piecesOf(text, namesInText(text), links).map((piece, index) => {
        const { link } = piece;
        const found = link === undefined ? undefined : links[link];
        if (link === undefined || !found) return piece.text;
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
            {piece.text}
          </a>
        );
      })}
    </>
  );
}
