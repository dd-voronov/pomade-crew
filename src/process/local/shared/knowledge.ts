// Crew's stand-in for the standing direction types ported code reads from upstream
// `src/shared/knowledge.ts`, which upstream derives from zod schemas: the fields of a direction
// the merge question and the words that serve directions read.

export type KnowledgeDirectionHeard = {
  /** `message`: one of the captain's to the Group Leader, by its id. */
  from: "turn" | "card" | "crewmate-tab" | "standing" | "window" | "message";
  card?: string;
  title?: string;
  task?: string;
  message?: string;
};

export type KnowledgeDirectionRow = {
  id: string;
  text: string;
  scope: string;
  origin: string;
  revision: number;
  heard?: KnowledgeDirectionHeard;
};

/** A direction as an agent is served it. */
export type ServedDirectionRow = Omit<KnowledgeDirectionRow, "revision"> & { scopeName: string; authority: string };
