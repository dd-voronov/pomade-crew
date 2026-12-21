
/**
 * The Firstmate's tool set as the self-source map records it, in
 * registration order (`buildFirstmateTools`, which binds each entry
 * to the host). The
 * self-source generator reads it here, beside the crewmate tool spec, and
 * its test pins it against the live agent's tools on both runtimes, so a
 * change to the set stays deliberate.
 *
 * Contract v2: no bash or direct filesystem reads; locate_project
 * remains a typed operation; CI state rides crew_status. flag_missed_escalation (PoC-2
 * C3) is the confirmed missed-escalation label. The task graph
 * (task-system P2) adds four: create_task, update_task, link_tasks, and the
 * tasks query. flag_duplicate (interaction P1 WI-14) is the captain's
 * confirmed duplicate-card label. recall_decision left with the park
 * machinery (cards/tasks/agents P0, contract v1.5). personalize (talk-to-
 * personalize Step 1) applies the captain's preferences about the app
 * itself. install_plugin (one plugin vehicle, Phase A) stages a panel from
 * elsewhere behind the host's consent card. knowledge and record_knowledge
 * (docs/knowledge.md) serve every build.
 */
export const FIRSTMATE_TOOLS: readonly { name: string; module: string }[] = [
  { name: "emit_card", module: "src/core/pi/cardTool.ts" },
  { name: "close_card", module: "src/core/pi/cardTool.ts" },
  { name: "spawn_crewmate", module: "src/core/pi/crewTools.ts" },
  { name: "steer_crewmate", module: "src/core/pi/crewTools.ts" },
  { name: "interrupt_crewmate", module: "src/core/pi/crewTools.ts" },
  { name: "settle_task", module: "src/core/pi/crewTools.ts" },
  { name: "move_task", module: "src/core/pi/crewTools.ts" },
  { name: "crew_status", module: "src/core/pi/crewTools.ts" },
  { name: "create_task", module: "src/core/pi/taskTools.ts" },
  { name: "update_task", module: "src/core/pi/taskTools.ts" },
  { name: "link_tasks", module: "src/core/pi/taskTools.ts" },
  { name: "tasks", module: "src/core/pi/taskTools.ts" },
  { name: "locate_project", module: "src/core/pi/locateTool.ts" },
  { name: "schedule_prompt", module: "src/core/pi/scheduleTools.ts" },
  { name: "cancel_schedule", module: "src/core/pi/scheduleTools.ts" },
  { name: "open_work", module: "src/core/pi/openWorkTool.ts" },
  { name: "supervision_log", module: "src/core/pi/supervisionTools.ts" },
  { name: "flag_missed_escalation", module: "src/core/pi/supervisionTools.ts" },
  { name: "flag_duplicate", module: "src/core/pi/supervisionTools.ts" },
  { name: "knowledge", module: "src/core/knowledge/knowledgeTools.ts" },
  { name: "record_knowledge", module: "src/core/knowledge/knowledgeTools.ts" },
  { name: "integrations", module: "src/core/pi/integrationTools.ts" },
  { name: "use_integration", module: "src/core/pi/integrationTools.ts" },
  { name: "ask_secret", module: "src/core/pi/secretTools.ts" },
  { name: "say_on_call", module: "src/core/pi/callTool.ts" },
  { name: "correction_case", module: "src/core/pi/correctionTool.ts" },
  { name: "app_state", module: "src/core/pi/appTools.ts" },
  { name: "app_change", module: "src/core/pi/appTools.ts" },
  { name: "personalize", module: "src/core/pi/personalizeTool.ts" },
  { name: "install_plugin", module: "src/core/pi/pluginTools.ts" },
  { name: "read_more", module: "src/core/session/answerPages.ts" },
];
