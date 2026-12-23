// The work of the scripted day: what the Owner asks for, and what each crewmate does about it.

import { changes, shell, type Step } from "../roundtrip/script.ts";
import type { CrewStep, Work } from "./agents.ts";
import { PRIVATE_TEXT } from "./world.ts";

const emit = (card: object): Step => shell(`cat > card.json <<'CARD'
${JSON.stringify(card)}
CARD
pomade-crew-card emit --input @card.json; rm -f card.json`);
const waits = (words: string, card: string): Step => shell(`pomade-crew-task report --text '${words}' --summary '${words}' --waiting-on-captain-reason '${words}' --waiting-on-captain-card-id ${card}`);
/** An answer on a card, and the end of the work once the Owner has read it. */
const answers = (id: string, title: string, words: string): CrewStep[] => [
  emit({ id, title, body: `<p>${words}</p>`, answering: true }),
  waits(words, id),
  { say: "The answer is on its card." },
  { ...shell(`pomade-crew-task report --text 'You read the card, so I am done here.' --summary 'You read the card, so I am done here.' --finished`), when: /Got it|got it/ },
  { say: "I am done here." },
];
/** Its last step is an end in words of its own, since what stands there already is not said again. */
const change = (title: string, id: string, write: string): CrewStep[] => changes(id, write, [], title).slice(0, -1).concat({ say: `The merge card of “${title}” is up.` });
/** These steps come once that was said. */
const once = (when: RegExp, [first, ...others]: CrewStep[]): CrewStep[] => (first ? [{ ...first, when }, ...others] : []);
const work = (title: string, project: string, steps: CrewStep[], more: Partial<Work> = {}): Work => ({ title, project, goal: `Done when this is there: ${title.toLowerCase()}.`, words: `Please do this now: ${title.toLowerCase()}.`, steps, ...more });

export const FINDING = "The score starts at one, so nobody can have none.";
export const COLOUR = "Which colour for the seed bags?";
const colourCard = { id: "colour", title: COLOUR, body: "<p>Both colours are in the shed.</p>", actions: [{ id: "green", label: "Green", default: true }, { id: "blue", label: "Blue" }] };

const TEXT_ONLY = { text: "The score starts at none now.", summary: "The score starts at none now.", validation: { kind: "run", id: "text", head: "HEAD", scenarioRevision: 0, completion: "complete", verdict: "no-surface", reason: "Only a text file changed, so there is nothing to run.", observations: [], evidence: [] } };

export const LIST_CARD = "The shopping list is written";
export const SHELF_CARD = "What is on the shelf";

export const TIMER = work("Write the timer", "QuizLab", change("Write the timer", "timer", "echo Tick > timer.md"));
export const LIST = work("Write the shopping list", "Notes", [shell("cat README.md && echo Flour > list.md"), ...answers("list", LIST_CARD, "It has the flour.")]);
export const SHELF = work("Say what is on the shelf", "Shelf", [shell("cat README.md"), ...answers("shelf", SHELF_CARD, "The shelf has one file, its README.")], { reads: true });
export const SCORE = work("Count the score", "QuizLab", [
  ...change("Count the score", "score", "echo 'Start at 1' > score.md"),
  ...once(new RegExp(FINDING), [
    shell("echo 'Start at 0' > score.md; git add -A; git diff --cached --quiet || git commit -q -m 'Count the score from none'"),
    // A careful change needs a run of what it does, or the word that a text does nothing.
    shell(`pomade-crew-task report --input "$(sed "s/HEAD/$(git rev-parse HEAD)/" <<'RUN'\n${JSON.stringify(TEXT_ONLY)}\nRUN\n)"`),
    { say: "The score is mended." },
  ]),
  // Until the review has passed there is no merge card.
  ...once(/The review passed/, change("Count the score from none", "score", "true")),
]);
export const GREETING = work("Greet by name", "QuizLab", [
  ...change("Greet by name", "greeting", "echo 'Hello, Nora' > greeting.md"),
  ...once(/conflict/i, change("Greet by name", "greeting", "git merge -q main -m 'Take in main' || { echo 'Good day, Nora' > greeting.md; git add -A; git commit -q -m 'Take in main'; }")),
]);
export const GUIDE = work("Write the guide", "QuizLab", change("Write the guide", "guide", `mkdir -p docs && echo 'Press start.' > docs/guide.md && cat > docs/plan.md <<'PLAN'\n${PRIVATE_TEXT}PLAN\ntrue`));
export const DRAFT = work("Draft the rules", "QuizLab", change("Draft the rules", "rules", "echo 'One rule' > rules.md"));
export const BREAD = work("Add the bread page", "Bakery", [
  ...change("Add the bread page", "bread", "echo Bread > bread.md"),
  ...once(/fail/i, change("Mend the bread page", "bread", "echo 'Bread, sliced' > bread.md")),
]);
export const WATER = work("Plan the watering", "Garden", [shell("echo 'Each evening' > water.md; git status --short"), { say: "I wrote down when to water." }, ...change("Plan the watering", "water", "echo 'Each evening, but Sunday' > water.md")]);
export const SEEDS = work("List the seeds", "Garden", change("List the seeds", "seeds", "echo Beans > seeds.md"));
export const BAGS = work("Colour the seed bags", "Garden", [
  emit(colourCard),
  waits("The colour is open.", colourCard.id),
  { say: "I wait for the colour." },
  ...once(/Blue/, change("Colour the seed bags", "bags", "echo Blue > bags.md")),
]);
export const SIGN = work("Write the sign", "QuizLab", change("Write the sign", "sign", "echo 'Beans here' > sign.md"), {
  words: "write the sign once that is done.",
  after: /After (\S+ of [\w-]+), write the sign once that is done/,
});

export const WORKS: readonly Work[] = [TIMER, LIST, SHELF, SCORE, GREETING, GUIDE, DRAFT, BREAD, WATER, SEEDS, BAGS, SIGN];
