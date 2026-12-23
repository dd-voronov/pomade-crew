// All that Crew knows of the engine: what it gives one to start, and what it may ask of one that runs. The engine's
// entry (`engine/src/crewHost/entry.ts`) is typed by this file, and nothing else of either side crosses.

/** What the engine's one group is started with. */
export type EngineStart = {
  /** The folder it keeps everything in; made when missing. */
  dataDir: string;
  /** The Claude Code folder its agents run and sign in with. Never deleted, whatever happens to the sign-in. */
  claudeFolder: string;
  /** Crew's version. */
  version: string;
  say: (words: string) => void;
  /** What Crew says of folders without git; absent, a plain folder that is added gets a repository. */
  folders?: EngineFolders;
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
