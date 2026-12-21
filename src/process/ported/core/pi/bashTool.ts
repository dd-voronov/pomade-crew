import { Type } from "../../../local/typebox.ts";

/**
 * The event-driven bash tool (R2): Crew-owned, replacing blocking bash.
 * A command that finishes within the 3-second cap returns its output like
 * ordinary bash; anything longer continues as a background job whose EXIT
 * wakes the owning session - the Firstmate agent through the durable inbox,
 * a Pi crewmate as its next turn. Nothing polls, and no tool call can hold
 * the agent away from the user (the captain's round-2 requirement).
 *
 * Confinement is deliberately Pi-native (captain decision): the command
 * runs from the session's own working directory with no jail or sandbox;
 * the system prompt steers use, the tool does not.
 */

const BASH_PARAMETERS = Type.Object({
  command: Type.String({ description: "The command, run with bash -c" }),
  background: Type.Optional(Type.Boolean({ description: "Start as a background job immediately" })),
  // The line the task's record shows for this call (docs/task-record.md,
  // "A crewmate's actions"); the command does not read it.
  description: Type.Optional(
    Type.String({
      description:
        'What the command does, in one short line of plain words in the active voice, such as "Run the unit tests". The task\'s record shows it to the captain.',
    }),
  ),
});


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 43
  {
    name: "bash",
    label: "Bash",
    description: [
      "Run a shell command. Finishes within 3 seconds: you get the output now.",
      "Longer: it continues as a background job and its result reaches you as a",
      "later message when the process exits - so end your turn instead of",
      "waiting. Pass background true for known-long commands (builds, test",
      "suites, watchers); a blocking waiter is a fine way to be woken by an",
      "outside event.",
    ].join(" "),
    parameters: BASH_PARAMETERS,
  },
];
