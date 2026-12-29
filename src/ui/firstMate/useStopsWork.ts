// Something of the Owner's that takes a request from its group. When the group has begun, it is asked once whether its
// work may be closed; nothing was done until then.

import { useCallback, useState } from "react";

import type { StopsWork } from "../../firstMate/api";

type Refused = { status: "refused"; reason: string };
const asks = (answer: { status: string }): answer is StopsWork => answer.status === "asks";
const isRefused = (answer: { status: string }): answer is Refused => answer.status === "refused";
/** `id`: what it is about. */
export type Sure = { id: string; tasks: StopsWork["tasks"]; go: () => void; leave: () => void };

export type StopsWorkRun = <Answer extends { status: string }>(id: string, ask: (stopWork: boolean) => Promise<Answer>, onDone: (answer: Exclude<Answer, StopsWork | Refused>) => void) => void;

export function useStopsWork(onRefused: (reason: string) => void): { sure: Sure | undefined; busy: boolean; run: StopsWorkRun } {
  const [sure, setSure] = useState<Sure>();
  const [busy, setBusy] = useState(false);
  const run = useCallback<StopsWorkRun>(
    (id, ask, onDone) => {
      const go = (stopWork: boolean) => {
        setSure(undefined);
        setBusy(true);
        void ask(stopWork).then((answer) => {
          setBusy(false);
          if (asks(answer)) setSure({ id, tasks: answer.tasks, go: () => go(true), leave: () => setSure(undefined) });
          else if (isRefused(answer)) onRefused(answer.reason);
          else onDone(answer as Exclude<typeof answer, StopsWork | Refused>);
        });
      };
      go(false);
    },
    [onRefused],
  );
  return { sure, busy, run };
}
