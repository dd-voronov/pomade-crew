/**
 * The words of what a team lead hears of its crew beside their reports, byte
 * for byte (`tests/helpers/wakeWords.ts` says why). The report wakes among
 * them are in `wakes.words.firstmate.reports.test.ts`.
 */
import {
  type LeadWakeKind,
  pinWakeWords,
  WAKE_TASK as TASK,
  type WordsCases,
} from "../../../tests/helpers/wakeWords";

const CASES: WordsCases<LeadWakeKind> = {
  "crew-card": [
    {
      name: "a question",
      wake: {
        facts: {
          kind: "crew-card",
          task: { ...TASK, key: "INF-2625" },
          card: "card-479823ee-1",
          title: "Round the fees?",
          text: "Two of them have three decimals.",
          choices: [
            { id: "up", label: "Round up" },
            { id: "no", label: "No" },
          ],
        },
      },
      words: `[fm-op] INF-2625 "${TASK.title}" asks you on card card-479823ee-1: Round the fees?\n\nTwo of them have three decimals.\n\nIts choices:\n- up: Round up\n- no: No\n\nThe captain doesn't see this card. Answer it with answer_card. When only the captain can decide it, pass it on with raise_card.`,
    },
    {
      name: "a note",
      wake: {
        facts: {
          kind: "crew-card",
          task: { ...TASK, key: "INF-2625" },
          card: "card-479823ee-2",
          title: "The fees, one by one",
          text: "Eleven of them.",
          choices: [],
        },
      },
      words: `[fm-op] INF-2625 "${TASK.title}" shows you something on card card-479823ee-2: The fees, one by one\n\nEleven of them.\n\nThe captain doesn't see this card, and it waits for nothing. raise_card passes it on when the captain must read it.`,
    },
  ],
  "owner-wrote": [
    {
      name: "in its tab",
      wake: { facts: { kind: "owner-wrote", crewmate: "crewmate 61", text: "Leave the tax out." } },
      words:
        "[fm-op] The captain wrote to it, and crewmate 61 has it already. Their words:\n\nLeave the tax out.\n\nWhat the captain said stands. Change your plan where it needs it, and don't answer in the crewmate's place.",
    },
    {
      name: "a choice with nothing written",
      wake: {
        facts: { kind: "owner-wrote", crewmate: "crewmate 61", card: "Round the fees?", chose: "Round up", text: "" },
      },
      words:
        '[fm-op] The captain chose "Round up" on its card "Round the fees?", and crewmate 61 has it already.\n\nWhat the captain said stands. Change your plan where it needs it, and don\'t answer in the crewmate\'s place.',
    },
    {
      name: "under its card",
      wake: {
        facts: { kind: "owner-wrote", crewmate: "crewmate 61", card: "Round the fees?", text: "Which two?" },
      },
      words:
        '[fm-op] The captain wrote to it under its card "Round the fees?", and crewmate 61 has it already. Their words:\n\nWhich two?\n\nWhat the captain said stands. Change your plan where it needs it, and don\'t answer in the crewmate\'s place.',
    },
  ],
  "owner-stopped": [
    {
      name: "in its turn",
      wake: { facts: { kind: "owner-stopped", crewmate: "crewmate 61" } },
      words:
        "[fm-op] The captain stopped crewmate 61 in the middle of its turn. It keeps what it knows. Don't set it to the same work again until you know why; ask the captain on a card when your own work needs it.",
    },
    {
      name: "until they let it go on",
      wake: { facts: { kind: "owner-stopped", crewmate: "crewmate 61", held: "paused" } },
      words:
        "[fm-op] The captain paused crewmate 61. It works again when the captain lets it go on, and what you write to it waits until then. Go on with what doesn't need it.",
    },
  ],
  "first-mate-wrote": [
    {
      name: "its one wording",
      wake: { facts: { kind: "first-mate-wrote", crewmate: "crewmate 61", text: "The tax is done elsewhere." } },
      words:
        "[fm-op] The first mate wrote to crewmate 61, which has it already:\n\nThe tax is done elsewhere.\n\nChange your plan where it needs it.",
    },
  ],
  "lead-halted": [
    {
      name: "paused",
      wake: { facts: { kind: "lead-halted", as: "paused" } },
      words:
        "The captain paused you and your whole crew, each after the step it was on. All of you waited for the captain's word, and you have it now: what they write to you comes first, and without a word of theirs you go on as before. A crewmate the captain paused by itself still waits for them; my_crew shows which.",
    },
    {
      name: "stopped",
      wake: { facts: { kind: "lead-halted", as: "stopped" } },
      words:
        "The captain stopped you and your whole crew, each in the middle of its turn. All of you waited for the captain's word, and you have it now: what they write to you comes first, and without a word of theirs you go on as before. A crewmate the captain paused or stopped by itself still waits for them; my_crew shows which.",
    },
  ],
};

pinWakeWords("a team lead's wakes, word for word", CASES);
