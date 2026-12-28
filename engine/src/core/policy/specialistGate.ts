import { SPECIALIST_TOOLS } from "../axi/specialistTools";
import type { SpecialistReach } from "../orchestrator/specialists";
import { CLAUDE_SEAT_TOOL_PREFIX } from "../storage/sessionReader";

/**
 * What a specialist's session does without a person's yes, and what waits
 * for one (`SessionSpec.limits`). Everything the client offers is held unless
 * it is named here, a tool it gains later among it.
 */

/** They read, or keep the client's own list; nothing leaves this Mac and no file changes. */
const FREE: ReadonlySet<string> = new Set([
  "Read",
  "Grep",
  "Glob",
  "LS",
  "NotebookRead",
  "TodoRead",
  "TodoWrite",
  "TaskOutput",
  "ToolSearch",
  "Skill",
]);

/** The app's own that stay inside the app: cards, reports, its record. */
const OF_THE_APP: ReadonlySet<string> = new Set([
  "emit_card",
  "close_card",
  "tasks",
  "report",
  "reply",
  "note_progress",
  "file_followup",
  "revise_required_action",
  "show_result",
  "start_program",
]);

/** The app's own that look outside, by what the specialist was given. */
const APP_REACH: Readonly<Record<string, SpecialistReach>> = {
  web_search: "web",
  web_read: "web",
  github_read: "github",
  read_workflow: "github",
};

const WEB: ReadonlySet<string> = new Set(["WebSearch", "WebFetch"]);

/** A helper of the session, whose own calls pass the same gate. */
const HELPERS: ReadonlySet<string> = new Set(["Agent", "Task"]);
/** What a helper may be asked with. Another folder or computer to work in is not among it. */
const HELPER_FIELDS: ReadonlySet<string> = new Set([
  "description",
  "prompt",
  "subagent_type",
  "model",
  "effort",
  "run_in_background",
]);

/** The client's own tools that write a file, by the field that names it. */
const WRITES: Readonly<Record<string, string>> = {
  Edit: "file_path",
  MultiEdit: "file_path",
  Write: "file_path",
  NotebookEdit: "notebook_path",
};

export const SPECIALIST_OUTSIDE = `${CLAUDE_SEAT_TOOL_PREFIX}${SPECIALIST_TOOLS.outside}`;

export type SpecialistLimits = {
  tools: readonly SpecialistReach[];
  /** Whether its shell commands run under the lock now. */
  isShellHeld: () => boolean;
  writeRefusal: (path: string) => string | undefined;
};

/**
 * Why a call of a specialist's needs the captain's yes, or undefined when it
 * is free. What cannot be judged is held.
 */
export function specialistHold(
  limits: SpecialistLimits,
  tool: string,
  input: unknown,
): string | undefined {
  if (tool === SPECIALIST_OUTSIDE) return "It runs outside your place.";
  if (tool === "Bash") {
    const { dangerouslyDisableSandbox } = (input ?? {}) as { dangerouslyDisableSandbox?: unknown };
    if (dangerouslyDisableSandbox) return `A shell command never leaves its lock; ${SPECIALIST_TOOLS.outside} asks for one that has to.`;
    return limits.isShellHeld() ? undefined : "Your shell can't be held to your place here.";
  }
  const writes = Object.hasOwn(WRITES, tool) ? WRITES[tool] : undefined;
  if (writes !== undefined) {
    const path = ((input ?? {}) as Record<string, unknown>)[writes];
    return typeof path === "string" ? limits.writeRefusal(path) : "It names no file.";
  }
  if (tool.startsWith(CLAUDE_SEAT_TOOL_PREFIX)) {
    const own = tool.slice(CLAUDE_SEAT_TOOL_PREFIX.length);
    const reach = Object.hasOwn(APP_REACH, own) ? APP_REACH[own] : undefined;
    return OF_THE_APP.has(own) || (reach !== undefined && limits.tools.includes(reach))
      ? undefined
      : `${own} is not among this specialist's tools.`;
  }
  if (FREE.has(tool)) return undefined;
  if (WEB.has(tool))
    return limits.tools.includes("web") ? undefined : "The web is not among this specialist's tools.";
  if (HELPERS.has(tool)) {
    const odd = Object.keys((input ?? {}) as object).find((field) => !HELPER_FIELDS.has(field));
    return odd === undefined ? undefined : `A helper with "${odd}" could work outside your place.`;
  }
  return `${tool} reaches further than reading.`;
}

/** What the model reads for a call that waits for the yes. */
export function specialistHeldText(why: string, key: string): string {
  // i18n-exempt: served to a specialist's model, never shown
  return `This needs the captain's yes. ${why} The call did not run. Don't get the same effect another way. If your task needs exactly this call, ask the captain on a consent card of its own: set emit_card's allows.gate to ${key} and say why. The card shows them this exact call, and their yes lets it run once.`;
}
