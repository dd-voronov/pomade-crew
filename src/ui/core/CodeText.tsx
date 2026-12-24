// A plain text with the code in it shown as code, as the bodies of cards show theirs.

import type { ReactElement } from "react";

import { runsOf } from "../../cards/codeMarks";
import styles from "./CodeText.module.css";

export function CodeText({ children }: { children: string }): ReactElement {
  return (
    <>
      {runsOf(children).map(({ code, pieces }, at) => {
        const words = pieces.map(({ text }) => text).join("");
        return code ? (
          <code key={at} className={styles.code}>
            {words}
          </code>
        ) : (
          words
        );
      })}
    </>
  );
}
