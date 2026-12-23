// All that Crew knows of the engine: what it gives one to start, and what it may ask of one that runs. The engine's
// entry (`engine/src/crewHost/entry.ts`) is typed by this file, and nothing else of either side crosses.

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

/** What the engine's one group is started with. */
export type EngineStart = {
  /** The folder it keeps everything in; made when missing. */
  dataDir: string;
  /** The Claude Code folder its agents run and sign in with. Never deleted, whatever happens to the sign-in. */
  claudeFolder: string;
  /** Crew's version. */
  version: string;
  /** Without it all work goes on by itself after a restart. */
  restartHold?: RestartHold;
  say: (words: string) => void;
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
