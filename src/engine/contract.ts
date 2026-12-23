// All that Crew knows of the engine: what it gives one to start, and what it may ask of one that runs. The engine's
// entry (`engine/src/crewHost/entry.ts`) is typed by this file, and nothing else of either side crosses.

/** Crew's words for the group's agents. The engine asks anew each time it serves them; neither may throw. */
export type EngineTexts = {
  /** Sections of the first mate's context, by name: whole at first and after its conversation folds, then when one changed. */
  firstmate: () => Readonly<Record<string, string | undefined>>;
  /** A section of every new crewmate's brief. */
  crewmate: () => string | undefined;
};

/** Where the Owner's own words for a direction were heard, as the engine tells it. */
export type EngineHeard = { from: "turn" | "card" | "crewmate-tab" | "standing" | "window"; card?: string; title?: string; task?: string };

export type EngineReach =
  | { to: "everywhere" }
  | { to: "group" }
  | { to: "first-mate" }
  /** `path` is absolute; null for a project that is not there. */
  | { to: "project"; path: string | null; name: string };

/** A standing direction as Crew's files have it, for the engine's agents. */
export type EngineDirection = {
  /** Stays through a change made by the engine, and never names another direction later. */
  id: string;
  text: string;
  reach: EngineReach;
  isNew: boolean;
  /** By Crew's own record; an approval that stands in the file alone has none. */
  heard?: EngineHeard;
  /** Another number whenever its words, reach or approval changed. */
  revision: number;
  createdAt: number;
  updatedAt: number;
  /** Newest first. */
  history: { revision: number; op: "publish" | "revise"; text: string; reason: string; at: number; heard?: EngineHeard }[];
};

export type EngineDirectionChange = { reason: string; heard?: EngineHeard } & (
  | { op: "add"; id?: string; text: string; reach: EngineReach }
  | { op: "revise"; id: string; text: string; reach?: EngineReach }
  | { op: "retire"; id: string }
);

/** Crew's standing directions for one group's engine. */
export type EngineDirections = {
  /** Read afresh; throws when a list cannot be read. */
  read: () => EngineDirection[];
  change: (change: EngineDirectionChange) => { id: string } | { refusal: string };
  /** Hears that they may have changed, by whatever hand. */
  onChange: (hear: () => void) => void;
  /** What the first mate is told with them of how they are kept. */
  words: string;
};

/** A lane that waits for the Owner after a restart: a crewmate's task, or `firstmate`. */
export type WaitingLane = {
  lane: string;
  title?: string;
  /** Crew stopped under its turn twice in a row: "Continue all" leaves it out, its own Continue does not. */
  crashed: boolean;
};

/** What of a group's work waits for the Owner after a restart. Crew decides and remembers; the engine asks before it starts anything. */
export type RestartHold = {
  /** The engine starts, and these are its lanes: `firstmate`, and each task that is not closed. */
  begin: (lanes: readonly string[]) => void;
  holds: (lane: string) => boolean;
  /** The Owner wrote to this one, or answered its card. */
  release: (lane: string) => void;
  attach: (engine: {
    /** Sets going what was just released: one lane, or all. */
    goOn: (lane?: string) => void;
    waiting: () => WaitingLane[];
  }) => void;
};

/** A task's approved work: the branch `branch` of the repository `repoDir`, which stands at `head`. */
export type EngineWork = {
  repoDir: string;
  branch: string;
  /** The branch it lands on, by name. */
  into: string;
  head: string;
  /** The task's title. */
  title?: string;
  /** The whole commit message; without one Crew writes it. */
  message?: string;
};

/** The version `head` is on main as the commit `sha`, whose one parent is `from`. */
export type EngineLanded = { head: string; sha: string; from: string };

/** Crew's hand in landing local work. */
export type EngineLanding = {
  /** Puts it on main as one commit, once however often it is asked. Rejects with the reason; then nothing changed. */
  land: (work: EngineWork) => Promise<{ sha: string; from: string }>;
  /** What landed so and is on main now. */
  landed: (repoDir: string) => Promise<EngineLanded[]>;
};

/** What the engine's one group is started with. */
export type EngineStart = {
  /** The folder it keeps everything in; made when missing. */
  dataDir: string;
  /** The folder of its working copies, on the same volume; without it they lie in `dataDir`. */
  copiesDir?: string;
  /** The Claude Code folder its agents run and sign in with. Never deleted, whatever happens to the sign-in. */
  claudeFolder: string;
  /** Crew's version. */
  version: string;
  texts: EngineTexts;
  /** Without it all work goes on by itself after a restart. */
  restartHold?: RestartHold;
  /** Lands local work; without it the engine merges as Infinitary does. */
  landing?: EngineLanding;
  say: (words: string) => void;
  /** Without them the engine keeps directions of its own. */
  directions?: EngineDirections;
  /** What Crew says of folders without git; absent, a plain folder that is added gets a repository. */
  folders?: EngineFolders;
  /** Pomade's list of the group's projects, which the engine's follows; without it the engine keeps a list of its own. */
  projects?: EngineProjects;
};

/** A folder the first mate asks for as a project. `path` as it was said; whole once `check` has looked at it. */
export type EngineProjectAsk = {
  path: string;
  name?: string | undefined;
  /** Whether a folder without a repository gets one. */
  git?: boolean | undefined;
  /** What the Owner's card said of the folder: it is made with the project. Set by the engine from what `check` gave. */
  isNew?: boolean | undefined;
  /** The task key the Owner chose for it, or that of the engine's project it joins. */
  key?: string | undefined;
  project?: string | undefined;
};

/** The Owner's press on the card that asks for projects, as the engine will want it back. */
export type EngineProjectPress = { arg: string; answers?: readonly { name: string; values: string[]; changed: boolean }[] };

/** Crew's hand in the list of a group's projects, which is Pomade's. */
export type EngineProjects = {
  /** Looks and changes nothing. Rejects with the reason it cannot be a project, a sentence for the first mate. */
  check: (ask: EngineProjectAsk) => Promise<{
    path: string;
    name: string;
    /** The folder is made with the project. */
    isNew: boolean;
    /** A repository is started there. */
    git: boolean;
    /** It has a repository, or gets one. */
    hasGit: boolean;
    proposed: { delivery: "local-only" | "direct-pr"; rigor: "quick" | "standard" | "reviewed" };
    /** The card's words. */
    facts: { folder: string; git: string };
  }>;
  /**
   * Has Pomade make it, once however often it is asked, and the engine's list take it in. Waits while Pomade is away.
   * Gives what of it is not ready yet, a sentence.
   */
  create: (ask: EngineProjectAsk) => Promise<string | undefined>;
  /** Keeps a press over a stop of Crew, until what it gives is called. */
  pressed: (press: EngineProjectPress) => () => void;
  /** The presses a stop cut short. */
  unfinished: () => readonly EngineProjectPress[];
  /** Why no new work starts in the project at `path`: it is not the group's any more. */
  closed: (path: string) => string | undefined;
  /** For the first mate: how it proposes a project, and why it removes, renames and moves none. */
  words: { setup: string; fixed: string };
};

/** What the engine asks of a project's folder, by its path. Each answer is a sentence an agent reads, or undefined. */
export type EngineFolders = {
  /** Why it has no git repository of its own. */
  withoutGit: (path: string) => Promise<string | undefined>;
  /** Why the crew may not work there now. */
  closed: (path: string) => Promise<string | undefined>;
  /** Who works there beside the crew. */
  takenBy: (path: string) => Promise<string | undefined>;
};

export type EngineFacts = {
  /** The models its account may use now; none while nobody is signed in. */
  models: number;
  openTasks: number;
  /** The cards the Owner can see; one whose author has not finished with it is not among them. */
  openCards: number;
};

export type Engine = {
  facts: () => EngineFacts;
  /** One of the engine's own requests, `inf:…`, with its arguments; the engine checks them. */
  ask: (request: string, args: readonly unknown[]) => Promise<unknown>;
  /** Hears what the engine tells its views; gives the end of it. */
  onNews: (hear: (channel: string, payload: unknown) => void) => () => void;
  /** Ends its agents' turns and every program it started. */
  stop: () => Promise<void>;
};

/** The entry's one function. */
export type StartEngine = (start: EngineStart) => Promise<Engine>;
