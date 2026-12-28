/**
 * What a call of the app's own tools did, in the words a person reads beside the tool's name in a session.
 * Each is said of the agent whose session it is. Imports nothing, so that the host's tests can hold it to its list of tools.
 */
export const OWN_TOOL_LINES: Readonly<Record<string, string>> = {
  emit_card: "Put up a card",
  close_card: "Took a card down",
  send_back_request: "Sent a request back, for another group",
  tasks: "Looked at the tasks",
  spawn_crewmate: "Started a crewmate",
  steer_crewmate: "Sent a crewmate a message",
  interrupt_crewmate: "Stopped a crewmate's turn",
  settle_task: "Closed a task's work",
  crew_status: "Looked at how the crew's work stands",
  create_task: "Filed a task",
  update_task: "Changed a task",
  link_tasks: "Linked tasks",
  open_work: "Looked at what is still open",
  locate_project: "Looked for a project's folder",
  read_project_file: "Read a project's file",
  search_project: "Searched a project's files",
  supervision_log: "Looked at what was noticed about the crew",
  flag_missed_escalation: "Noted a task that needed a stronger model",
  flag_duplicate: "Noted a card that asked again",
  correction_case: "Looked into an answer that was corrected",
  app_state: "Looked at the group's settings",
  app_change: "Changed the group's settings",
  read_more: "Read the rest of a long answer",
  report: "Handed over its work",
  reply: "Answered under a card",
  note_progress: "Said where it is",
  file_followup: "Filed what it found on the side",
  revise_required_action: "Changed a step it asked you for",
  start_program: "Started a script",
  start_crewmate: "Started a crewmate of its own",
  write_to_crewmate: "Wrote to one of its crew",
  stop_crewmate: "Stopped one of its crew",
  close_crewmate: "Closed a task of its crew",
  merge_crewmate: "Merged work of its crew into its branch",
  answer_card: "Answered a card of its crew",
  raise_card: "Passed a card of its crew on to you",
  my_crew: "Looked at how its crew stands",
  tell_first_mate: "Wrote to the first mate",
  start_specialist: "Started a specialist",
  show_result: "Showed its result",
  run_outside: "Ran what the captain allowed",
  show_test_card: "Asked you to test its work",
  finish_work: "Ended its task",
  prepare_change: "Wrote what its change is about",
  show_merge_card: "Put up its merge card",
  open_change: "Opened its pull request",
  check_change: "Looked at its checks and reviews",
  read_workflow: "Read a run on GitHub",
  download_artifact: "Took a file from a run on GitHub",
  github_read: "Read on GitHub",
  github_write: "Wrote on GitHub",
  web_read: "Read a web page",
};

/** The same for the client's own tools that write no line of their own. */
export const CLIENT_TOOL_LINES: Readonly<Record<string, string>> = {
  Agent: "Started a helper",
  AskUserQuestion: "Asked a question",
  CronCreate: "Set a time to run something",
  CronDelete: "Took away a time to run something",
  CronList: "Looked at what runs at set times",
  EnterWorktree: "Went to a working copy of its own",
  ExitWorktree: "Left its own working copy",
  Monitor: "Watched a command that goes on",
  SendMessage: "Wrote to a helper",
  Skill: "Loaded a skill",
  Task: "Started a helper",
  TaskOutput: "Read what runs in the background",
  TaskStop: "Stopped what ran in the background",
  TodoWrite: "Updated its list of steps",
  ToolSearch: "Looked up its tools",
};

const SETTLED: Readonly<Record<string, string>> = {
  "merge-pr": "Asked to merge a task's work",
  land: "Asked to merge a task's work",
  discard: "Discarded a task's work",
  done: "Closed a task",
};

/** The line of one call of the app's own; undefined for any other tool. */
export function ownToolLine(name: string, args: Readonly<Record<string, unknown>>): string | undefined {
  const settled = name === "settle_task" ? SETTLED[String(args.mode)] : undefined;
  return settled ?? OWN_TOOL_LINES[name];
}
