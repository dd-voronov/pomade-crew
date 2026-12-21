// The catalog of Infinitary's 18 built-in runbooks and what each is in Crew. The order is Infinitary's
// `BUILTIN_RUNBOOK_ORDER` (`src/core/runbooks/runbooks.ts`): common to niche.

/**
 * What a runbook is in Crew:
 * - `on`: ported, serving from the start.
 * - `off`: ported, off until its switch is turned on (Infinitary's `startsOff`).
 * - `waiting`: ported, its switch locked until the feature it needs exists.
 * - `not-ported`: not in Crew; the catalog holds its name and description only, its switch locked.
 */
export type RunbookState = "on" | "off" | "waiting" | "not-ported";

type Described = {
  readonly id: string;
  /** Infinitary's name, as its `runbook.json` words it (ported runbooks: Crew's reading of it). */
  readonly name: string;
  /** Infinitary's description, likewise. */
  readonly description: string;
};

export type CatalogEntry =
  | (Described & { readonly state: "on" | "off" })
  | (Described & {
      readonly state: "waiting";
      /** The feature the runbook waits for, in the words its locked switch shows. */
      readonly locked: string;
    })
  | (Described & {
      readonly state: "not-ported";
      /** That the runbook has to be ported from Infinitary first, in the words its locked switch shows. */
      readonly locked: string;
    });

export const RUNBOOK_CATALOG: readonly CatalogEntry[] = [
  {
    id: "sequences",
    name: "Common workflows",
    description: "How the first mate approaches planning, building, fixing and research.",
    state: "on",
  },
  {
    id: "delivery",
    name: "Delivery judgment",
    description: "How crewmates judge checks, repairs and readiness to merge.",
    state: "on",
  },
  {
    id: "testing",
    name: "Testing rules",
    description: "Testing guidance for planning and code changes on a project.",
    state: "on",
  },
  {
    id: "care",
    name: "Rigor levels",
    description: "What each rigor level asks of a change: Quick, Default and Careful.",
    state: "on",
  },
  {
    id: "naming",
    name: "Commit and PR naming",
    description: "Conventional names for commits, pull requests and work branches.",
    state: "on",
  },
  {
    id: "programs",
    name: "Programs",
    description:
      "How work a script can decide becomes a program: the first mate hands it to a crewmate, which writes and starts it.",
    state: "waiting",
    locked: "Waits for the program runner.",
  },
  {
    id: "casual-projects",
    name: "Casual projects",
    description: "How the first mate sets up small projects for fun or personal use.",
    state: "on",
  },
  {
    id: "lessons",
    name: "Lessons",
    description: "Guidance and card parts for learning and practising.",
    state: "waiting",
    locked: "Waits for the lesson card parts.",
  },
  {
    id: "batches",
    name: "Batched pull requests",
    description:
      "Merge your approved changes together as one batch pull request, so their checks run once. Turn it on to choose it for a project.",
    state: "off",
  },
  {
    id: "pull-comments",
    name: "Pull request comments",
    description:
      "A crewmate answers comments on its pull request until it merges: clear fixes by itself, unclear ones as a choice for you.",
    state: "off",
  },
  {
    id: "outside-work-items",
    name: "Outside work items",
    description:
      "When work answers an issue, ticket or request kept outside the app, a task of its own tells that item how the work ended, after your click.",
    state: "on",
  },
  {
    id: "heartbeat",
    name: "Heartbeat",
    description:
      "When work starts waiting with nothing to bring it up, or after 55 quiet minutes, your first mate looks it over, moves it on or asks you once.",
    state: "off",
  },
  {
    id: "computer-cleanup",
    name: "Computer cleanup",
    description:
      "A read-only look after permission, a card to choose which leftovers to stop or delete, and the watch on each Mac's file change service.",
    state: "not-ported",
    locked: "Not ported from Infinitary yet. To add it, it has to be ported.",
  },
  {
    id: "bring-secrets",
    name: "Moving secrets in",
    description:
      "How a crewmate moves secrets from another tool, such as Automic Vault, a .env file or the macOS Keychain, into Secrets without any agent seeing a value. Read only during a move.",
    state: "not-ported",
    locked: "Not ported from Infinitary yet. To add it, it has to be ported.",
  },
  {
    id: "from-firstmate",
    name: "Moving from kunchenguid/firstmate",
    description:
      "How a person's projects, queued work and standing preferences move from a kunchenguid/firstmate folder into Infinitary, with that folder left as it was. Read only during a move.",
    state: "not-ported",
    locked: "Not ported from Infinitary yet. To add it, it has to be ported.",
  },
  {
    id: "feedback",
    name: "Feedback",
    description: "Turns /feedback into an issue for Infinitary's maker that you review before it is published.",
    state: "not-ported",
    locked: "Not ported from Infinitary yet. To add it, it has to be ported.",
  },
  {
    id: "architecture",
    name: "Advanced architecture",
    description:
      "Map a project's parts, links and state machines, and see what a change moves on that map. Experimental.",
    state: "off",
  },
  {
    id: "formal-verification",
    name: "Formal verification",
    description:
      "Check by machine, across many cases, each rule a change makes that must hold in every case. Experimental.",
    state: "off",
  },
];

/** A runbook's catalog entry, or `undefined` for an id the catalog does not hold. */
export function catalogEntry(id: string): CatalogEntry | undefined {
  return RUNBOOK_CATALOG.find((entry) => entry.id === id);
}

/** The runbooks whose text Crew holds: every state but `not-ported`. */
export function portedRunbookIds(): string[] {
  return RUNBOOK_CATALOG.filter((entry) => entry.state !== "not-ported").map((entry) => entry.id);
}
