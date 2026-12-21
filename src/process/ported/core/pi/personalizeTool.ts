import { Type } from "../../../local/typebox.ts";
import { stringEnum } from "../../../local/core/session/tools.ts";


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 370
  {
    name: "personalize",
    label: "Personalize",
    description:
      "Remove a surface, only on the captain's own turn, with evidence of their words. remove hides an app panel and forgets its records, removes a personal panel from the workspace in one commit, or takes an added panel away. Saved data stays if another panel shares it. Name a surface by id from your-surfaces.",
    parameters: Type.Object({
      action: stringEnum(["remove"]),
      evidence: Type.String({ description: "The captain's words that asked for this" }),
      surface: Type.Optional(Type.String({ description: "A surface id from your-surfaces" })),
    }),
  },
];
