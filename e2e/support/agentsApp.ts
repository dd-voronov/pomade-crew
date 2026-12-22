// The Agents app as Crew calls it, scripted: Claude and Codex in every project, and which models are used up.

import type { ApiHandler } from "pomade-kit/sdk";

export type StandInAgentsApp = {
  /** The models with nothing left, each with its reset, ISO 8601, or null when that is not known. */
  usedUp: Map<string, string | null>;
  /** What `createCrewWorld` takes as `apps`. */
  apps: { "pomade-agents": Record<string, ApiHandler> };
};

const EFFORTS = ["low", "medium", "high", "xhigh", "max"];

export function standInAgentsApp(): StandInAgentsApp {
  const usedUp: StandInAgentsApp["usedUp"] = new Map();
  const blockedOn = (model: string) => (usedUp.has(model) ? { code: "used-up", resetsAt: usedUp.get(model) ?? null, reason: "Nothing is left of the account's limit." } : null);
  const agentOf = (agent: string, provider: string, account: string, models: string[]) => ({
    agent,
    name: agent,
    provider,
    account,
    blocked: null,
    models: models.map((model) => ({ model, name: model, efforts: EFFORTS, blocked: blockedOn(model), band: blockedOn(model) ? null : "room", leftPercent: blockedOn(model) ? null : 62.5 })),
  });
  return {
    usedUp,
    apps: {
      "pomade-agents": {
        "roster.options": () => ({
          agents: [agentOf("claude", "claude", "a-1", ["haiku", "sonnet", "opus", "fable"]), agentOf("codex", "codex", "a-2", ["gpt-5.5"])],
          accounts: [
            { id: "a-1", name: null, plan: "max" },
            { id: "a-2", name: null, plan: "team" },
          ],
        }),
        "models.choose": (params) => {
          const { model, agents } = params as { model: string; agents: string[] };
          const blocked = blockedOn(model);
          return blocked ? { chosen: false, ...blocked } : { chosen: true, agent: agents[0] ?? "", band: "room", leftPercent: 62.5 };
        },
      },
    },
  };
}
