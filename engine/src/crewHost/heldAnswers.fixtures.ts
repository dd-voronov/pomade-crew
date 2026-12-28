/**
 * Five made-up files as a reading tool answers them. `tokens`: what a public
 * tokenizer (o200k_base) counts in `text`, taken down once.
 */
const numbered = (lines: string[]): string => lines.map((line, at) => `${at + 1}\t${line}`).join("\n");
const times = (count: number, lines: (at: number) => string[]): string =>
  numbered(Array.from({ length: count }, (_, at) => lines(at + 1)).flat());

export const FILES = {
  code: {
    tokens: 2640,
    text: times(40, (at) => [
      `export function scoreOf${at}(answers: readonly Answer[], quiz: Quiz): number {`,
      `  const right = answers.filter(({ id, value }) => quiz.key.get(id) === value);`,
      `  return Math.round((right.length / Math.max(1, quiz.questions.length)) * ${at * 10});`,
      "}",
      "",
    ]),
  },
  prose: {
    tokens: 2320,
    text: times(40, (at) => [
      `Lesson ${at}. A quiz begins when the teacher opens it, and everyone in the class sees the first question at the same moment. Nobody can go back to a question once the next one is shown, so the teacher waits until most of the answers have come in.`,
      "",
    ]),
  },
  data: {
    tokens: 2280,
    text: times(60, (at) => ["  {", `    "id": "question-${at}",`, `    "points": ${at * 5},`, `    "choices": ["red", "green", "blue"]`, "  },"]),
  },
  styles: {
    tokens: 1680,
    text: times(40, (at) => [`.answer-${at} {`, "  display: flex;", `  padding: ${at}px var(--space-2);`, "  border: 1px solid var(--border);", "}", ""]),
  },
  russian: {
    tokens: 1400,
    text: times(40, (at) => [`Урок ${at}. Учитель открывает викторину, и весь класс видит первый вопрос одновременно. Вернуться к прошлому вопросу нельзя.`, ""]),
  },
};
