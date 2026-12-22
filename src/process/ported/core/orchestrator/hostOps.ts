import { softHoldWords } from "@shared/holds";
import { seatTool, seatWords } from "../axi/appToolWords";
import type { TaskRecord } from "../../../local/core/storage/taskRecords.ts";
import { describeStatus } from "../../../local/core/orchestrator/settleService.ts";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 71
  startWaits: ({ handle, named }: { handle: string; named: string[] }) =>
  `Cannot start ${handle} now: it waits on ${named.join(", ")}.`,
  // upstream line 80
  startWaitsOpen: ({ waits }: { waits: string }) =>
    `${waits} It starts when that work closes, once its start policy is when-ready. When only part of that work gives what it needs, split that part into its own task or fold this task into it; remove a wait with ${seatTool("link_tasks")} remove only when it names the wrong task. Dropping a blocker never clears its wait. ${seatWords(softHoldWords("start-waits", "firstmate"))}`,
  // upstream line 85
  startWaitsDropped: ({ waits, plural, dead, edges, rest }: { waits: string; plural: (list: TaskRecord[]) => string; dead: TaskRecord[]; edges: string; rest: string }) =>
  `${waits} Dropped work never clears a wait: remove the dead edge${plural(dead)} ${edges} with ${seatTool("link_tasks")} remove${rest}.`,
  // upstream line 916
  startNotOpen: ({ handle, record, audience }: { handle: string; record: TaskRecord; audience: string }) =>
      `Cannot start ${handle} now: it is ${describeStatus(record)}, not queued work.${record.status === "dropped" ? (audience === "tool" ? ` On the captain’s request, file its work again with ${seatTool("create_task")}.` : " Use Start again on its record to create a replacement.") : ""}`,
  // upstream line 924
  startUnderWay: ({ handle }: { handle: string }) =>
      `${handle} is already starting.`,
};
