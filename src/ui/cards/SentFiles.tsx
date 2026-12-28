// What went with a message on a card: its files, each opened by a press, and how the card's questions stood.

import { type ReactElement, useState } from "react";

import type { SentFile } from "../../cards/api";
import { CaretIcon } from "../core/icons";
import { plural } from "../session/heldLines";
import { FileMark, PictureMark } from "../session/marks";
import { fileParts } from "../session/SessionLine";
import session from "../session/Session.module.css";
import type { PickWords } from "./picksWords";
import styles from "./SentFiles.module.css";

export const SentFiles = ({ files, onOpen }: { files: readonly SentFile[]; onOpen: (at: number) => void }): ReactElement => (
  <div className={styles.files}>
    {files.map(({ name, bytes, picture }, at) => (
      <button key={at} type="button" className={`${session.file} ${styles.file}`} title={`Open ${name}`} onClick={() => onOpen(at)}>
        {fileParts(name, bytes, picture ? <PictureMark /> : <FileMark />)}
      </button>
    ))}
  </div>
);

/** Unfolded by a press, and by a search for words that are in it. */
export function Picks({ picks, sought }: { picks: readonly PickWords[]; sought: string }): ReactElement {
  const [opened, setOpened] = useState(false);
  const open = opened || (sought.trim() !== "" && picks.some(({ question, answer }) => [question, answer].some((words) => words.toLowerCase().includes(sought.toLowerCase()))));
  return (
    <div className={styles.picks}>
      <button type="button" aria-expanded={open} onClick={() => setOpened(!open)}>
        <CaretIcon />
        settings · {plural(picks.length, "value")}
      </button>
      {open && (
        <dl>
          {picks.map(({ question, answer, isDefault }, at) => (
            <div key={at}>
              <dt>{question}</dt>
              <dd>
                {answer}
                {isDefault && <small>Default</small>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
