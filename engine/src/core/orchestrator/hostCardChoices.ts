/**
 * Choices on the first mate's cards which the host carries out
 * (`HostCapabilities.cardChoices`): it knows them by an action's id and reads
 * what to do from the card the captain saw.
 */
export type HostCardChoices = {
  /** Why a card with these actions cannot be shown, for the first mate. */
  refusal(actionIds: readonly string[], body: string): string | undefined;
  /** The captain pressed it: what came of it, a sentence for the first mate; undefined when the choice is not the host's. Never throws. */
  chosen(actionId: string, body: string): string | undefined;
};
