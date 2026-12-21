// Crew's stand-in for the standing direction type the ported merge question reads from upstream
// `src/shared/knowledge.ts`, which upstream derives from zod schemas: the fields of a direction
// the question serves.

export type KnowledgeDirectionRow = {
  id: string;
  text: string;
  scope: string;
  origin: string;
  revision: number;
  heard?: { from: "turn" | "card" | "crewmate-tab" | "standing" | "window"; card?: string; title?: string; task?: string };
};
