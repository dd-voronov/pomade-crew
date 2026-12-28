import { existsSync, statSync } from "node:fs";
import { basename } from "node:path";
import type { HookCallback } from "@anthropic-ai/claude-agent-sdk";
import { CREW_SHELL_PROGRAM } from "../axi/names";
import { readOnlyFolders, readOnlyRefusal } from "../workspace/readOnlyFolders";
import { withCrewShell } from "./claudeCrewShell";

/** Names the sandbox profile's file to the crew shell program (`resources/axi-bin/pomade-crew-shell`). */
export const SHELL_LOCK_ENV = "INFINITARY_SHELL_LOCK";

/**
 * The environment of a session in `cwd`, with the lock its commands run
 * under. The crew shell program sets it, so every session's commands go
 * through that, the ones that need it for nothing else and a person's own
 * prefix included.
 */
export function withShellLock(
  env: NodeJS.ProcessEnv,
  cwd: string,
  /** The session's own lock, which holds all that the read-only folders' does and more (`SessionLimits.shellLock`). */
  own?: string,
): NodeJS.ProcessEnv {
  const folders = readOnlyFolders();
  if (own !== undefined && !folders)
    throw new Error("the crew's shell program is not known, so this session's commands cannot be locked");
  const file = own ?? folders?.shellLock(cwd);
  if (!folders || file === undefined) return env;
  const { CLAUDE_CODE_SHELL_PREFIX: prefix, ...rest } = env;
  const locked =
    prefix && basename(prefix) === CREW_SHELL_PROGRAM
      ? env
      : withCrewShell(rest, { path: [folders.shellPrograms] });
  if (locked.CLAUDE_CODE_SHELL_PREFIX) return { ...locked, [SHELL_LOCK_ENV]: file };
  // Nothing may run unlocked where something is to be locked.
  if (own !== undefined || !existsSync(file) || statSync(file).size > 0)
    throw new Error(
      `the crew's shell program cannot run from ${folders.shellPrograms}, so the read-only projects cannot be locked for this session`,
    );
  return env;
}

/** The client's own tools that write a file, by the field that names it. */
const WRITES: Record<string, string> = {
  Edit: "file_path",
  MultiEdit: "file_path",
  Write: "file_path",
  NotebookEdit: "notebook_path",
};

/** Refuses each file a session, or a helper of it, would write in a read-only folder (`readOnlyFolders.ts`). */
export function claudeReadOnlyHook(cwd: string): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    const field = WRITES[input.tool_name];
    const path = field && (input.tool_input as Record<string, unknown> | null)?.[field];
    const refused = typeof path === "string" ? readOnlyRefusal(cwd, path) : undefined;
    return refused
      ? {
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            permissionDecision: "deny",
            permissionDecisionReason: refused,
          },
        }
      : {};
  };
}
