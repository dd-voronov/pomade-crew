/** The questions in a card's body. The ticks of a careful review are none: they have their answer already. */
export type QuestionCounts = {
  all: number;
  /** Those the user picked or wrote an answer to. */
  picked: number;
  /** Those left alone, whose default goes with the answer. */
  defaults: number;
};

/** What stands by the arrows: how far the user is, and what a button still waits for; "" for nothing. */
export function countWords({ all, picked, defaults }: QuestionCounts, toAnswer: number): { words: string; waits: string } {
  return {
    words: `${picked} of ${all} picked${defaults === 0 ? "" : ` · ${defaults} default${defaults === 1 ? "" : "s"}`}`,
    waits: toAnswer === 0 ? "" : `${toAnswer} to answer`,
  };
}
