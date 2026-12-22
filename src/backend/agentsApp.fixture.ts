// The Agents app as the tests script it: its agents with their models, which model is used up or refused, and
// what Crew asked of it.

import type { JsonValue } from "pomade-kit/protocol";
import type { ApiHandler } from "pomade-kit/sdk";

import { type Choice, type ChooseRequest, MODELS_CHOOSE, type ProjectRoster, ROSTER_OPTIONS, type RosterAgentOption, type RosterModel } from "../tasks/projectRoster.ts";

export const rosterModel = (model: string, efforts: string[] | null = ["low", "medium", "high", "xhigh", "max"]): RosterModel => ({ model, name: model, efforts, blocked: null, leftPercent: 60 });

export const rosterAgent = (agent: string, fields: Partial<RosterAgentOption> = {}): RosterAgentOption => ({
  agent,
  name: agent,
  provider: "claude",
  account: "a-1",
  blocked: null,
  models: ["haiku", "sonnet", "opus", "fable"].map((model) => rosterModel(model)),
  ...fields,
});

export const refusal = (code: string, resetsAt: string | null = null): Choice => ({ chosen: false, code, resetsAt, reason: `It is ${code}.` });

export type AgentsApp = {
  roster: ProjectRoster;
  /** Per model, what is answered in turn; the last answer stays. A model without any may be started on its first agent. */
  answers: Record<string, JsonValue[]>;
  /** The projects a roster was asked for, and the choices asked for. */
  rosterOf: JsonValue[];
  asked: ChooseRequest[];
  api: Record<string, ApiHandler>;
};

export function agentsApp(agents: RosterAgentOption[] = [rosterAgent("claude"), rosterAgent("nora"), rosterAgent("codex", { provider: "codex", models: [rosterModel("gpt-5.5")] })]): AgentsApp {
  const app: AgentsApp = {
    roster: { agents, accounts: [] },
    answers: {},
    rosterOf: [],
    asked: [],
    api: {
      [ROSTER_OPTIONS]: (params) => {
        app.rosterOf.push(params);
        return app.roster;
      },
      [MODELS_CHOOSE]: (params) => {
        const request = params as ChooseRequest;
        app.asked.push(request);
        const [next, ...later] = app.answers[request.model] ?? [];
        if (later.length > 0) app.answers[request.model] = later;
        return next ?? { chosen: true, agent: request.agents[0] ?? "", band: "room", leftPercent: 60 };
      },
    },
  };
  return app;
}
