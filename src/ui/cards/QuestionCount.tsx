// How far the user is with the questions in a card's body, and the way from one to the next.

import type { ReactElement } from "react";

import { IconButton } from "../core/Button";
import { PRESSED_IN_A_ROW } from "../core/presses";
import type { QuestionStep } from "./body/bridge";
import { countWords, type QuestionCounts } from "./questionWords";
import styles from "./QuestionCount.module.css";

export type QuestionCountProps = {
  counts: QuestionCounts;
  /** How many of them a button waits for. */
  toAnswer: number;
  onStep: (step: QuestionStep) => void;
};

export function QuestionCount({ counts, toAnswer, onStep }: QuestionCountProps): ReactElement {
  const { words, waits } = countWords(counts, toAnswer);
  return (
    <div className={styles.count}>
      {counts.all > 1 && (
        <span className={styles.steps}>
          <IconButton label="Previous question" inARow onPress={() => onStep("previous")}>
            ‹
          </IconButton>
          <IconButton label="Next question" inARow onPress={() => onStep("next")}>
            ›
          </IconButton>
        </span>
      )}
      <button type="button" aria-live="polite" {...PRESSED_IN_A_ROW} title={counts.picked < counts.all ? "Go to the next question with no pick" : "Go to the next question"} onClick={() => onStep("unpicked")}>
        {words}
        {waits !== "" && (
          <>
            {" · "}
            <b>{waits}</b>
          </>
        )}
      </button>
    </div>
  );
}
