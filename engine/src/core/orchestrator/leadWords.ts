import { isBridgedAppTool } from "../axi/appToolRegistry";
import { appTool, type BridgedAppToolName } from "../axi/appToolWords";
import { LEAD_TOOL_NAMES, LEAD_TOOLS } from "../axi/leadTools";
import { SEAT_TOOL_NAMES } from "../axi/seatRegistry";

/**
 * A wake's words for a team lead. They are written for the first mate and
 * name its tools, so each is named as the lead's own that does the same, and
 * a sentence about a tool or a field the lead doesn't have is left out: how
 * to go on is then the lead's to decide. What the wake quotes, a report's
 * words among it, stays as it was said.
 */

/** The first mate's tools that have one of a lead's in their place. */
const COUNTERPARTS: Readonly<Record<string, string>> = {
  spawn_crewmate: LEAD_TOOLS.start,
  steer_crewmate: LEAD_TOOLS.write,
  interrupt_crewmate: LEAD_TOOLS.stop,
  crew_status: LEAD_TOOLS.crew,
};

/** Words of the first mate's tools that only its own fields and reads have. */
const FIRSTMATE_FIELDS = [
  "allowed_checks",
  "autonomy_ask",
  "blocked_by",
  "branch_from",
  "carried_by",
  "carried_on",
  "direction_item",
  "event_filter",
  "files_from",
  "from_card",
  "in_folder",
  "in_place",
  "internal_step",
  "merge_from",
  "override_model_id",
  "proceed_with_open",
  "program_bound",
  "replaced_by",
  "review_of",
  "start_after",
  "start_again",
  "start_now",
  "start_policy",
] as const;

const KEPT = new Set([...LEAD_TOOL_NAMES, "start_program"]);
const FOREIGN = new Set<string>([
  ...SEAT_TOOL_NAMES.filter((name) => name.includes("_") || name === "personalize"),
  ...FIRSTMATE_FIELDS,
]);
const WORD = /(?<![\w{:.-])[a-z]+(?:_[a-z]+)*(?!\w)/g;

/** The words of a text that name a tool or a field a lead doesn't have. */
export function foreignToLead(text: string): string[] {
  return [...text.matchAll(WORD)]
    .map(([word]) => word)
    .filter((word) => FOREIGN.has(word) && !KEPT.has(word) && !isBridgedAppTool(word));
}

const OPEN = "\uE000";
const CLOSE = "\uE001";
const ALONE = "\uE002";
/** Shorter texts among a wake's facts are its own marks, never what somebody said. */
const QUOTED_LENGTH = 8;

/** The facts that hold what somebody said, however short. */
const SPEECH: ReadonlySet<string> = new Set(["excerpt", "text", "words", "question", "error", "summary", "needsFirstmate"]);

/**
 * The texts among a wake's facts, each with whether it says something of its
 * own, such as a report, and isn't only a name in a sentence.
 */
function quotedIn(facts: unknown, key = "", found: Map<string, boolean> = new Map()): Map<string, boolean> {
  if (typeof facts === "string") {
    const text = facts.trim();
    const speaks = SPEECH.has(key) || (/[.!?\n]/.test(text) && text.includes(" "));
    if (text && (speaks || text.length >= QUOTED_LENGTH)) found.set(text, speaks || found.get(text) === true);
  } else if (facts && typeof facts === "object")
    for (const [name, each] of Object.entries(facts)) quotedIn(each, Array.isArray(facts) ? key : name, found);
  return found;
}

/** `text` without what only the first mate can do, what `facts` quote kept as it was said; `cut` when a sentence went. */
export function withoutForeign(text: string, facts: unknown): { left: string; cut: boolean } {
  const quoted = [...quotedIn(facts)]
    .filter(([each]) => text.includes(each))
    .sort(([a], [b]) => b.length - a.length);
  let masked = text.replace(/^\[fm-op\] /, "");
  quoted.forEach(([each], at) => {
    masked = masked.replaceAll(each, `${OPEN}${at}${CLOSE}`);
  });
  const pieces = masked
    .replace(WORD, (word) =>
      isBridgedAppTool(word) && word.includes("_")
        ? appTool(word as BridgedAppToolName)
        : (COUNTERPARTS[word] ?? word),
    )
    // What speaks stands alone, so no sentence beside it takes it along.
    .replace(/\uE000(\d+)\uE001/g, (mark, at: string) => (quoted[Number(at)]?.[1] ? `${ALONE}${mark}${ALONE}` : mark))
    .split(ALONE)
    .flatMap((piece) => piece.split(/(?<=[.!?]["')\]]*)(?=\s)|(?=\n)/));
  const isForeign = (piece: string | undefined): boolean =>
    piece !== undefined && foreignToLead(piece).length > 0;
  // An "Or" that follows a sentence left out has nothing left to be the other way of.
  const kept = pieces.filter(
    (piece, at) => !isForeign(piece) && !(/^\s*Or\b/.test(piece) && isForeign(pieces[at - 1])),
  );
  const left = kept
    .join("")
    .replace(/\uE000(\d+)\uE001/g, (_mark, at: string) => quoted[Number(at)]?.[0] ?? "")
    .trim();
  return { left, cut: kept.length < pieces.length };
}

/**
 * `text` is the wake as the first mate reads it, `facts` what it was worded
 * from, and `handle` the task it is about.
 */
export function inLeadWords(text: string, facts: unknown, handle: string): string {
  const { left, cut } = withoutForeign(text, facts);
  // i18n-exempt: served to a team lead's model
  const decide =
    cut
      ? `\n\nDecide what it needs: ${LEAD_TOOLS.write}, ${LEAD_TOOLS.stop}, ${LEAD_TOOLS.close} or ${LEAD_TOOLS.start}; ${LEAD_TOOLS.tellFirstmate} when it takes something you cannot do.`
      : "";
  // i18n-exempt: served to a team lead's model
  return `About ${handle} of your crew: ${left}${decide}`;
}
