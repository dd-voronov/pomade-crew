/**
 * What a team lead on Claude keeps when its conversation folds, handed to the
 * client as the first mate's words are (`firstmateSummary.ts`). A lead works
 * on files too, so these headings stand beside the client's nine sections
 * instead of in their place.
 */
// i18n-exempt: served to a team lead's model, never shown
export const LEAD_SUMMARY_INSTRUCTIONS = `This conversation is a team lead's: it works on its task itself and leads crewmates of its own. Keep the nine sections above, and add these six after them, under exactly these headings:

10. The plan as agreed: each step, marked done, under way or left, with what was decided about it.
11. The captain's rulings: every choice and preference the captain stated, quoted whole in the captain's words.
12. Open questions and promises: what you asked and have no answer to, and each thing you said you would do and have not yet, to the captain, the first mate or a crewmate.
13. My crew: one line for each open task, with its key, what it does, what you wait for from it, and what you do when it reports. Name the closed ones only where their result is still to be used, with that result.
14. The state of my branch: what is committed, what is not, what is merged, waiting or in conflict; after the merge, whether the captain has tested it and what is left of the closing work.
15. Next step: the one step you take next.

The summary is your only memory of this conversation once it folds. A crewmate's report you haven't used yet is lost unless it stands here.`;
