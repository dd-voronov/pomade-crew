import type { Core } from "@core/index";
import { escapeHtml } from "@shared/cardBodyMarkup";
import type { EngineNote } from "../../../src/engine/contract";

/** A card of the host's own, in plain words. */
export function raiseNote(
  { services }: Core,
  { id, title, paragraphs, task }: EngineNote,
): void {
  services.supervisor.cards.hostCards.raiseHostCard(
    {
      id,
      title,
      meta: "Crew",
      body: paragraphs.map((words) => `<p>${escapeHtml(words)}</p>`).join(""),
      actions: [],
      ...(task === undefined ? {} : { taskId: task }),
    },
    { note: true },
  );
}
