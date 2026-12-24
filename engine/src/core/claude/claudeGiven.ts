import {
  type Query,
  SYSTEM_PROMPT_DYNAMIC_BOUNDARY,
  type Options,
} from "@anthropic-ai/claude-agent-sdk";
import { frame, type GivenPiece, givenText, piecesOf } from "../session/given";
import type { ContextUsage, GivenTool } from "../session/givenRecord";
import type { ServedInstructions } from "../orchestrator/seat";
import type { SessionSpec } from "../session/session";
import { bareToolName } from "../storage/sessionReader";
import {
  claudeProjectInstructionsFrame,
  type ClaudeProjectResources,
} from "./claudeProjectResources";

/** The client answers in milliseconds; one that does not is not waited for. */
const USAGE_MS = 10_000;
const SYSTEM_PROMPT_CATEGORY = "System prompt";

/** The text an attachment hands the client, whole. */
export function handedText(systemPrompt: Options["systemPrompt"]): string {
  if (Array.isArray(systemPrompt))
    return systemPrompt.filter((part) => part !== SYSTEM_PROMPT_DYNAMIC_BOUNDARY).join("");
  return typeof systemPrompt === "object" ? (systemPrompt.append ?? "") : (systemPrompt ?? "");
}

/**
 * The parts of what an attachment hands the client as its instructions, in
 * their order. They are checked against that text: were they ever not its
 * parts, it stands as one.
 */
export function openingPieces(
  systemPrompt: Options["systemPrompt"],
  { instructions }: Pick<SessionSpec, "instructions">,
  project: ClaudeProjectResources | undefined,
  served: ServedInstructions["text"] | undefined,
): GivenPiece[] {
  const handed = handedText(systemPrompt);
  const base = piecesOf(instructions.base, instructions.pieces ?? [], { kind: "role" });
  const pieces = [...base];
  if (Array.isArray(systemPrompt)) {
    if (served) pieces.push({ from: { kind: "runbooks" }, text: served });
  } else {
    if (project?.instructions) {
      const { path, content, pieces: parts } = project.instructions;
      const { before, after } = claudeProjectInstructionsFrame({ path });
      pieces.push(
        frame(`\n\n${before}`),
        ...(parts ? piecesOf(content, parts) : [{ from: { kind: "file" as const, path }, text: content }]),
        frame(after, true),
      );
    }
    if (project?.personalInstructions)
      pieces.push(frame("\n\n"), { from: { kind: "whole" }, text: project.personalInstructions });
  }
  return givenText(pieces) === handed ? pieces : piecesOf(handed, []);
}

export function givenTools({ tools, appCommands }: Pick<SessionSpec, "tools" | "appCommands">): GivenTool[] {
  const as = (way: GivenTool["way"]) => ({ name, description }: { name: string; description: string }) => ({
    name,
    description,
    way,
  });
  return [...tools.map(as("tool")), ...(appCommands ?? []).map(as("command"))];
}

/** The client's own count of the context, without what only draws it. */
export async function contextUsage(query: Pick<Query, "getContextUsage">): Promise<ContextUsage | undefined> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), USAGE_MS);
  });
  try {
    const found = await Promise.race([query.getContextUsage(), late]);
    // A session has instructions: a client that was refused the count says 0.
    if (!found?.categories.some(({ name, tokens }) => name === SYSTEM_PROMPT_CATEGORY && tokens > 0))
      return undefined;
    const { messageBreakdown: messages, autoCompactThreshold } = found;
    return {
      model: found.model,
      total: found.totalTokens,
      max: found.maxTokens,
      percentage: found.percentage,
      ...(found.isAutoCompactEnabled && autoCompactThreshold !== undefined
        ? { foldsAt: autoCompactThreshold }
        : {}),
      categories: found.categories.map((each) => {
        // The client names the id and the kind; the SDK's types do not.
        const { id, kind } = each as { id?: unknown; kind?: unknown };
        return {
          ...(typeof id === "string" ? { id } : {}),
          name: each.name,
          tokens: each.tokens,
          ...(typeof kind === "string" ? { kind } : {}),
          ...(each.isDeferred ? { deferred: true as const } : {}),
        };
      }),
      tools: (found.mcpTools ?? []).map(({ name, tokens }) => ({ name: bareToolName(name), tokens })),
      calls: (messages?.toolCallsByType ?? []).map(({ name, callTokens, resultTokens }) => ({
        name: bareToolName(name),
        call: callTokens,
        result: resultTokens,
      })),
      attachments: (messages?.attachmentsByType ?? []).map(({ name, tokens }) => ({ name, tokens })),
    };
  } catch {
    // The client ended, or does not know the request.
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
