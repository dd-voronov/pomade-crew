import { Type } from "../../../local/typebox.ts";
import { stringEnum } from "../../../local/core/session/tools.ts";

// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 300
  {
      name: "app_state",
      label: "App actions",
      description:
        "App actions: schemas, current values, who may act (captainAllowed, firstmateAllowed); asked: the captain asked in any form, own-words: their typed words, judgment: your own reason, each at any wake. area reads lists reads, a runbook's crew part among them, which your runbook text leaves out. No changes.",
      parameters: Type.Object({
        area: Type.Optional(
          stringEnum([
            "projects",
            "appearance",
            "general",
            "panels",
            "intelligence",
            "integrations",
            "automation",
            "reads",
          ]),
        ),
        read: Type.Optional(Type.String()),
        args: Type.Optional(Type.Unsafe<Record<string, unknown>>({ type: "object" })),
        computer: Type.Optional(
          Type.String({
            minLength: 1,
            description:
              "For a window's own setting (window true): the computer, by name or id, that controls this one and whose window to read. Omit it for this computer.",
          }),
        ),
      }),
  },
];
