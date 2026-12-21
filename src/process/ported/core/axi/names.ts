
/**
 * The one tool that carries a line of the app's commands where no shell can
 * reach the app: the first mate's (`seatCommands.ts`), and a crewmate's
 * (`crewCommandTool.ts`) when it is a Claude crewmate under a Claude Code
 * policy that requires its sandbox for every command, an unsafe data reader,
 * or one whose computer has no task channel.
 */
export const APP_COMMAND_TOOL_NAME = "app_command";

