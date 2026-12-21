// The tools Infinitary serves a first mate and a crewmate at the pin, each with its words read from
// the ported source: the tool data of the file that declares it (`PORTED_TOOLS`), and for emit_card
// the ported card contract. Nothing here writes a word an agent reads.
//
// The first mate's set is upstream's own list (`FIRSTMATE_TOOLS`, ported). The crewmate's set is
// upstream's `buildCrewmateTools` (`src/core/pi/crewmateTaskTools.ts`), which calls the code that
// binds each tool and so is not ported: its names are listed here, and a test holds them to the
// ported command registry, whose bridged tools are all of them but `web_search` and
// `generate_image`.

import type { AppToolWordsMode } from "../ported/core/axi/appToolWords.ts";
import { PORTED_TOOLS as seatCommands } from "../ported/core/axi/seatCommands.ts";
import { PORTED_TOOLS as knowledgeTools } from "../ported/core/knowledge/knowledgeTools.ts";
import { PORTED_TOOLS as appTools } from "../ported/core/pi/appTools.ts";
import { PORTED_TOOLS as bashTool } from "../ported/core/pi/bashTool.ts";
import { PORTED_TOOLS as callTool } from "../ported/core/pi/callTool.ts";
import { EMIT_CARD_TOOL_NAME, PORTED_TOOLS as cardTool } from "../ported/core/pi/cardTool.ts";
import { PORTED_TOOLS as codexSearch } from "../ported/core/pi/codexSearch.ts";
import { PORTED_TOOLS as correctionTool } from "../ported/core/pi/correctionTool.ts";
import { PORTED_TOOLS as crewmateTaskTools } from "../ported/core/pi/crewmateTaskTools.ts";
import { PORTED_TOOLS as crewTools } from "../ported/core/pi/crewTools.ts";
import { PORTED_TOOLS as forgeTools } from "../ported/core/pi/forgeTools.ts";
import { PORTED_TOOLS as generateImageTool } from "../ported/core/pi/generateImageTool.ts";
import { PORTED_TOOLS as integrationTools } from "../ported/core/pi/integrationTools.ts";
import { PORTED_TOOLS as locateTool } from "../ported/core/pi/locateTool.ts";
import { PORTED_TOOLS as openWorkTool } from "../ported/core/pi/openWorkTool.ts";
import { PORTED_TOOLS as panelTools } from "../ported/core/pi/panelTools.ts";
import { PORTED_TOOLS as personalizeTool } from "../ported/core/pi/personalizeTool.ts";
import { PORTED_TOOLS as pluginTools } from "../ported/core/pi/pluginTools.ts";
import { PORTED_TOOLS as projectReadTools } from "../ported/core/pi/projectReadTools.ts";
import { PORTED_TOOLS as scheduleTools } from "../ported/core/pi/scheduleTools.ts";
import { PORTED_TOOLS as secretTools } from "../ported/core/pi/secretTools.ts";
import { PORTED_TOOLS as supervisionTools } from "../ported/core/pi/supervisionTools.ts";
import { PORTED_TOOLS as taskTools } from "../ported/core/pi/taskTools.ts";
import { PORTED_TOOLS as webReadTool } from "../ported/core/pi/webReadTool.ts";
import { PORTED_TOOLS as webSearchTool } from "../ported/core/pi/webSearchTool.ts";
import { PORTED_TOOLS as answerPages } from "../ported/core/session/answerPages.ts";
import { FIRSTMATE_TOOLS } from "../ported/core/session/tools.ts";
import { FIRSTMATE_EMIT_CARD_DESCRIPTION, crewmateEmitCardDescription } from "../ported/core/prompts/cardContract.ts";
import type { Seat, ServedTool, ToolData, ToolEntry, ToolWords } from "./types.ts";

/** Every ported file's tool data, by the upstream path of the file. */
export const TOOL_DATA: Readonly<Record<string, readonly ToolEntry[]>> = {
  "src/core/axi/seatCommands.ts": seatCommands,
  "src/core/knowledge/knowledgeTools.ts": knowledgeTools,
  "src/core/pi/appTools.ts": appTools,
  "src/core/pi/bashTool.ts": bashTool,
  "src/core/pi/callTool.ts": callTool,
  "src/core/pi/cardTool.ts": cardTool,
  "src/core/pi/codexSearch.ts": codexSearch,
  "src/core/pi/correctionTool.ts": correctionTool,
  "src/core/pi/crewmateTaskTools.ts": crewmateTaskTools,
  "src/core/pi/crewTools.ts": crewTools,
  "src/core/pi/forgeTools.ts": forgeTools,
  "src/core/pi/generateImageTool.ts": generateImageTool,
  "src/core/pi/integrationTools.ts": integrationTools,
  "src/core/pi/locateTool.ts": locateTool,
  "src/core/pi/openWorkTool.ts": openWorkTool,
  "src/core/pi/panelTools.ts": panelTools,
  "src/core/pi/personalizeTool.ts": personalizeTool,
  "src/core/pi/pluginTools.ts": pluginTools,
  "src/core/pi/projectReadTools.ts": projectReadTools,
  "src/core/pi/scheduleTools.ts": scheduleTools,
  "src/core/pi/secretTools.ts": secretTools,
  "src/core/pi/supervisionTools.ts": supervisionTools,
  "src/core/pi/taskTools.ts": taskTools,
  "src/core/pi/webReadTool.ts": webReadTool,
  "src/core/pi/webSearchTool.ts": webSearchTool,
  "src/core/session/answerPages.ts": answerPages,
};

/** An entry's data in `mode`. */
export function toolData(entry: ToolEntry, mode: AppToolWordsMode = "tools"): ToolData {
  return typeof entry === "function" ? entry(mode) : entry;
}

/**
 * The words of the tool `name` that `upstream` declares, the `occurrence`-th declaration under
 * that name (a file may declare one name for two seats).
 */
function declared(upstream: string, name: string, occurrence = 0): (mode?: AppToolWordsMode) => ToolWords {
  return (mode) => {
    const found = (TOOL_DATA[upstream] ?? []).map((entry) => toolData(entry, mode)).filter((data) => data.name === name);
    const data = found[occurrence];
    if (!data) throw new Error(`${upstream} declares no tool ${name} (declaration ${occurrence + 1})`);
    return data;
  };
}

const CARD_TOOL = "src/core/pi/cardTool.ts";
const EMIT_CARD_PARAMETERS =
  "emit_card's parameters are the card's format and schema, which pomade-kit holds (E-007); the words they carry are the card contract's `CARD_PARAMS` and the card tool's description words.";

const APP_CHANGE = "app_change";
const APP_CHANGE_LEFT =
  "Its words read the app's own action catalog (`@shared/actions`), which Crew has no counterpart of, so its declaration is left out of the tool data.";

function served(seat: Seat, name: string, upstream: string, extra: { when?: string; occurrence?: number } = {}): ServedTool {
  if (name === EMIT_CARD_TOOL_NAME) {
    return {
      name,
      seat,
      upstream: CARD_TOOL,
      note: EMIT_CARD_PARAMETERS,
      words: (mode) => ({
        name,
        description: seat === "first mate" ? FIRSTMATE_EMIT_CARD_DESCRIPTION : crewmateEmitCardDescription(mode ?? "tools"),
      }),
    };
  }
  const when = extra.when !== undefined ? { when: extra.when } : {};
  if (name === APP_CHANGE) return { name, seat, upstream, ...when, note: APP_CHANGE_LEFT };
  return { name, seat, upstream, ...when, words: declared(upstream, name, extra.occurrence) };
}

/**
 * The crewmate's tool set at the pin, in upstream's order (`buildCrewmateTools`): the module that
 * declares each, and which of its declarations under that name is the crewmate's.
 */
export const CREWMATE_TOOL_SET: readonly { name: string; upstream: string; occurrence?: number; when?: string }[] = [
  { name: "emit_card", upstream: CARD_TOOL },
  { name: "close_card", upstream: CARD_TOOL },
  { name: "file_followup", upstream: "src/core/pi/crewmateTaskTools.ts" },
  { name: "start_program", upstream: "src/core/pi/crewmateTaskTools.ts" },
  { name: "note_progress", upstream: "src/core/pi/crewmateTaskTools.ts" },
  { name: "report", upstream: "src/core/pi/crewmateTaskTools.ts" },
  { name: "reply", upstream: "src/core/pi/crewmateTaskTools.ts" },
  { name: "revise_required_action", upstream: "src/core/pi/crewmateTaskTools.ts" },
  { name: "tasks", upstream: "src/core/pi/taskTools.ts" },
  { name: "knowledge", upstream: "src/core/knowledge/knowledgeTools.ts", when: "a task with a project or the references grant, in an alpha or development build" },
  { name: "record_knowledge", upstream: "src/core/knowledge/knowledgeTools.ts", when: "a task with a project or the references grant, in an alpha or development build" },
  { name: "lint_panel", upstream: "src/core/pi/panelTools.ts", when: "a task on the personal workspace" },
  { name: "place_panel", upstream: "src/core/pi/panelTools.ts", when: "a task on the personal workspace" },
  { name: "capture_panel", upstream: "src/core/pi/panelTools.ts", when: "a task on the personal workspace" },
  { name: "show_merge_card", upstream: "src/core/pi/forgeTools.ts" },
  { name: "prepare_change", upstream: "src/core/pi/forgeTools.ts" },
  { name: "open_change", upstream: "src/core/pi/forgeTools.ts" },
  { name: "check_change", upstream: "src/core/pi/forgeTools.ts" },
  { name: "read_workflow", upstream: "src/core/pi/forgeTools.ts" },
  { name: "download_artifact", upstream: "src/core/pi/forgeTools.ts" },
  { name: "github_read", upstream: "src/core/pi/forgeTools.ts" },
  { name: "github_write", upstream: "src/core/pi/forgeTools.ts" },
  { name: "integrations", upstream: "src/core/pi/integrationTools.ts", occurrence: 1, when: "an unsafe data reader, which has no shell" },
  { name: "use_integration", upstream: "src/core/pi/integrationTools.ts", occurrence: 1, when: "an unsafe data reader, which has no shell" },
  { name: "web_read", upstream: "src/core/pi/webReadTool.ts", when: "an unsafe data reader, which has no shell" },
  { name: "web_search", upstream: "src/core/pi/webSearchTool.ts", when: "a row of the Web search list it may reach is on" },
  { name: "generate_image", upstream: "src/core/pi/generateImageTool.ts", when: "the Image generation switch is on" },
];

/**
 * Every tool a first mate or a crewmate is served at the pin, in upstream's order per seat: the
 * typed tool set, then what a session adds to it.
 */
export const SERVED_TOOLS: readonly ServedTool[] = [
  ...FIRSTMATE_TOOLS.map(({ name, module }) => served("first mate", name, module)),
  served("first mate", "app_command", "src/core/axi/seatCommands.ts", {
    when: "its tools are served as commands: it is served this and read_more, and its other tools run as the commands' verbs",
  }),
  served("first mate", "read_project_file", "src/core/pi/projectReadTools.ts", { when: "its tools are served as commands, as a verb of its project command only" }),
  served("first mate", "search_project", "src/core/pi/projectReadTools.ts", { when: "its tools are served as commands, as a verb of its project command only" }),
  ...CREWMATE_TOOL_SET.map((entry) =>
    served("crewmate", entry.name, entry.upstream, {
      ...(entry.occurrence !== undefined ? { occurrence: entry.occurrence } : {}),
      ...(entry.when !== undefined ? { when: entry.when } : {}),
    }),
  ),
  served("crewmate", "bash", "src/core/pi/bashTool.ts", {
    when: "a Pi session with a shell: it replaces Pi's own bash, beside Pi's read, edit, write, grep, find and ls",
  }),
  served("crewmate", "web_search", "src/core/pi/codexSearch.ts", {
    when: "a Pi session whose routed provider is Codex: the search on its own Codex account",
  }),
];
