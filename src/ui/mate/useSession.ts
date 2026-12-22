import type { HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import { AGENTS_APP } from "../../tasks/projectRoster";
import { isSilent } from "../core/backend";

const SESSIONS_GET = "sessions.get";
const ASK_AGAIN_MS = 10_000;

/** What the Agents app tells of a crewmate's session (its `docs/CONTRACTS.md`, "Sessions"), the fields Crew shows. Each is null when that app does not know it. */
export type SessionFacts = {
  /** Tokens in the context at the last turn, and the most it holds. */
  context: { used: number; window: number } | null;
  /** An estimate. */
  costUsd: number | null;
  /** The model's full id. */
  model: string | null;
  effort: string | null;
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const numberOf = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const textOf = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

export function factsOf(answer: unknown): SessionFacts | undefined {
  const session = isObject(answer) ? answer.session : undefined;
  const summary = isObject(session) ? session.summary : undefined;
  if (!isObject(summary)) return undefined;
  const used = isObject(summary.context) ? numberOf(summary.context.used) : null;
  const window = isObject(summary.context) ? numberOf(summary.context.window) : null;
  return { context: used !== null && window !== null && window > 0 ? { used, window } : null, costUsd: numberOf(summary.costUsd), model: textOf(summary.model), effort: textOf(summary.effort) };
}

/** Undefined until the first answer; "off" when the Agents app gives none Crew can use. */
export function useSession(host: HostClient, sessionId: string | undefined): SessionFacts | "off" | undefined {
  const [told, setTold] = useState<{ sessionId: string; facts: SessionFacts | "off" }>();
  useEffect(() => {
    if (sessionId === undefined) return;
    let current = true;
    const show = (facts: SessionFacts | "off") => {
      if (current) setTold({ sessionId, facts });
    };
    const ask = () => {
      host.apps.call(AGENTS_APP, SESSIONS_GET, { id: sessionId }).then(
        (answer: unknown) => show(factsOf(answer) ?? "off"),
        (error: unknown) => {
          if (!isSilent(error)) console.warn("Crew: the session could not be read", error);
          show("off");
        },
      );
    };
    ask();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") ask();
    }, ASK_AGAIN_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [host, sessionId]);
  return told?.sessionId === sessionId ? told?.facts : undefined;
}
