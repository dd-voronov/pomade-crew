// What Crew types into Pomade's terminals and opens there goes through here, so that it can be held still: a switch of the
// crew's way of working lets nothing new start between its look at the crew and the end of Crew's background part. What
// is asked for meanwhile waits. It goes on when the switch comes to nothing, and is never done when Crew ends: whoever
// asked had written down what they were about to do, as for any stop.

import type { HostClient } from "pomade-kit/sdk";

/** An agent that was given a text begins its turn a moment later, and Pomade says so only then. */
const BEGINS_WITHIN_MS = 5000;

type AgentTabs = HostClient["agentTabs"];

export type Gate = {
  /** Pomade as Crew uses it for its crew. */
  through: (host: HostClient) => HostClient;
  /** Holds what comes from now on; false when what was on its way did not end in time. */
  shut: (withinMs: number) => Promise<boolean>;
  open: () => void;
  /** Whether the agent in this tab was given something to do a moment ago. */
  isAsked: (tabId: string) => boolean;
};

export function gate(now: () => number = Date.now): Gate {
  let shut: Promise<void> | undefined;
  let letGo = (): void => {};
  const onTheWay = new Set<Promise<unknown>>();
  const asked = new Map<string, number>();
  const pass = async <Answer>(call: () => Promise<Answer>, tabOf: (answer: Answer) => string | undefined): Promise<Answer> => {
    while (shut) await shut;
    const answer = call();
    onTheWay.add(answer);
    try {
      const done = await answer;
      const tabId = tabOf(done);
      if (tabId !== undefined) asked.set(tabId, now());
      return done;
    } finally {
      onTheWay.delete(answer);
    }
  };
  return {
    through(host) {
      const { agentTabs } = host;
      const held: Pick<AgentTabs, "launch" | "resume" | "sendText"> = {
        launch: (params) => pass(() => agentTabs.launch(params), ({ tabId }) => tabId),
        resume: (params) => pass(() => agentTabs.resume(params), () => undefined),
        sendText: (params) => pass(() => agentTabs.sendText(params), ({ sent }) => (sent ? params.tabId : undefined)),
      };
      return { ...host, agentTabs: { ...agentTabs, ...held } };
    },
    async shut(withinMs) {
      shut ??= new Promise((done) => (letGo = done));
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<boolean>((done) => (timer = setTimeout(() => done(false), withinMs)));
      const over = async (): Promise<boolean> => {
        // What was past the gate may be noted by its caller right after its answer.
        while (onTheWay.size > 0) await Promise.allSettled([...onTheWay]);
        return true;
      };
      const inTime = await Promise.race([over(), late]);
      clearTimeout(timer);
      return inTime;
    },
    open() {
      shut = undefined;
      letGo();
    },
    isAsked: (tabId) => now() - (asked.get(tabId) ?? -BEGINS_WITHIN_MS) < BEGINS_WITHIN_MS,
  };
}
