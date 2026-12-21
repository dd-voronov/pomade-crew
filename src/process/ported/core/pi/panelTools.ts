import { Type } from "../../../local/typebox.ts";
import { type AppToolWordsMode, appTool } from "../axi/appToolWords";

/**
 * The live-build crewmate's three checks (talk-to-personalize Step 4, design
 * section 6 layers 5 and 6; docs/personal-panels.md "Placed on the rail"):
 * `lint_panel` reads the extension's files and answers with the adherence
 * findings and the compiler's verdict; `place_panel` puts the version being
 * built on the captain's own rail and answers with what the window did
 * with it; `capture_panel` screenshots the panel in both themes at rail
 * width and hands the pictures back. All three are handed only to a
 * crewmate on the personal workspace, whichever backend runs it. Each is
 * one entry of the crewmate tool spec (`../session/tools.ts`), so the
 * Claude client's tool server serves the same names and descriptions.
 * None writes anything the crewmate did not: the lint rewrites nothing, the
 * placing commits nothing, the capture changes nothing but a file under
 * the task's own directory.
 */

export const LINT_PANEL_TOOL_NAME = "lint_panel";
export const PLACE_PANEL_TOOL_NAME = "place_panel";
export const CAPTURE_PANEL_TOOL_NAME = "capture_panel";

/** What each answer asks is the personal-panel skill's "Before you report", which a panel task opens first. */
export const LINT_PANEL_TOOL_DESCRIPTION = [
  "Check a personal panel's files against the design rules and the compiler; it rewrites nothing.",
  "Pass id to lint one extension; omit it to lint every one you changed this turn.",
  'Run it before your report and after fixing; the personal-panel skill\'s "Before you report" says what each finding asks.',
].join(" ");

export function placePanelToolDescription(mode?: AppToolWordsMode): string {
  return [
    "Put the version of a personal panel you are building on the captain's rail, and read back what the window did.",
    "Pass id (the extension's directory name) to place one; omit it to place every extension you changed. An id you did not change is only looked at.",
    `Run it before every report, then ${appTool("capture_panel", mode)} to photograph the panel docked; the personal-panel skill's "Before you report" says what each answer asks.`,
  ].join(" ");
}

export function capturePanelToolDescription(mode?: AppToolWordsMode): string {
  return [
    "Screenshot a personal panel at rail width, in the dark theme and the light theme; returns both images and their files.",
    `It photographs your version drawn out of sight until ${appTool("place_panel", mode)} puts it on the captain's rail, then the panel docked.`,
    "The panel must be drawable: compiled, and its presence rule satisfied.",
    "Pass id: the extension's directory name.",
  ].join(" ");
}


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 92
  {
  name: LINT_PANEL_TOOL_NAME,
  label: "Lint panel",
  description: LINT_PANEL_TOOL_DESCRIPTION,
  parameters: Type.Object({
    id: Type.Optional(
      Type.String({
        description: "The extension's directory name; omit to lint everything you changed",
      }),
    ),
  }),
  },
  // upstream line 109
  (mode?: AppToolWordsMode) => ({
    name: PLACE_PANEL_TOOL_NAME,
    label: "Place panel",
    description: placePanelToolDescription(mode),
    parameters: Type.Object({
      id: Type.Optional(
        Type.String({
          description: "The extension's directory name; omit to place everything you changed",
        }),
      ),
    }),
  }),
  // upstream line 130
  (mode?: AppToolWordsMode) => ({
    name: CAPTURE_PANEL_TOOL_NAME,
    label: "Capture panel",
    description: capturePanelToolDescription(mode),
    parameters: Type.Object({
      id: Type.String({ description: "The extension's directory name" }),
    }),
  }),
];
