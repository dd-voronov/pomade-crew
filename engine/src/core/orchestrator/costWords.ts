import { escapeHtml } from "@shared/cardBodyMarkup";
import { type CostLimitSource, formatUsd } from "@shared/costLimit";

/** What a cost limit's card says of whose limit was passed, and what each answer does. */
export type CostCardWords = { title: string; spent: string; choices: string };

type Passed = {
  title: string;
  limit: number;
  spent: number;
  /** What Allow more adds, and where the limit stands then. */
  step: number;
  next: number;
  source: CostLimitSource;
  /** Whether programs of its own or its crew's are still open. */
  hasPrograms: boolean;
};

const SET_AT: Readonly<Record<CostLimitSource, string>> = {
  task: "the limit set for it",
  project: "the limit set for its project",
  app: "the app's own limit for a team lead",
};

/** A team lead's limit, which is its whole crew's. */
export function leadCostWords({ title, limit, spent, step, next, source, hasPrograms }: Passed): CostCardWords {
  return {
    title: `${title}: the team lead and its crew passed their ${formatUsd(limit)} limit`,
    spent: `This team lead and its crew have spent about ${formatUsd(spent)} together, past ${SET_AT[source]}, ${formatUsd(limit)}. The limit covers the lead and all the work under it: its crewmates, their reviews, and programs with their parts. All of them stopped at a safe point: the steps they were running finished, and nothing new starts until you answer.`,
    choices: `Allow ${formatUsd(step)} more lets them all go on until ${formatUsd(next)}. No limit for this task lifts the limit they share; each crewmate still asks at a limit of its own. Stop here moves the lead and its crew to the backlog with their work kept${hasPrograms ? " and ends their programs, whose parts' work is kept too" : ""}. To set another amount, reply here.`,
  };
}

/** The limit of one crewmate of a team lead: `plain`, and that it is this one's alone. */
export function crewCostWords(plain: CostCardWords, lead: string): CostCardWords {
  return {
    ...plain,
    spent: `${plain.spent} The limit is this crewmate's own: it covers this task and the work under it. Its team lead, "${escapeHtml(lead)}", and the rest of the crew go on.`,
    choices: `${plain.choices} What it spends counts to its team lead's limit too, which can stop it again.`,
  };
}

/** What a team lead's history says of it. */
export const leadCostNote = (limit: number, spent: number): string =>
  `passed the ${formatUsd(limit)} cost limit of the team lead with its crew at about ${formatUsd(spent)}: all of them stopped at a safe point and wait for your answer`;
