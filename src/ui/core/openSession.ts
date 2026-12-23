// Going to the session of one of the crew: the one door for every button that says so.

/** Whose session: `lane` is a task's id, or `firstmate`. */
export type SessionMember = { groupId: string; lane: string };

/** With terminals it is a tab, which `terminal` shows. A session of Crew's own has no view yet. */
export function openSession(_member: SessionMember, { own, terminal }: { own: boolean; /** In the tab of its project rather than beside what is open. */ inProject?: boolean; terminal: () => void }): void {
  if (!own) terminal();
}
