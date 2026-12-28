// The tool inventory: every tool the ported process names or serves, who Infinitary serves it to at
// the pin, what it does, and the step of the plan (pomade P-038) that delivers it to Crew's agents.
// The one-line "does" and the notes are Crew's own words for its readers; no agent is served them.
//
// Steps: 2 cards, 4 the Crew command, 5 Group Leaders, 6 limits and model choice, 8 own agent sessions,
// 9 strict steps, 10 other providers through Pi. A tool whose step is a judgment says why in its note.

import type { InventoryEntry } from "./types.ts";

const FM = ["first mate"] as const;
const CM = ["crewmate"] as const;
const BOTH = ["first mate", "crewmate"] as const;

/** A crewmate tool the Crew command carries as a verb (`pomade-crew-<noun> <verb>`, the ported registry). */
const COMMAND_VERB = "A crewmate calls it as a verb of the Crew command, so the command delivers it.";

export const TOOL_INVENTORY: readonly InventoryEntry[] = [
  // Cards.
  { name: "emit_card", servedTo: BOTH, does: "Shows a card to the captain, or revises one by its id.", step: 2 },
  { name: "close_card", servedTo: BOTH, does: "Withdraws a card of the caller's own that no longer applies.", step: 2 },
  { name: "reply", servedTo: CM, does: "Writes a line in a card's thread.", step: 2, note: "Judgment: a card thread is the card view's; its command verb rides step 4." },
  {
    name: "revise_required_action",
    servedTo: CM,
    does: "Corrects the words of a required action on a card.",
    step: 2,
    note: "Judgment: required actions are part of the card's format; its command verb rides step 4.",
  },

  // The crewmate's record, through the Crew command.
  { name: "report", servedTo: CM, does: "Reports finished work, findings or blockers to the first mate.", step: 4, note: COMMAND_VERB },
  { name: "note_progress", servedTo: CM, does: "Puts one line, and the plan's dots, on the task's timeline.", step: 4, note: COMMAND_VERB },
  { name: "file_followup", servedTo: CM, does: "Files a defect or risk found outside the task as a task of its own.", step: 4, note: COMMAND_VERB },
  {
    name: "tasks",
    servedTo: BOTH,
    does: "Queries the task record: one task by key, or a list by filters.",
    step: 4,
    note: "Judgment: a crewmate's first reach is its command verb (step 4); the first mate's comes with step 5.",
  },
  { name: "start_program", servedTo: CM, does: "Starts a program: a script that files a task's parts as tasks.", step: "none" },

  // Where the project lives. Not ported: a crewmate has a shell, and nothing of Infinitary's hold on a write is behind `gh`.
  { name: "read_workflow", servedTo: CM, does: "Reads CI workflow runs and their logs.", step: "none", replacedBy: "`gh run view`" },
  { name: "download_artifact", servedTo: CM, does: "Downloads a CI run's artifact.", step: "none", replacedBy: "`gh run download`" },
  { name: "github_read", servedTo: CM, does: "Reads where the project lives: issues, pull requests, files, releases.", step: "none", replacedBy: "`gh`, and `pomade-git` for the repository itself" },
  {
    name: "github_write",
    servedTo: CM,
    does: "Writes where the project lives, held by the captain's approval.",
    step: "none",
    replacedBy: "`gh`; nothing holds it, so the ported texts tell the crewmate to ask with a card first",
  },

  // Changes and their gates.
  {
    name: "prepare_change",
    servedTo: CM,
    does: "Prepares a change's two-tier story without showing a card.",
    step: 9,
    note: "Judgment: the saved story and its checks are Infinitary's strict delivery; the command verb rides step 4.",
  },
  {
    name: "open_change",
    servedTo: CM,
    does: "Opens a pull or merge request from the saved story.",
    step: 9,
    note: "Judgment: as prepare_change.",
  },
  {
    name: "check_change",
    servedTo: CM,
    does: "Reads a pull request's checks, runs and mergeability.",
    step: 9,
    note: "Judgment: as prepare_change.",
  },
  {
    name: "show_merge_card",
    servedTo: CM,
    does: "Prepares, publishes and shows a change's merge card in one call.",
    step: 9,
    note: "Judgment: a merge card is a card (step 2), but what it gates is the strict delivery.",
  },

  // The Group Leader and its crew.
  { name: "spawn_crewmate", servedTo: FM, does: "Commissions a crewmate for a piece of work.", step: 5 },
  { name: "steer_crewmate", servedTo: FM, does: "Sends guidance to a running crewmate.", step: 5 },
  { name: "interrupt_crewmate", servedTo: FM, does: "Stops a crewmate's current turn.", step: 5, note: "Not built: `pomade-crew stop` ends the turn and the session with it, and `pomade-crew pause` has the crewmate end its turn itself." },
  { name: "settle_task", servedTo: FM, does: "Settles a task: merges its pull request, or closes it with its outcome.", step: 5, note: "A verb, `settle`, for discard and done. A merge is the captain's press on the merge card, and the verb refuses it with those words, unless a first mate names a standing direction the captain approved." },
  { name: "crew_status", servedTo: FM, does: "Reads the crew's tasks, their state and CI.", step: 5, note: "A verb, `status`, over the tasks' files; CI is not read." },
  { name: "create_task", servedTo: FM, does: "Files a task, started now, queued or on request.", step: 5, note: "A verb, `create`, which files it on request or queued; `start` starts one at once." },
  { name: "update_task", servedTo: FM, does: "Changes a task: its words, policy, holds or start.", step: 5, note: "A verb, `update`. Crew has no holds and no priorities, so their fields are left out." },
  { name: "link_tasks", servedTo: FM, does: "Records a link between two tasks.", step: 5, note: "A verb, `link`." },
  { name: "open_work", servedTo: FM, does: "Reads what is still open: the captain's messages and open cards.", step: 5, note: "Waits: half of it is the captain's messages to the first mate's own session, which Crew does not keep. `pomade-crew-card list` has the open cards and `pomade-crew list` the open tasks." },
  { name: "locate_project", servedTo: FM, does: "Finds a named project on disk or where it is hosted.", step: 5 },
  { name: "supervision_log", servedTo: FM, does: "Reads the triaged routine events of the crew, newest first.", step: 5, note: "Waits: Crew keeps no log of what a first mate's supervision triaged. `pomade-crew show` has one task's history." },
  {
    name: "flag_missed_escalation",
    servedTo: FM,
    does: "Labels an escalation the first mate missed, on the captain's word.",
    step: 5,
    note: "Judgment: a label on the first mate's own supervision.",
  },
  { name: "flag_duplicate", servedTo: FM, does: "Labels a card the captain confirmed a duplicate.", step: 5 },
  {
    name: "read_more",
    servedTo: FM,
    does: "Reads on in a long tool answer cut into pages.",
    step: 5,
    note: "Judgment: served with the first mate's paged answers; step 8 may make it every session's.",
  },
  {
    name: "app_command",
    servedTo: BOTH,
    does: "Runs a line of the app's commands where no shell reaches the app.",
    step: 4,
    note: "The first mate's (served while its tools are commands) is ported. A crewmate's, for a seat whose shell cannot carry the commands, waits: its words are completed inside the code that builds it (manifest row of src/core/axi/crewCommandTool.ts).",
  },
  {
    name: "read_project_file",
    servedTo: FM,
    does: "Reads a file of a project, by lines.",
    step: 5,
    note: "Held only by a first mate on commands, as a verb of its project command.",
  },
  {
    name: "search_project",
    servedTo: FM,
    does: "Searches a project's files for text.",
    step: 5,
    note: "Held only by a first mate on commands, as a verb of its project command.",
  },
  {
    name: "app_state",
    servedTo: FM,
    does: "Reads the app's actions: their schemas, current values and who may act.",
    step: "none",
    note: "No step delivers it, and step 5 needs it: a first mate reads its group's state through it.",
  },
  { name: "app_change", servedTo: FM, does: "Applies one of the app's own catalog actions.", step: 5, note: "Judgment: of its actions Crew has those on standing directions, `pomade-crew direction`, and on a project's rigor, delivery and access and the models by difficulty, `pomade-crew settings`, and the one that sets up a project in its own group, `pomade-crew project`, on the captain's press. No step delivers the others." },

  // Infinitary's own features, which no step brings to Crew.
  { name: "move_task", servedTo: FM, does: "Moves a task to another computer.", step: "none", note: "Judgment: Crew runs work on one computer." },
  { name: "schedule_prompt", servedTo: FM, does: "Schedules a prompt for the first mate at a time or on a repeat.", step: "none", note: "Judgment: no step schedules a first mate's own turns." },
  { name: "cancel_schedule", servedTo: FM, does: "Cancels a scheduled prompt.", step: "none", note: "As schedule_prompt." },
  {
    name: "knowledge",
    servedTo: BOTH,
    does: "Searches the captain's knowledge: concepts, findings and saved sources.",
    step: "none",
    note: "Judgment: Infinitary's own knowledge store; Pomade keeps knowledge elsewhere.",
  },
  { name: "record_knowledge", servedTo: BOTH, does: "Records a concept, finding or source in the captain's knowledge.", step: "none", note: "As knowledge." },
  {
    name: "integrations",
    servedTo: BOTH,
    does: "Lists the captain's integrations and their actions.",
    step: "none",
    note: "Judgment: Infinitary's own integrations; a crewmate holds it only as an unsafe data reader.",
  },
  { name: "use_integration", servedTo: BOTH, does: "Runs an integration's action.", step: "none", note: "As integrations." },
  { name: "ask_secret", servedTo: FM, does: "Asks the captain to keep a key, token or password in Secrets.", step: "none", note: "Judgment: Infinitary's own secret keeping." },
  { name: "say_on_call", servedTo: FM, does: "Speaks the first mate's answer on a live call.", step: "none" },
  { name: "correction_case", servedTo: FM, does: "Handles a correction the captain flagged, as its review wake says.", step: "none", note: "Judgment: Infinitary's own decision record." },
  { name: "personalize", servedTo: FM, does: "Changes the app itself on the captain's word, such as removing a panel.", step: "none" },
  { name: "install_plugin", servedTo: FM, does: "Adds a panel or runbook from npm, a git address or a folder, on the captain's word.", step: "none" },
  { name: "lint_panel", servedTo: CM, does: "Checks a live side panel of the personal workspace.", step: "none" },
  { name: "place_panel", servedTo: CM, does: "Places a live side panel in the personal workspace.", step: "none" },
  { name: "capture_panel", servedTo: CM, does: "Captures a live side panel as a picture.", step: "none" },
  { name: "web_read", servedTo: CM, does: "Reads a public web page as text, for an unsafe data reader.", step: "none", note: "Judgment: Crew has no unsafe data reader." },
  {
    name: "web_search",
    servedTo: CM,
    does: "Searches the web without a browser.",
    step: "none",
    note: "Judgment: the routed search is Infinitary's own; the Codex variant, on a Pi session routed to Codex, would come with step 10.",
  },
  { name: "generate_image", servedTo: CM, does: "Makes a picture through the captain's image subscription.", step: "none" },

  // A Pi session's shell and files.
  {
    name: "bash",
    servedTo: CM,
    does: "Runs a shell command; a long one goes on as a background job that wakes the crewmate.",
    step: 10,
    note: "Infinitary's own bash, replacing Pi's in a Pi session; a session on the Claude Agent SDK (step 8) has the SDK's.",
  },
  ...(["read", "edit", "write", "grep", "find", "ls"] as const).map(
    (name): InventoryEntry => ({
      name,
      servedTo: CM,
      does: `Pi's own ${name} tool, in a Pi session with a shell.`,
      step: 10,
      note: "Pi's words, not Infinitary's: nothing of it is ported.",
    }),
  ),
];
