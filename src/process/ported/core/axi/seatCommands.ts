import { Type } from "../../../local/typebox.ts";
import { APP_COMMAND_TOOL_NAME } from "./names";

/**
 * The first mate's one command tool (docs/axi-commands.md, "The first mate's
 * commands"). The first mate has no shell and gets none: this reads a line of
 * the app's own commands, and each verb runs the typed tool it names through
 * the bridge the crew's commands use - the same flags, help, argument check
 * and dispatch - so every check and consent stays in the tool. A line is read
 * whole before any of it runs: one that is not all plain, known and well
 * formed has no effect.
 */

export const SEAT_COMMAND_TOOL_NAME = APP_COMMAND_TOOL_NAME;


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 375
  {
    name: SEAT_COMMAND_TOOL_NAME,
    label: "App command",
    description:
      "Run the app commands your instructions list: one, or several joined by ; or &&. It is no shell: it runs no other program and has no files, pipes or variables. Put text in single quotes, and text that holds them in \"$(cat <<'EOF' ... EOF)\".",
    parameters: Type.Object({ command: Type.String() }),
  },
];
