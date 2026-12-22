import { encode } from "../../../local/toon.ts";

/**
 * AXI output shaping for the bridged app-tool commands
 * (INF-9584 part 2, `answer-shapes`). Runs in the isolated command process
 * (`axiProcess.ts`) with zero imports from core tool implementations.
 *
 * Direct app tools keep today's exact answers; only command outputs pass
 * through this module so they follow `docs/axi-commands.md`:
 * - TOON structured output with aggregates first,
 * - minimal default fields with long values omitted and named with size one read away,
 *   except a `tasks` key overview, which keeps every field the typed overview keeps,
 * - a definitive line when a list is empty,
 * - contextual `help` lines naming the next command from facts in the answer.
 */

export type ShapedAppAnswer = {
  readonly data: Record<string, unknown>;
  readonly help: string[];
};

/**
 * The command answer a crewmate's shell hands its model whole: Claude Code's
 * Bash tool cuts output past 30,000 characters (its BASH_MAX_OUTPUT_LENGTH
 * default, which the app does not raise), below Pi's shell, which keeps
 * 32,768 (`OUTPUT_CAP` in src/core/jobs/jobManager.ts).
 */
export const SHELL_WHOLE_MAX_CHARACTERS = 30_000;
/** Room for the one line a parked answer is read back under (`renderAppToolReply`'s earlier lead). */
const EARLIER_LEAD_ROOM = 200;

type OmittedFieldEntry = {
  field: string;
  as: "text" | "json";
  chars: number;
  role?: string;
};

const TASK_LIST_ONLY_KEYS = new Set(["key", "status", "title", "waiting", "closed_reason"]);

function cardFieldRole(field: "card" | "card_words", offerInCard: boolean): string {
  if (field === "card_words") {
    // i18n-exempt: served to the crew in English
    return offerInCard ? "the closing offer's body as words" : "the newest card's words";
  }
  // i18n-exempt: served to the crew in English
  return offerInCard ? "the closing offer's body as markup" : "the newest card's markup";
}


function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function tryParseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = text.trim();
  if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false };
  }
}

function serializedLength(value: unknown): { as: "text" | "json"; chars: number } {
  if (typeof value === "string") return { as: "text", chars: value.length };
  return { as: "json", chars: JSON.stringify(value).length };
}

/** Measured as `renderAppToolReply` prints a shaped answer: one TOON object with its help, and a newline. */
function fitsShellWhole(shaped: ShapedAppAnswer): boolean {
  const printed = encode({ ...shaped.data, help: shaped.help }).length + 1;
  return printed <= SHELL_WHOLE_MAX_CHARACTERS - EARLIER_LEAD_ROOM;
}

function countBy(values: Iterable<string>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of values) {
    counts[v] = (counts[v] ?? 0) + 1;
  }
  return counts;
}


// ---------------------------------------------------------------------------
// 1. tasks (`pomade-crew-task tasks`)
// ---------------------------------------------------------------------------

const TASKS_LIST_HEADING = /^(\d+) of (\d+) matching tasks?:\n/;
const TASKS_MORE_LINE = /\nMore: read with next "([^"]+)" for the next page\.$/;
const TASKS_OMITTED_LINE = /^([A-Za-z0-9_]+) as (text|json), (\d+) characters(?:, (.+))?$/;
const TASKS_FIELD_PAGE =
  /^field ([A-Za-z0-9_]+) as (text|json), offset (\d+), nextOffset (\d+|none), length (\d+)\n/;
const TASKS_OVERVIEW_NOTE =
  // i18n-exempt: matches TASKS_QUERY_TOOL's English overview note
  "An overview: each field below is one read away with field; nextOffset continues it.";

function compactPolicies(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const out: Record<string, unknown> = {};
  for (const key of ["delivery", "autonomy", "rigor"] as const) {
    const entry = raw[key];
    if (isRecord(entry) && "value" in entry) out[key] = entry.value;
    else if (entry !== undefined) out[key] = entry;
  }
  if (raw.revision !== undefined) out.revision = raw.revision;
  return Object.keys(out).length > 0 ? out : raw;
}

function shapeTasksKeyOverview(
  commandName: string,
  params: Record<string, unknown>,
  rawText: string,
): ShapedAppAnswer | undefined {
  const heading = TASKS_LIST_HEADING.exec(rawText);
  if (!heading) return undefined;
  const jsonAt = rawText.indexOf("\n[");
  if (jsonAt < 0) return undefined;
  const parsed = tryParseJson(rawText.slice(jsonAt + 1));
  if (!parsed.ok || !Array.isArray(parsed.value) || parsed.value.length !== 1) return undefined;
  const row = parsed.value[0];
  if (!isRecord(row)) return undefined;

  const omitted = new Map<string, OmittedFieldEntry>();
  const noteLines = rawText.slice(heading[0].length, jsonAt).split("\n");
  for (const line of noteLines) {
    if (!line || line === TASKS_OVERVIEW_NOTE) continue;
    const match = TASKS_OMITTED_LINE.exec(line);
    const fieldName = match?.[1];
    if (match && fieldName) {
      omitted.set(fieldName, {
        field: fieldName,
        as: match[2] as "text" | "json",
        chars: Number(match[3]),
        ...(match[4] ? { role: match[4] } : {}),
      });
    }
  }

  const resOffer =
    isRecord(row.resolution) && isRecord(row.resolution.offer) ? row.resolution.offer : undefined;
  const offerInCard =
    resOffer !== undefined &&
    !Object.hasOwn(resOffer, "body") &&
    (row.card !== undefined || omitted.has("card"));
  for (const field of ["card_words", "card"] as const) {
    const entry = omitted.get(field);
    if (entry && !entry.role) entry.role = cardFieldRole(field, false);
  }

  const kept: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(row)) {
    if (value === undefined) continue;
    kept[field] = field === "policies" ? compactPolicies(value) : value;
  }
  const taskKey =
    (typeof kept.key === "string" && kept.key) ||
    (typeof params.key === "string" && params.key) ||
    "<KEY>";

  const shape = (): ShapedAppAnswer => {
    const omittedList = [...omitted.values()].sort((a, b) => a.field.localeCompare(b.field));
    const data: Record<string, unknown> = {
      ...kept,
      ...(omittedList.length > 0
        ? { omitted_count: omittedList.length, omitted: omittedList }
        : {}),
    };
    const sample = omittedList
      .slice(0, 3)
      .map((entry) => entry.field)
      .join(", ");
    const help =
      omittedList.length > 0
        ? [
            // i18n-exempt: served to the crew in English
            `Run \`${commandName} tasks --key ${taskKey} --field <name>\` to read an omitted field (e.g. ${sample})`,
          ]
        : [
            // i18n-exempt: served to the crew in English
            `Run \`${commandName} tasks --key ${taskKey} --field timeline\` for full timeline`,
          ];
    return { data, help };
  };

  // The typed overview has already chosen what a key read keeps; a field read
  // costs a crewmate a request, so this answer keeps all of it and names more
  // only past what the shell hands its model whole, longest first as the
  // typed overview names fields past its own page.
  const sizes = Object.keys(kept)
    .map((field) => ({ field, ...serializedLength(row[field]) }))
    .sort((a, b) => b.chars - a.chars || a.field.localeCompare(b.field));
  let shaped = shape();
  for (const { field, as, chars } of sizes) {
    if (fitsShellWhole(shaped)) break;
    delete kept[field];
    omitted.set(field, {
      field,
      as,
      chars,
      ...(field === "card" || field === "card_words"
        ? { role: cardFieldRole(field, offerInCard) }
        : {}),
    });
    shaped = shape();
  }
  return shaped;
}

function shapeTasksList(commandName: string, rawText: string): ShapedAppAnswer | undefined {
  const heading = TASKS_LIST_HEADING.exec(rawText);
  if (!heading) return undefined;
  const shownCount = Number(heading[1]);
  const totalCount = Number(heading[2]);
  const jsonAt = rawText.indexOf("\n[");
  if (jsonAt < 0) return undefined;
  const bodyAfter = rawText.slice(jsonAt + 1);
  const moreMatch = TASKS_MORE_LINE.exec(bodyAfter);
  const nextCursor = moreMatch?.[1];
  const jsonSlice = moreMatch ? bodyAfter.slice(0, moreMatch.index) : bodyAfter;
  const parsed = tryParseJson(jsonSlice);
  if (!parsed.ok || !Array.isArray(parsed.value)) return undefined;

  // taskListRow already emits only the five list fields; keep rows as produced so
  // nothing unexpected is silently dropped.
  const rows = parsed.value.filter(isRecord);

  if (rows.length === 0) {
    return {
      // i18n-exempt: served to the crew in English
      data: { shown: 0, total: totalCount, tasks: "0 matching tasks" },
      help: [],
    };
  }

  const statusCounts =
    rows.length > 3 ? countBy(rows.map((row) => String(row.status ?? "unknown"))) : undefined;

  const data: Record<string, unknown> = {
    shown: shownCount,
    total: totalCount,
    ...(nextCursor ? { next: nextCursor } : {}),
    ...(statusCounts ? { by_status: statusCounts } : {}),
    tasks: rows,
  };

  const help: string[] = [
    // i18n-exempt: served to the crew in English
    `Run \`${commandName} tasks --key <KEY>\` for a task's overview`,
  ];
  if (nextCursor) {
    // i18n-exempt: served to the crew in English
    help.push(`Run \`${commandName} tasks --next ${nextCursor}\` for the next page`);
  }
  return { data, help };
}

function shapeTasksAnswer(
  commandName: string,
  params: Record<string, unknown>,
  rawText: string,
): ShapedAppAnswer | undefined {
  // i18n-exempt: matches TASKS_QUERY_TOOL's English empty-list marker
  if (rawText === "No tasks match.") {
    return {
      // i18n-exempt: served to the crew in English
      data: { matching: 0, tasks: "0 matching tasks" },
      // i18n-exempt: served to the crew in English
      help: [`Run \`${commandName} tasks --status live\` to list open and active tasks`],
    };
  }
  // i18n-exempt: matches TASKS_QUERY_TOOL's English empty-projects marker
  if (rawText === "No projects.") {
    return {
      // i18n-exempt: served to the crew in English
      data: { count: 0, projects: "0 projects" },
      help: [],
    };
  }
  if (params.projects === true) {
    const jsonAt = rawText.indexOf("\n[");
    if (jsonAt >= 0) {
      const parsed = tryParseJson(rawText.slice(jsonAt + 1));
      if (parsed.ok && Array.isArray(parsed.value)) {
        const host = rawText.slice(0, jsonAt).replace(/:$/, "");
        return {
          data: {
            count: parsed.value.length,
            host,
            // i18n-exempt: served to the crew in English
            projects: parsed.value.length === 0 ? "0 projects" : parsed.value,
          },
          // i18n-exempt: served to the crew in English
          help: [`Run \`${commandName} tasks --project <KEY>\` to list a project's tasks`],
        };
      }
    }
  }
  if (typeof params.field === "string") {
    const match = TASKS_FIELD_PAGE.exec(rawText);
    const field = match?.[1];
    if (match && field) {
      const as = match[2] as "text" | "json";
      const offset = Number(match[3]);
      const nextOffset = match[4] === "none" ? null : Number(match[4]);
      const length = Number(match[5]);
      const body = rawText.slice(match[0].length);
      const taskKey = typeof params.key === "string" ? params.key : "<KEY>";
      const help =
        nextOffset !== null
          ? [
              // i18n-exempt: served to the crew in English
              `Run \`${commandName} tasks --key ${taskKey} --field ${field} --offset ${nextOffset}\` for the next page`,
            ]
          : [
              // i18n-exempt: served to the crew in English
              `Run \`${commandName} tasks --key ${taskKey}\` for the task overview`,
            ];
      if (as === "json" && offset === 1 && nextOffset === null) {
        const parsed = tryParseJson(body);
        if (parsed.ok) {
          const val = parsed.value;
          return {
            data: {
              field,
              as,
              length,
              ...(Array.isArray(val) ? { count: val.length } : {}),
              // i18n-exempt: served to the crew in English
              value: Array.isArray(val) && val.length === 0 ? "0 items" : val,
            },
            help,
          };
        }
      }
      return {
        data: {
          field,
          as,
          offset,
          ...(nextOffset !== null ? { nextOffset } : {}),
          length,
          value: body,
        },
        help,
      };
    }
  }
  if (typeof params.card === "string") {
    const parsed = tryParseJson(rawText);
    if (parsed.ok && isRecord(parsed.value)) {
      const card = parsed.value;
      const thread = Array.isArray(card.messages)
        ? card.messages.length
        : Array.isArray(card.thread)
          ? card.thread.length
          : undefined;
      return {
        data: {
          ...(thread !== undefined ? { thread_count: thread } : {}),
          ...card,
        },
        // i18n-exempt: served to the crew in English
        help: [`Run \`${commandName} tasks --key <KEY>\` for the owning task`],
      };
    }
  }
  if (typeof params.key === "string" && !params.field) {
    return shapeTasksKeyOverview(commandName, params, rawText);
  }
  // A parked `tasks --key` answer read back via the bare command arrives with
  // empty params; detect a single-row key overview by its overview note or
  // non-list fields so it is never flattened by the list shaper.
  if (looksLikeTasksKeyOverview(rawText)) {
    return shapeTasksKeyOverview(commandName, params, rawText);
  }
  return shapeTasksList(commandName, rawText);
}

function looksLikeTasksKeyOverview(rawText: string): boolean {
  const heading = TASKS_LIST_HEADING.exec(rawText);
  if (!heading || Number(heading[1]) !== 1) return false;
  const jsonAt = rawText.indexOf("\n[");
  if (jsonAt < 0) return false;
  const headerSlice = rawText.slice(heading[0].length, jsonAt);
  if (headerSlice.includes(TASKS_OVERVIEW_NOTE)) return true;
  const parsed = tryParseJson(rawText.slice(jsonAt + 1));
  if (!parsed.ok || !Array.isArray(parsed.value) || parsed.value.length !== 1) return false;
  const row = parsed.value[0];
  if (!isRecord(row)) return false;
  return Object.keys(row).some((k) => !TASK_LIST_ONLY_KEYS.has(k));
}


// ---------------------------------------------------------------------------
// 8. note_progress (`pomade-crew-task progress`)
// ---------------------------------------------------------------------------

const PROGRESS_PLAN_PATTERN =
  /^Noted on your task's timeline; your saved plan, sent ([^,]+), reads ([^:]+): (\[[\s\S]*\])\./;

function shapeNoteProgressAnswer(rawText: string): ShapedAppAnswer | undefined {
  // i18n-exempt: served to the crew in English
  if (rawText === "Noted on your task's timeline.") {
    return { data: { noted: true }, help: [] };
  }
  const match = PROGRESS_PLAN_PATTERN.exec(rawText);
  if (!match?.[3]) return undefined;
  const parsed = tryParseJson(match[3]);
  if (!parsed.ok || !Array.isArray(parsed.value)) return undefined;
  const afterPlan = rawText.slice(match[0].length).trim();
  const help = afterPlan ? [afterPlan] : [];
  return {
    data: {
      noted: true,
      plan_age: match[1],
      plan_progress: match[2],
      plan: parsed.value,
    },
    help,
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Shapes a raw app-tool answer into AXI-compliant structured data + contextual
 * `help` lines for command output. Direct tool calls never call this.
 */
export function shapeAppToolAnswer(
  commandName: string,
  _verb: string,
  toolName: string,
  params: Record<string, unknown>,
  rawText: string,
): ShapedAppAnswer {
  let shaped: ShapedAppAnswer | undefined;
  switch (toolName) {
    case "tasks":
      shaped = shapeTasksAnswer(commandName, params, rawText);
      break;
    case "note_progress":
      shaped = shapeNoteProgressAnswer(rawText);
      break;
  }
  if (shaped) return shaped;

  const help: string[] = [];
  const parsed = tryParseJson(rawText);
  if (parsed.ok) {
    if (Array.isArray(parsed.value)) {
      return {
        data: {
          count: parsed.value.length,
          // i18n-exempt: served to the crew in English
          items: parsed.value.length === 0 ? "0 items" : parsed.value,
        },
        help,
      };
    }
    if (isRecord(parsed.value)) {
      return { data: parsed.value, help };
    }
    return { data: { result: parsed.value }, help };
  }
  return { data: { result: rawText || "ok" }, help };
}
