import { servedDateTime } from "@shared/i18n/format";

/**
 * The captain's time zone, as the Firstmate's context block and a crewmate's
 * turns name it (FI3-1006, the captain's words: "whenever firstmate or
 * crewmate mentions time, by default it should use the user's local time.
 * UTC is very difficult to understand").
 *
 * The rule itself is one sentence of `CARD_AUTHORING`, which every persona
 * reads once; this is only the fact it needs. The zone is this Mac's own
 * zone, read where the host builds the words, and its offset is the one in
 * force at `at`, so a model can turn a time a source gives in UTC into the
 * captain's local time without knowing the zone's daylight-saving rules.
 */

/** This Mac's time zone name, such as `America/Los_Angeles`; `UTC` when the runtime names none. */
export function localTimeZoneName(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function formatServedLocalTime(at: number, zone = localTimeZoneName()): string {
  try {
    return servedDateTime(at, {
      timeZone: zone,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return new Date(at).toISOString();
  }
}

