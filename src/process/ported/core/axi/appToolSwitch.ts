
/**
 * Claude's commands note says this (`crewmateBackendNote`): its client's Bash call takes an
 * optional description, which a session wrote on most lines calling the app's tool commands at
 * about 150 output tokens a trial (INF-13677). The line names only the commands listed as the
 * app's tools (`APP_TOOL_COMMANDS`), whose verb and flags say what the call does: the crew
 * transcript names any task command by its command and verb and shows a written description as
 * the line's reading, so a load run or browser line keeps the description that names what it ran.
 * The action gate leaves the description out of its pass and key.
 */
// i18n-exempt: served to the crew in English
export const CLAUDE_TASK_COMMAND_DESCRIPTION_LINE =
  "A bash call running only commands listed as the app's tools needs no description: its command line says what it does.";

