// The stand-in for Claude Code and for Anthropic's API behind it, for a check that runs the built backend. The client is
// the real one, signed in with a made-up account, and its requests go to this Mac.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { seedClaudeFolderLogin, writeMockClaudeClient } from "../../../engine/tests/e2e/mockClaudeClient.ts";
import { startStubApi } from "../../../engine/tests/helpers/anthropicDialect.ts";

export async function standInClaude(home: string, client: string) {
  const api = await startStubApi(() => true);
  const models = join(home, "models.json");
  writeFileSync(models, JSON.stringify([{ value: "claude-opus-4-8", displayName: "Opus" }, { value: "claude-haiku-4-5", displayName: "Haiku" }]));
  const program = writeMockClaudeClient(home, { turns: { baseUrl: api.url, credential: "subscription", client }, listModelsFile: models });
  // It lists the models on the Node that wrote it, which here is Electron and needs to be told to be Node.
  writeFileSync(program, readFileSync(program, "utf8").replace(`exec '${process.execPath}'`, `exec env ELECTRON_RUN_AS_NODE=1 '${process.execPath}'`));
  return { api, program };
}

export const signIn = (agentFolder: string): void => void seedClaudeFolderLogin(agentFolder, { email: "user@example.com", plan: "max", accountUuid: "11111111-1111-4111-8111-111111111111" });
