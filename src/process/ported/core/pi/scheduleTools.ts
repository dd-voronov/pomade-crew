import { Type } from "../../../local/typebox.ts";
import { stringEnum } from "../../../local/core/session/tools.ts";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 36
  {
    name: "schedule_prompt",
    label: "Schedule prompt",
    description:
      "Schedule [fm-op]: one of every_minutes (min 15), daily_at (HH:MM, or several comma-separated for one rule that runs at each; optional days, IANA time_zone; default local), at_time (ISO 8601), on_event (integration/event; event_filter from integrations). Use on_event, not a clock, for announced results. A started task's wait on a time is update_task hold, not a schedule. Put all context in prompt. Runs while the app does; missed runs fold. Closing words are its found line. Draft if details open.",
    parameters: Type.Object({
      prompt: Type.String(),
      every_minutes: Type.Optional(Type.Number()),
      daily_at: Type.Optional(Type.String()),
      days: Type.Optional(Type.Array(stringEnum(WEEKDAYS))),
      time_zone: Type.Optional(Type.String()),
      at_time: Type.Optional(Type.String()),
      on_event: Type.Optional(Type.String()),
      // Like result_schema: a bare object is supported by both tool runtimes;
      // the binding declares its fields on discovery, not in standing context.
      event_filter: Type.Optional(Type.Unsafe<Record<string, string>>({ type: "object" })),
      event_waits_for: Type.Optional(
        Type.String({
          description:
            "With on_event: the rule's Only if in plain words; act only on matching events. With the event screen on, an event plainly not that skips your turn and is listed in the rule's history. Omit to act on all.",
        }),
      ),
      name: Type.Optional(Type.String()),
      project: Type.Optional(Type.String({ description: "Project key" })),
      draft: Type.Optional(Type.Boolean()),
    }),
  },
  // upstream line 78
  {
    name: "cancel_schedule",
    label: "Cancel schedule",
    description: "Cancel a schedule by id (listed in context).",
    parameters: Type.Object({
      schedule_id: Type.String(),
    }),
  },
];
