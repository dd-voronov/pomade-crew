/** How a direction change refused on its cited words begins. */
// i18n-exempt: a refusal served to the first mate, never shown to a person
export const DIRECTION_REFUSED = "Direction refused: nothing was saved.";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 139
  mergeClick: () =>
    "The captain's click on a merge is consent to that merge, never words about a direction.",
  // upstream line 148
  noCard: ({ cited }: { cited: string }) =>
    `There is no card "${cited}"; pass from as the id of the card the captain replied under or clicked.`,
  // upstream line 150
  silentCard: ({ title }: { title: string }) =>
    `The record holds no words of the captain's on card "${title}": no reply in its thread and no click on its buttons.`,
};
