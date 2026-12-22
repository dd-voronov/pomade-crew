
// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 234
  startsNow: () =>
              "a crewmate starts on it now",
  // upstream line 238
  planned: ({ record, waiting, watched, stop }: { record: { key: string; title: string; id: string }; waiting: string | undefined; watched: { text: string } | undefined; stop: { ok: boolean; text: string } | undefined }) =>
        `Planned ${record.key} "${record.title}" (task_id ${record.id})${waiting ? ` - ${waiting}` : ""}.${watched ? ` ${watched.text}` : ""}${stop ? ` ${stop.ok ? `Recorded that the captain asked ${record.key} to wait.` : stop.text}` : ""}`,
  // upstream line 584
  unchanged: ({ record }: { record: { key: string; id: string } }) =>
            `${record.key || record.id} is unchanged.`,
  // upstream line 619
  updated: ({ now, record, changes, policyNote, wrote, repositoryMove, move, backlog, stopText }: { now: { key: string } | undefined; record: { id: string }; changes: string[]; policyNote: string; wrote: string[]; repositoryMove: { text: string } | undefined; move: { text: string } | undefined; backlog: { text: string } | undefined; stopText: string | undefined }) =>
          `Updated ${now?.key || record.id}: ${changes.join(", ")}.${policyNote ? ` ${policyNote}` : ""}${wrote.length ? ` The app wrote your reason as your line under card ${wrote.join(", ")}, where the captain's merge click ended.` : ""}${repositoryMove ? ` ${repositoryMove.text}` : ""}${move ? ` ${move.text}` : ""}${backlog ? ` ${backlog.text}` : ""}${stopText ? ` ${stopText}` : ""}`,
};
