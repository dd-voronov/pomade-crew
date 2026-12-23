// All that Crew knows of the engine: what it gives one to start, and what it may ask of one that runs. The engine's
// entry (`engine/src/crewHost/entry.ts`) is typed by this file, and nothing else of either side crosses.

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
  /** The Claude Code folder its agents run and sign in with. Never deleted, whatever happens to the sign-in. */
  claudeFolder: string;
  /** Crew's version. */
  version: string;
  /** Lands local work; without it the engine merges as Infinitary does. */
  landing?: EngineLanding;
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
