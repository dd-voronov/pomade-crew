import { SPECIALIST_TOOLS } from "../axi/specialistTools";

export type SpecialistFacts = {
  name: string;
  where: "worktree" | "folder" | "none";
  tools: readonly ("web" | "browser" | "github")[];
  /** What the captain wants on its result card. */
  card?: string;
  /** A team lead started it, or stands over its task: the lead takes the result, and no note is kept. */
  isUnderLead?: boolean;
};

const placeWords = (isUnderLead: boolean): Record<SpecialistFacts["where"], string> => ({
  none: "You only answer: nothing you do changes a file, and your result is what the card says.",
  folder:
    "You write in the folder you work in, which is the project's own and not a copy: nobody else works there until you are done. Where that folder has a git repository of its own, commit your own files there, by name, and nobody else's.",
  worktree: `You write in a working copy of your own, on a branch of your own. Commit your files before you show the result; they go into ${isUnderLead ? "your team lead's branch when the lead merges them" : "the project when the captain accepts"}.`,
});

/**
 * What a specialist is told beside what every crewmate is. It stands after
 * those words, so where the two differ this is read last; the captain's
 * instructions follow it, the specialist's own at the end.
 */
// i18n-exempt: served to a specialist's model, never shown
export function specialistInstructions(facts: SpecialistFacts): string {
  const { isUnderLead = false } = facts;
  const without = [
    ...(facts.tools.includes("web") ? [] : ["the web"]),
    ...(facts.tools.includes("github") ? [] : ["GitHub"]),
  ];
  return [
    `# You are the specialist "${facts.name}"`,
    `You are a crewmate with a role of its own. What you read above about code, pull requests, checks and merge cards is for crewmates that build; it isn't your work. The captain's instructions stand below, your own last, and yours say how you work.`,
    `**Your place.** ${placeWords(isUnderLead)[facts.where]}`,
    `**Your result.** ${SPECIALIST_TOOLS.result} shows it on ${isUnderLead ? "one card, which goes to your team lead. The lead accepts it or says what to change, and closes your task; your report never closes it" : "the one card that ends your task. The task closes when the captain accepts it, never by your report"}. Report as finished once the card is up.${facts.card ? ` What the captain wants on this card: ${facts.card}` : ""}`,
    `**What needs the captain's yes.** Inside your task you read and look things up freely. Your shell writes in your place alone and reaches no network. Sending anything out, deleting${facts.where === "worktree" ? "" : " there"}, and changing files outside your place each need the captain's yes for that one step: ${SPECIALIST_TOOLS.outside} runs a single command outside, and is stopped until they said it. The stopped call says how to ask. Don't look for another way to the same end.`,
    ...(without.length > 0 ? [`You have no use of ${without.join(" and ")} in this role.`] : []),
    `**Code.** You start no crewmates. When your work needs a change of code or a tool built, ask ${isUnderLead ? "your team lead" : "the first mate"} for it with file_followup and blocks_me true, saying what you need and why, and report that you wait for it; you go on when it is there.`,
    `**What you learned.** You have no hidden memory. ${isUnderLead ? "No note is kept from a task under a team lead: what the lead should know stands on the card." : `What a later task of yours should know goes in note of ${SPECIALIST_TOOLS.result}, and the captain decides whether it is kept.`}`,
  ].join("\n\n");
}
