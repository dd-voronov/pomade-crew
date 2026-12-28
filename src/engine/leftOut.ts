// What of Infinitary its agents don't get in Crew, by the engine's own names (`engine/src/core/leftOut.ts`), part by
// part. The engine takes these away where it puts an agent's tools together. The sentences that named them are in
// `engine-exceptions/`; what stays, and who has it, is in `docs/engine-tools.md`.

/** By the engine's own names. */
export type EngineLeftOut = {
  tools: readonly string[];
  /** Of a crewmate's shell. */
  commands: readonly string[];
  /** Of `app_change`, as `app_state` lists them. */
  actions: readonly string[];
  /** Of `app_state`. */
  reads: readonly string[];
  /** Built-in ones, by folder. */
  runbooks: readonly string[];
  /** Parts of what the Group Leader is sent about its group with a message. */
  context: readonly string[];
  /** Right under a project's `.crew`. */
  projectFiles: readonly string[];
  /** Where a card's button would lead: its press is an answer to who put the card up. */
  opens: readonly string[];
  /** Of a tool that stays, by its name. */
  fields: Readonly<Record<string, readonly string[]>>;
};

type Part = { why: string } & Partial<EngineLeftOut>;

export const LEFT_OUT_PARTS = {
  integrations: {
    why: "Crew connects no other services.",
    tools: ["integrations", "use_integration"],
    commands: ["pomade-crew-integrations"],
    actions: ["integration-add", "integration-add-mcp", "integration-remove", "integration-settings", "integration-action-rule", "integration-group-rule", "integration-key", "integration-check", "private-site-allow", "delete-outside", "forge-sign-out", "forge-commit-identity", "inbox-link", "private-site-remove"],
    context: ["integrations"],
  },
  secrets: { why: "Crew keeps no secrets.", tools: ["ask_secret"], commands: ["pomade-crew-secrets"], actions: ["secrets-page", "secret-end-read"], runbooks: ["bring-secrets"] },
  voice: { why: "Crew has no calls and no dictation.", tools: ["say_on_call"], actions: ["voice-model", "dictation"] },
  computers: {
    why: "Crew works on this Mac alone.",
    tools: ["move_task"],
    opens: ["devices"],
    commands: ["pomade-crew-files"],
    actions: ["project-runs-on", "device-invite", "device-remove", "device-update", "device-sign-in", "device-address", "device-added-address", "device-tailscale", "device-ability", "device-change-address", "device-forge-sign-in", "home-move", "standby-keep", "keep-home", "home-move-cancel", "copy-stop", "device-rename", "device-keep", "device-fix-work", "device-try-again", "device-restart"],
    reads: ["devices.copies", "devices.copy-ready", "devices.move-ready"],
    fields: { app_state: ["computer"], app_change: ["computer"], create_task: ["placement_requirements"], update_task: ["runs_on", "placement_requirements"], spawn_crewmate: ["placement_requirements"] },
  },
  panels: {
    why: "Crew's screens take no panels and no plugins, and it has no personal workspace to build them in. A lesson ends in a panel.",
    tools: ["personalize", "install_plugin", "lint_panel", "place_panel", "capture_panel"],
    commands: ["pomade-crew-panel"],
    fields: { spawn_crewmate: ["personal_ui"] },
    runbooks: ["lessons"],
    actions: ["panel", "panel-remove", "panel-collapse", "plugin-consent", "panels-switch", "panel-retry", "panel-ask-again"],
    context: ["surfaces"],
  },
  look: {
    why: "Pomade draws Crew's screens and has the settings of their look, sound, keys and start.",
    actions: ["font", "theme", "own-theme", "window-wash", "window-size", "crew-labels", "crew-model-names", "side-by-side-views", "crew-grouping", "card-size", "key-reminders", "language", "usage-unit", "ambient-music", "ambient-own-style", "ambient-away", "start-at-login", "show-in-dock", "notifications", "show-task", "show-settings"],
    reads: ["ambient.own-style", "theme.own-theme", "keyboard.keys"],
  },
  schedules: {
    // A card's Not until, a task's hold and the heartbeat need none of these. Neither do a kept job's actions, whose
    // read is `automation.kept`.
    why: "Pomade Runner has the family's schedules.",
    tools: ["schedule_prompt", "cancel_schedule"],
    actions: ["automation-edit", "automation-state", "automation-pause-all", "automation-delete", "automation-notes", "automation-apply"],
    reads: ["automation.history", "automation.rule", "automation.preview", "automation.list"],
    context: ["schedules"],
    // A rule that a project's repository declares.
    projectFiles: ["rules"],
  },
  roles: {
    why: "Crew itself gives a role its file (`src/backend/engine/instructions.ts`). The engine would tell the Group Leader that it reads no such file.",
    projectFiles: ["roles"],
  },
  knowledge: {
    // The standing directions are kept in the same place of the engine and stay, `knowledge.directions` too.
    why: "Knowledge is kept outside Crew.",
    tools: ["knowledge", "record_knowledge"],
    commands: ["pomade-crew-knowledge"],
    reads: ["knowledge.collections", "knowledge.graph", "knowledge.concepts", "knowledge.findings", "knowledge.entry"],
    context: ["saved_knowledge"],
  },
  itself: {
    why: "Infinitary's own first start, its window's project filter, its picture of the year and its source: a group is Crew's filter, and Crew packs no source for its agents.",
    opens: ["wrapped"],
    context: ["introduction", "project_filter", "self_source", "self_source_facts"],
  },
  projects: {
    // A project comes in through Crew's list, and GitHub's sign-in is `gh`'s own.
    why: "A group's leader has its group's projects, and looks for no others on the Mac or on GitHub.",
    tools: ["locate_project"],
    opens: ["projects"],
  },
  cleanup: { why: "Crew doesn't clean up the Mac.", runbooks: ["computer-cleanup"] },
  updates: { why: "Pomade updates Crew.", actions: ["show-whats-new", "release-page", "update-channel", "update-check"], reads: ["update.status"] },
  accounts: {
    why: "Crew runs on the one account of its own folder, and asks no provider about it.",
    actions: ["custom-connection", "custom-connection-file", "decision-key", "decision-model", "firstmate-account", "refresh-usage", "account-rename", "account-pause", "account-prefer", "account-use-on", "account-keep-going", "account-disconnect", "account-budget", "account-use-reset", "account-use-saved-resets", "allowance-reader-offer", "account-sign-in", "models-check", "decision-use-off"],
  },
  tags: { why: "Crew has no decision model to judge a task's tags.", fields: { create_task: ["tags"], update_task: ["tags"] }, actions: ["project-tags", "project-tag-check"] },
  batches: { why: "Crew merges each change by itself.", actions: ["project-batch-answer", "project-batch-control"], reads: ["batches.list"], runbooks: ["batches"] },
  settings: {
    why: "Crew has no page of its settings where this is done.",
    actions: ["project-file-apply", "kept-job-forget", "purge", "crew-actions", "hooks", "diagnostics", "contribution", "sharing-ask"],
  },
  home: { why: "Crew's agents take no skills from the Owner's home, and Crew moves nothing in from another program.", actions: ["personal-resources"], runbooks: ["from-firstmate"] },
  feedback: { why: "It writes to Infinitary's makers.", commands: ["pomade-crew-feedback"], runbooks: ["feedback"] },
} as const satisfies Record<string, Part>;

const parts: readonly Part[] = Object.values(LEFT_OUT_PARTS);
const all = (names: (part: Part) => readonly string[] | undefined): string[] => parts.flatMap((part) => names(part) ?? []);

export const LEFT_OUT: EngineLeftOut = {
  tools: all((part) => part.tools),
  commands: all((part) => part.commands),
  actions: all((part) => part.actions),
  reads: all((part) => part.reads),
  runbooks: all((part) => part.runbooks),
  context: all((part) => part.context),
  projectFiles: all((part) => part.projectFiles),
  opens: all((part) => part.opens),
  // Two parts may take fields from one tool.
  fields: parts.reduce<Record<string, readonly string[]>>((all, { fields = {} }) => ({ ...all, ...Object.fromEntries(Object.entries(fields).map(([tool, names]) => [tool, [...(all[tool] ?? []), ...names]])) }), {}),
};
