
// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 936
  directionLine: () =>
    "Add, replace or remove one of the captain's standing directions on your own judgment of what they want, whatever began the turn: their words, their choice on any card, a click. why is the reason for one of your own, which the captain reads beside it. add takes text and scope: everywhere (Everywhere: you and every crewmate read it, in every group, for how work is done), group (you and every crewmate of your group), captain (First mate only: no crewmate reads it, for how you run the work, such as routing, merges and starts) or a project id (you and that project's crewmates). A heard direction is a yes wherever a crewmate reads it. replace takes id and text, and scope to move it; widening to everywhere needs from, the captain's own words or click; remove takes id. One the captain approved is replaced or removed only with from; on your own idea, ask on a card first. from cites where the captain's own words for this change were heard: a card's id for their reply or click there, or message:<id> for a message of theirs to you; the host checks them and saves it as approved, and refuses a citation it cannot find, saving nothing. Leave from out to save it as new, on your judgment alone: it guides work at once as an instruction, and is no yes. The captain keeps or dismisses it. Never add again what they dismissed or deleted: list shows it. You apply them with your tools, and when you cannot do what one asks, tell the captain that nothing follows it.",
  // upstream line 968
  savedUnheard: ({ id, direction }: { id: string; direction: { scopeName: string } }) =>
            `Saved ${id} (new; scope: ${direction.scopeName}) without a citation: it is not heard from the captain, so it guides work as an instruction, is no yes, and passes no hold. To mark it heard, replace it citing from.`,
  // upstream line 973
  revisedUnheard: ({ id, direction }: { id: string; direction: { scopeName: string } }) =>
              `Replaced it with ${id} (new; scope: ${direction.scopeName}) without a citation: it is not heard from the captain, so it is no yes and passes no hold. To mark it heard, replace it citing from.`,
};
