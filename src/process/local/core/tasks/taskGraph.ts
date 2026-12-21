// Crew's stand-in for the settle refusal type the ported wakes read from upstream
// `src/core/tasks/taskGraph.ts`, the task graph's mechanism.

type SettleTaskRef = { id: string; key: string; title: string };

type SettleWay = { label: string } & (
  | { tool: "settle_task" | "update_task" | "link_tasks" | "app_change"; args: Record<string, unknown> }
  | { effect: unknown }
  | { card: { id: string; action: string } }
);

export type SettleRefusal = {
  refused: "children-open" | "waits-on" | "unlanded-work" | "autonomy-off" | "not-signed-in";
  task: SettleTaskRef;
  tasks: SettleTaskRef[];
  ways: SettleWay[];
  text: string;
};
