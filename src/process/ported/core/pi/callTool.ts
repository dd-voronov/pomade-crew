import { Type } from "../../../local/typebox.ts";

// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 23
  {
    name: "say_on_call",
    label: "Say on the call",
    description:
      "On a live call, say your answer to the spoken messages this turn read now, before your other work, and then go on with the rest. Your closing words are then not spoken again.",
    parameters: Type.Object({
      words: Type.String({
        // i18n-exempt: a parameter description served only to the first mate's model
        description:
          "Your answer for the ear: one or two short sentences, no list, link or markup.",
      }),
    }),
  },
];
