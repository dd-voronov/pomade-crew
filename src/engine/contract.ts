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

/** How the Owner keeps a lane still: its turn ended after the present step, or at once with all it had running. */
export type LaneHeld = "paused" | "stopped";

/** A lane that waits for the Owner: a crewmate's task, or `firstmate`. */
export type WaitingLane = {
  lane: string;
  title?: string;
  /** Crew stopped under its turn twice in a row: "Continue all" leaves it out, its own Continue does not. */
  crashed: boolean;
  /** The Owner paused or stopped it; absent, it waits since a restart. */
  held?: LaneHeld;
  /** Its turn has not ended yet. */
  ending?: true;
};

/**
 * What of a group's work waits for the Owner: after a restart, or because they paused or stopped it. Crew decides and
 * remembers; the engine asks before it starts anything.
 */
export type RestartHold = {
  /** The engine starts, and these are its lanes: `firstmate`, and each task that is not closed. */
  begin: (lanes: readonly string[]) => void;
  holds: (lane: string) => boolean;
  /** For a lane that is held: the Owner's own pause or stop, or undefined for a restart's. */
  heldAs?: (lane: string) => LaneHeld | undefined;
  /** The Owner wrote to this one, or answered its card. */
  release: (lane: string) => void;
  attach: (engine: {
    /** Sets going what was just released: one lane, or all. */
    goOn: (lane?: string) => void;
    waiting: () => WaitingLane[];
    /** `firstmate`, and each task that is not closed. */
    lanes: () => string[];
    /** Ends the crewmates' turns on lanes just held. The first mate's own turn is short, and ends by itself. */
    halt: (lanes: readonly string[], as: LaneHeld) => void;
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

/** What goes on in an engine at the moment. */
export type EngineAtWork = {
  /** Who is in mid-turn: `firstmate`, or a task's crewmate with its project's folder. */
  turns: { lane: string; project?: string }[];
  /** A crewmate's command goes on between its turns. */
  background: boolean;
};

/** What Crew adds to the looks that keep a waiting crewmate's cache warm. */
export type EngineLooks = {
  /** Also while it waits for the Owner's answer. */
  forCaptain: boolean;
  /** None while a limit of the account is used to this share of one. */
  restAtUse: number;
};

/** Hears of each `claude` the engine starts, by its process id, from its start to its exit. */
export type EnginePrograms = { began: (pid: number) => void; ended: (pid: number) => void };

/** What the engine's one group is started with. */
export type EngineStart = {
  /** The folder it keeps everything in; made when missing. */
  dataDir: string;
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
  /** Hears who works whenever that changed, and once at the start. */
  atWork?: (now: EngineAtWork) => void;
  /** Without it a crewmate has looks only while it waits for a time. */
  quietLooks?: EngineLooks;
  programs?: EnginePrograms;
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
