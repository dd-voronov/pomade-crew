import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeHost } from "pomade-kit/fake-host";
import { connect } from "pomade-kit/sdk";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { givenText } from "../../engine/givenText.ts";
import { ACCOUNT_CHANGED, ENGINE_METHODS } from "../../engine/api.ts";
import type { EngineLogin } from "../../engine/contract.ts";
import { MODEL_TABLE_KEY } from "../../tasks/models.ts";
import { standInReports } from "../provider/agents.fixture.ts";
import { AGENTS_READY } from "../provider/ready.ts";
import { FIRST_INSTRUCTIONS } from "./agentFolder.ts";
import { crewAgent } from "./crewAgent.ts";

let workspace = "";
beforeEach(() => void (workspace = mkdtempSync(join(tmpdir(), "crew-agent-test-"))));
afterEach(() => rmSync(workspace, { recursive: true, force: true }));
const written = (): string => join(workspace, "Agents/Crew-agent/CLAUDE.md");

async function world(general?: () => boolean) {
  const agents = standInReports();
  const fake = createFakeHost({ manifest, workspaceRoot: workspace, apps: { "pomade-agents": { api: agents.api } } });
  const connected = await connect({ transport: fake.transport });
  if (connected.status !== "connected") throw new Error(connected.status);
  const { host } = connected;
  onTestFinished(() => host.close());
  const said: string[] = [];
  const login: EngineLogin = { read: () => Promise.resolve({ email: "nora@example.com" }), signIn: () => Promise.resolve(), signOut: () => Promise.resolve() };
  const openLogin = vi.fn(() => login);
  const loginReplaced = vi.fn();
  const agent = crewAgent({ workspace, openLogin: () => Promise.resolve(openLogin), host: () => host, loginReplaced, ...(general ? { general } : {}), say: (words) => void said.push(words) });
  return { agents, fake, host, said, openLogin, loginReplaced, agent };
}

it("tells the Agents app whose folder it is, and only then writes the first instructions", async () => {
  const { agents, agent, host } = await world();
  await agent.connected(host);
  await vi.waitFor(() => expect(readFileSync(written(), "utf8")).toBe(FIRST_INSTRUCTIONS));
  expect(FIRST_INSTRUCTIONS).not.toContain("workspace");
  expect(agents.agents).toMatchObject([{ id: "crew", folder: "Crew-agent" }]);
});

it("leaves instructions that are there", async () => {
  const { agents, agent, host } = await world();
  mkdirSync(join(workspace, "Agents/Crew-agent"), { recursive: true });
  writeFileSync(written(), "Be brief.");
  await agent.connected(host);
  await vi.waitFor(() => expect(agents.agents).toHaveLength(1));
  expect(readFileSync(written(), "utf8")).toBe("Be brief.");
});

it("writes nothing until that app is ready", async () => {
  const { agents, agent, host, fake, said } = await world();
  agents.down = "not-ready";
  await agent.connected(host);
  await vi.waitFor(() => expect(said).toHaveLength(1));
  expect(existsSync(written())).toBe(false);
  agents.down = undefined;
  fake.emitEvent(AGENTS_READY, {});
  await vi.waitFor(() => expect(existsSync(written())).toBe(true));
});

it("writes nothing after a refusal, and says so", async () => {
  const { agents, agent, host, said } = await world();
  agents.down = "invalid-params";
  await agent.connected(host);
  await vi.waitFor(() => expect(said.join()).toContain("the Agents app refused Agents/Crew-agent"));
  expect(existsSync(written())).toBe(false);
});

it("gives the Group Leader the common instructions, and a crewmate those of its folder", async () => {
  const { agent } = await world();
  mkdirSync(join(workspace, "Projects/quizlab"), { recursive: true });
  writeFileSync(join(workspace, "CLAUDE.md"), "Write plainly.");
  writeFileSync(join(workspace, "Projects/quizlab/CLAUDE.md"), "Run the quiz.");
  const texts = agent.withInstructions({ firstmate: () => ({ group_document: "the group" }), crewmate: () => "the group" });
  const { group_document, crew_instructions } = texts.firstmate();
  expect(group_document).toBe("the group");
  expect(givenText(crew_instructions)).toContain("Write plainly.");
  expect(givenText(crew_instructions)).not.toContain("Run the quiz.");
  expect(givenText(agent.start.instructions(join(workspace, "Projects/quizlab"), "crewmate"))).toMatch(/Write plainly\.[\s\S]*Run the quiz\./);
});

it("tells a Group Leader whose workspace's instructions were turned off that an earlier copy holds no more, and gives them back", async () => {
  let isOn = true;
  const { agent } = await world(() => isOn);
  mkdirSync(join(workspace, "Agents/Crew-agent"), { recursive: true });
  writeFileSync(written(), "Be brief.");
  writeFileSync(join(workspace, "CLAUDE.md"), "Write plainly.");
  const { firstmate } = agent.withInstructions({ firstmate: () => ({}), crewmate: () => undefined });
  const now = (): string => givenText(firstmate().crew_instructions) ?? "";
  const before = now();
  expect(before).toMatch(/those of the workspace[\s\S]*Be brief\.[\s\S]*Write plainly\./);
  isOn = false;
  expect(now()).toMatch(/^The instructions of the captain for you: those of Crew's own agent alone\.[^\n]*Instructions of the workspace that you were given before hold no more\.\n\nContents of [^\n]*Crew-agent\/CLAUDE\.md:\n\nBe brief\.$/);
  // With no file of the crew's either, the section still stands and says so.
  writeFileSync(written(), "");
  expect(now()).toMatch(/hold no more\.\n\nNo instructions file is given to you\.$/);
  writeFileSync(written(), "Be brief.");
  isOn = true;
  expect(now()).toBe(before);
});

it("follows the table a screen changes, opens the login only when asked, and tells of a new one without a name", async () => {
  const { agent, fake, host, openLogin, loginReplaced } = await world();
  const publish = vi.spyOn(host.events, "publish");
  await host.state.set(MODEL_TABLE_KEY, { low: [{ model: "haiku", effort: "low" }] });
  await agent.connected(host);
  await vi.waitFor(() => expect(agent.start.models.table().levels.low.model).toBe("haiku"));
  const screen = await connect({ transport: fake.createTransport() });
  if (screen.status !== "connected") throw new Error(screen.status);
  onTestFinished(() => screen.host.close());
  await screen.host.state.set(MODEL_TABLE_KEY, { low: [{ model: "opus", effort: "low" }] });
  await vi.waitFor(() => expect(agent.start.models.table().levels.low.model).toBe("opus"));
  expect(openLogin).not.toHaveBeenCalled();
  await agent.handlers[ENGINE_METHODS.signIn]?.(null, { from: "pomade-crew" });
  expect(openLogin).toHaveBeenCalledWith({ claudeFolder: join(workspace, "Agents/Crew-agent"), dataDir: join(workspace, "Apps/pomade-crew/engine/.login") });
  expect(loginReplaced).toHaveBeenCalledTimes(1);
  expect(new Set(publish.mock.calls.map((call) => JSON.stringify(call)))).toEqual(new Set([JSON.stringify([ACCOUNT_CHANGED, {}])]));
});
