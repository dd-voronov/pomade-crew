// Crew's stand-in for the decision types the ported questions to decision models read from upstream
// `src/shared/decisions.ts`, which upstream derives from zod schemas: a question, with its
// instructions and options, and the facts it is asked about.

/** One closed question to a decision model. */
export type DecisionQuestion = {
  type: "choice" | "score";
  instructions: string;
  criteria: Record<string, string>;
  abstain?: string | undefined;
  explicitAbstention?: true | undefined;
  version: string;
  adapterInstruction?: string | undefined;
  reasoned?: true | undefined;
  promptCache?: "5m" | undefined;
};

/** What a question is asked about: named facts, and the message a chat model reads instead. */
export type DecisionState = {
  facts: Record<string, string | number | boolean | null>;
  adapterText?: string | undefined;
};
