import { Type } from "../../../local/typebox.ts";

// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 14
  {
    name: "open_work",
    label: "Open work",
    description:
      "Read open work: unended captain messages, one per row (words, state, work); open cards (revision, choices, who owes an answer). index lists the same rows short; read it after a fold before going on. ask reads one whole message, its work and pictures; card reads an open or closed card's body and thread. For long reads pass the named next for remaining parts. Reading grants no permission, reopens nothing.",
    parameters: Type.Object({
      ask: Type.Optional(Type.String({ description: "One message by its ask_id" })),
      card: Type.Optional(Type.String({ description: "One card by its card_id" })),
      index: Type.Optional(Type.Boolean()),
      next: Type.Optional(Type.String({ description: "The next part an earlier read named" })),
    }),
  },
];
