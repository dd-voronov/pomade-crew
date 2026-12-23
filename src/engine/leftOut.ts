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
  /** Of a tool that stays, by its name. */
  fields: Readonly<Record<string, readonly string[]>>;
};

type Part = { why: string } & Partial<EngineLeftOut>;

export const LEFT_OUT_PARTS = {
  integrations: {
    why: "Crew connects no other services.",
    tools: ["integrations", "use_integration"],
    commands: ["pomade-crew-integrations"],
    actions: ["integration-add", "integration-add-mcp", "integration-remove", "integration-settings", "integration-action-rule", "integration-group-rule", "integration-key", "integration-check", "private-site-allow", "delete-outside", "forge-sign-out", "forge-commit-identity"],
  },
  secrets: { why: "Crew keeps no secrets.", tools: ["ask_secret"], commands: ["pomade-crew-secrets"], actions: ["secrets-page"], runbooks: ["bring-secrets"] },
  voice: { why: "Crew has no calls and no dictation.", tools: ["say_on_call"], actions: ["voice-model", "dictation"] },
  computers: {
    why: "Crew works on this Mac alone.",
    tools: ["move_task"],
    commands: ["pomade-crew-files"],
    actions: ["project-runs-on", "device-invite", "device-remove", "device-update", "device-sign-in", "device-address", "device-added-address", "device-tailscale", "device-ability", "device-change-address", "device-forge-sign-in", "home-move", "standby-keep", "keep-home"],
    reads: ["devices.copies", "devices.copy-ready", "devices.move-ready"],
    fields: { app_state: ["computer"], app_change: ["computer"] },
  },
  panels: {
    why: "Crew's screens take no panels and no plugins.",
    tools: ["personalize", "install_plugin", "lint_panel", "place_panel", "capture_panel"],
    actions: ["panel", "panel-remove", "panel-collapse", "plugin-consent"],
  },
  look: {
    why: "Pomade draws Crew's screens and has the settings of their look, sound, keys and start.",
    actions: ["font", "theme", "own-theme", "window-wash", "window-size", "crew-labels", "crew-model-names", "side-by-side-views", "crew-grouping", "card-size", "key-reminders", "language", "usage-unit", "ambient-music", "ambient-own-style", "ambient-away", "start-at-login", "show-in-dock", "notifications", "show-task", "show-settings"],
    reads: ["ambient.own-style", "theme.own-theme", "keyboard.keys"],
  },
  updates: { why: "Pomade updates Crew.", actions: ["show-whats-new"], reads: ["update.status"] },
  accounts: {
    why: "Crew runs on the one account of its own folder, and asks no provider about it.",
    actions: ["custom-connection", "custom-connection-file", "decision-key", "decision-model", "firstmate-account", "refresh-usage", "account-rename", "account-pause", "account-prefer", "account-use-on", "account-keep-going", "account-disconnect", "account-budget", "account-use-reset", "account-use-saved-resets", "allowance-reader-offer"],
  },
  tags: { why: "Crew has no decision model to judge a task's tags.", actions: ["project-tags", "project-tag-check"] },
  batches: { why: "Crew merges each change by itself.", actions: ["project-batch-answer", "project-batch-control"], runbooks: ["batches"] },
  settings: {
    why: "Crew has no page of its settings where this is done.",
    actions: ["project-file-apply", "automation-notes", "automation-apply", "kept-job-forget", "purge", "crew-actions", "hooks"],
  },
  home: { why: "Crew reads nothing from a person's own Infinitary folder.", actions: ["personal-resources", "runbook-copy"] },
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
  fields: Object.assign({}, ...parts.map((part) => part.fields)) as EngineLeftOut["fields"],
};
