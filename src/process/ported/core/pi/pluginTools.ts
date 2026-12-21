import { HERE } from "@shared/deviceNames";
import { Type } from "../../../local/typebox.ts";
import { stringEnum } from "../../../local/core/session/tools.ts";


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 31
  {
    name: "install_plugin",
    label: "Add a panel or runbook",
    description: [
      `Add a panel or runbook on the captain's word: from npm (a package, optionally @version), a git address (optionally #tag, branch or commit), or a folder on ${HERE.this} (a full path).`,
      "The host fetches, pins and checks it; only the captain's consent card adds it.",
      "Runbooks carry guidance, HTML parts and pictures, not scripts. A declared replacement turns the named built-in off.",
      "A panel inside stays inert: add its folder separately for consent. Runbook updates always ask.",
      "Acts only on the captain's own turn.",
    ].join(" "),
    parameters: Type.Object({
      from: Type.Optional(stringEnum(["npm", "git", "path"])),
      action: Type.Optional(stringEnum(["add", "remove"])),
      spec: Type.String({
        description:
          "The package, git address or full folder path to add; with action remove, the added runbook id",
      }),
      evidence: Type.String({ description: "The captain's words that asked for this" }),
    }),
  },
];
