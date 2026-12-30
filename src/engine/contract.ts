// All that Crew knows of the engine: what it gives one to start, and what it may ask of one that runs. The engine's
// entry (`engine/src/crewHost/entry.ts`) is typed by this file, and nothing else of either side crosses.

/** Crew's words for the group's agents. The engine asks anew each time it serves them; neither may throw. */
export type EngineTexts = {
  /** Sections of the Group Leader's context, by name: whole at first and after its conversation folds, then when one changed. */
  firstmate: () => Readonly<Record<string, EngineGiven | undefined>>;
  /** A section of every new crewmate's brief. */
  crewmate: () => EngineGiven | undefined;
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
  /** What the Group Leader is told with them of how they are kept. */
  words: string;
};

/** A merge that nobody pressed: the engine's own on a project that merges automatically, or the Group Leader's. */
export type EngineMerge = {
  /** The project's folder; empty for work with none. */
  project: string;
  /** What its crewmate rated the change. */
  ratings?: Readonly<Record<string, { level: "low" | "medium" | "high"; why: string }>>;
  /** The Owner said of this one task that it merges on its own. */
  chosen: boolean;
};

/** When such a merge is the Owner's after all. Asked at every look before it is sent; never throws. */
export type EngineMergeRules = {
  /** Why the Owner decides, for their card and for an agent; undefined lets it be. */
  asks: (merge: EngineMerge) => EngineMergeRefused | undefined;
  /** The standing direction the Group Leader names for this merge, by the engine's name of it: what it says now, or why the merge is the Owner's. */
  permits: (merge: EngineMerge, directionId: string) => { direction: { id: string; revision: number; words: string } } | EngineMergeRefused;
  /** Whether the Owner chose for the group that this merge into main needs no press of theirs. `asks` still goes before it. */
  alone: (merge: EngineMerge) => boolean;
};
/** The same reason twice: for the Owner's card, and for an agent. */
export type EngineMergeRefused = { card: string; agent: string };

/** What Crew does itself when the Owner presses an action on a card of the Group Leader's. */
export type EngineCardChoices = {
  /** Why a card with these actions cannot be shown, a sentence for the Group Leader. */
  refusal: (actionIds: readonly string[], body: string) => string | undefined;
  /** The Owner pressed it on the card with this body: what came of it, for the Group Leader; undefined when it is not Crew's. Never throws. */
  chosen: (actionId: string, body: string) => string | undefined;
};

/** A task of another group. `name` says whose, such as `QUIZ-12 of Apps`. */
export type EngineOutsideTask = { id: string; name: string };

/** Which tasks wait for tasks of other groups. Crew keeps it, since no engine knows another's tasks. */
export type EngineOutsideWaits = {
  /** Undefined: these words name no task of another group. */
  find: (ref: string) => EngineOutsideTask | { refusal: string } | undefined;
  /** Why it cannot wait for it, a sentence for the Group Leader; undefined once it does. */
  add: (taskId: string, task: EngineOutsideTask) => string | undefined;
  /** False: there was no such wait. */
  remove: (taskId: string, id: string) => boolean;
  /** What a task still waits for. `gone`: why it will never be done; such a wait stands until it is removed. */
  of: (taskId: string) => readonly (EngineOutsideTask & { gone?: string })[];
  /** Hears each wait that is over or never will be, once, after a restart too. */
  onEnd: (hear: (end: { taskId: string; task: EngineOutsideTask; gone?: string }) => void) => void;
};

/** The Owner's messages that Crew brings this group's leader (`EnginePassed`), and hears back of. */
export type EnginePassedRequests = {
  /** Whether one may come or be sent back now. The Group Leader gets or loses the tool for it at its next turn. Absent: always. */
  isServed?: () => boolean;
  /** `back`: this Group Leader sent it back. `called-back`: the Owner took it from this group, and Crew closes the work it began. Undefined: the Owner wrote it to the Group Leader directly. */
  state: (id: string) => "open" | "back" | "called-back" | undefined;
  /** Kept once it returns; a throw keeps nothing. */
  sendBack: (id: string, reason: string) => void;
};

/** The one limit of crewmates over all groups. */
export type EngineCrewPlaces = {
  /** Gives the task a place, or says why it waits. A start the Owner pressed always gets one. */
  take: (taskId: string, byOwner: boolean) => string | undefined;
  /** Hears that a place may be free which this group was refused. */
  onFree: (hear: () => void) => void;
};

/** What a task may cost, in dollars by the models' list prices, before it asks the Owner. */
export type EngineCostLimit = { usd: number } | { none: true };
/** Where a long conversation is summed up, in tokens; `automatic` is the engine's own rule, `model` each model's own limit. */
export type EngineSummaryPoint = "automatic" | "model" | 150_000 | 200_000 | 300_000 | 400_000 | 500_000;
/** `taskCost` is that of a crewmate's task, `leadCost` that of a team lead with everything under it. */
export type EngineAppLimitChoices = { taskCost: EngineCostLimit; leadCost: EngineCostLimit; summaryPoint: EngineSummaryPoint };

/** The Owner's limits, one choice for all groups. */
export type EngineAppLimits = {
  /** Read afresh at each use. */
  now: () => EngineAppLimitChoices;
  /** The Owner had a Group Leader change them. Throws why they stay, a sentence for it. */
  save: (choices: Partial<EngineAppLimitChoices>) => void;
  /** What this engine kept itself before Crew kept it for all, told at its start. */
  had: (choices: Partial<EngineAppLimitChoices>) => void;
  /** Hears that they are others, by whatever hand. */
  onChange: (hear: () => void) => void;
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
  /** One of a team lead's crew, which the Owner chose by itself: its lead's Continue leaves it. */
  own?: true;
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
    /** What is held and let go with a lane: the programs its task started, and their parts; a team lead's crew. */
    under: (lane: string) => string[];
    /** Whether a lane is of a team lead's crew: paused by itself, it stays so when its lead goes on. */
    ofCrew: (lane: string) => boolean;
    /** Ends the crewmates' turns on lanes just held. The Group Leader's own turn is short, and ends by itself. */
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

/** A task's branch that is looked through before a version of it is fixed. */
export type EngineBranch = {
  taskId: string;
  repoDir: string;
  /** Where it is checked out. */
  worktreeDir: string;
  branch: string;
  /** Whether each of its commits is to be sent where the project lives. */
  published: boolean;
  /** The branch of a team lead it goes into; absent, it goes into main. */
  into?: string;
  /** Open work of a crew stands on it, so its commits stay as they are. */
  hasCrew?: true;
};

/**
 * Crew's look at a branch before a review reads it, its story names it or its merge card offers it. It may commit there,
 * so what is reviewed is what lands. Gives what the crewmate is told of that; rejects with why the branch can't be shown.
 */
export type EngineClearing = (work: EngineBranch) => Promise<string | undefined>;

export type EngineLevel = "low" | "medium" | "high" | "premium";
/** A model as `claude --model` takes it, and an effort as `claude --effort` does. */
export type EnginePick = { model: string; effort: string };

/** What may not be started on the crew's account now. */
export type EngineRoom = {
  /** The models with nothing left, as the table names them; `resetsAt` in ms, null when it is not known. */
  used: { model: string; resetsAt: number | null }[];
  /** Why no crewmate may start on any model, in words the Group Leader reads. */
  closed?: string;
};

/** Crew's choice of models. */
export type EngineModels = {
  /** Read afresh at each use, so a change holds from the next turn or start. */
  table: () => {
    levels: Readonly<Record<EngineLevel, EnginePick>>;
    firstmate: EnginePick;
    /** The levels whose models are tried after a level's own, in this order. */
    fallback: Readonly<Record<EngineLevel, readonly EngineLevel[]>>;
  };
  /** Asked before each start; undefined when nobody can tell now. Never rejects, and answers within seconds. */
  room: () => Promise<EngineRoom | undefined>;
  /** Hears that the table is another one, or that `room` may answer differently now. */
  onChange: (hear: () => void) => void;
};

/** A word a session was told of its account's limits, passed on as it is to the engines of the other groups. */
export type EngineLimit = {
  /** `reading`: how one limit stands; `cut-off`: the account does not serve. */
  kind: "reading" | "cut-off";
  /** Which limit, such as `five_hour`, or the model or the kind of a cut-off. */
  about: string;
  /** Nothing is served by it now. */
  refused: boolean;
  /** ms */
  resetsAt?: number;
  /** 0 to 1 */
  used?: number;
  /** The engine's own form of it. */
  whole: unknown;
};

/** The one account every group's engine works on. */
export type EngineAccount = {
  heard: (limit: EngineLimit) => void;
};

/** Who is signed in. */
export type EngineSignedIn = { email?: string; organization?: string; plan?: string };

/** The login in the crew's Claude Code folder, through Claude Code's own commands. */
export type EngineLogin = {
  /** Undefined: nobody is signed in. Rejects when Claude Code gave no answer. */
  read: () => Promise<EngineSignedIn | undefined>;
  /**
   * Signs in, over the login that is there. `link` hears the page to open; the code it shows is `code`'s. Settles once
   * the login is there; rejects with a sentence for the Owner, also when `signal` stopped it.
   */
  signIn: (on: { link: (url: string) => void; code: Promise<string>; signal: AbortSignal }) => Promise<void>;
  /** Takes the login out and leaves the folder and all else in it. Rejects when Claude Code did not do it. */
  signOut: () => Promise<void>;
};

/** What goes on in an engine at the moment. */
export type EngineAtWork = {
  /** Who is in mid-turn: `firstmate`, or a task's crewmate with its project's folder. */
  turns: { lane: string; project?: string }[];
  /** A crewmate's command goes on between its turns. */
  background: boolean;
};

/** What of a group's crew a change of the way it works would cut off, by the tasks' ids. */
export type EngineHolding = {
  /** Its crewmate is in mid-turn, one that ends its turn after Pause too. */
  turns: string[];
  /** A command of its crewmate's goes on, also between turns. */
  commands: string[];
  /** Its merge is landing; one that waits for checks, a queue or an answer is not. */
  merging: string[];
  /** The Group Leader is in mid-turn. */
  firstmate: boolean;
};

/** What Crew adds to the looks that keep a waiting crewmate's cache warm. */
export type EngineLooks = {
  /** Also while it waits for the Owner's answer. */
  forCaptain: boolean;
  /** None while a limit of the account is used to this share of one. */
  restAtUse: number;
};

/** Hears of each `claude` the engine starts, by its process id, from its start to its exit. `session`: the Claude session it works in; absent for one that keeps none. */
export type EnginePrograms = { began: (pid: number, session?: string) => void; ended: (pid: number) => void };

/** The runbooks' switches and the Owner's own runbooks, one choice for all groups. */
export type EngineRunbooks = {
  /** The Owner's own, each in a folder of its own; the engine makes it with the first. */
  folder: string;
  /** Each switch that was ever turned, by the runbook's id; the others stand as the runbook starts. */
  states: () => Record<string, boolean>;
  /** Throws why a switch stays, a sentence for the Group Leader. */
  save: (states: Record<string, boolean>) => void;
  /** Hears that another group's engine changed them. */
  onChange: (hear: () => void) => void;
};

/** What Crew holds of the programs its crewmates start, which split one piece of work into many same parts. */
export type EngineProgramRules = {
  /** How many parts one task's programs may have in all before the Owner is asked; `Infinity` when they never are. */
  freeParts: () => number;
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
  /** Without it no branch is looked through. */
  clearing?: EngineClearing;
  /** The engine sends each task's branch where its project lives, once `clearing` looked at it; no crewmate pushes. */
  pushes?: true;
  say: (words: string) => void;
  /** Without them the engine keeps directions of its own. */
  directions?: EngineDirections;
  /** Without them a small model reads the directions at each merge. */
  mergeRules?: EngineMergeRules;
  /** Without them each choice on a card goes back to its author alone. */
  cardChoices?: EngineCardChoices;
  /** Without them a task waits only for tasks of its own group. */
  outsideWaits?: EngineOutsideWaits;
  /** Without them the Group Leader has nothing it could send back, and no tool for it. */
  passedRequests?: EnginePassedRequests;
  /** Without it as many crewmates start as there is work. */
  crewPlaces?: EngineCrewPlaces;
  /** Without them the engine keeps its own. */
  limits?: EngineAppLimits;
  /** What Crew says of folders without git; absent, a plain folder that is added gets a repository. */
  folders?: EngineFolders;
  /** Without it no folder is locked. */
  readOnly?: EngineReadOnly;
  /** Pomade's list of the group's projects, which the engine's follows; without it the engine keeps a list of its own. */
  projects?: EngineProjects;
  /**
   * What an agent reads as the instructions for its folder, `cwd`; absent, the project's own file alone. The same for every
   * group. A specialist's session has them from `EngineSpecialists.brief` instead, together with its own.
   */
  instructions?: (cwd: string, role: EngineRole) => EngineGiven | undefined;
  /** With them a brief names the documents its crewmate needs, or says that there are none; without them nobody asks. */
  documents?: EngineDocuments;
  /** Without them, or while they list nobody, no agent is told of specialists. */
  specialists?: EngineSpecialists;
  /** Without it the engine keeps a table of its own. */
  models?: EngineModels;
  /** Without it the engine shows the account's state in cards of its own. */
  account?: EngineAccount;
  /** Hears who works whenever that changed, and once at the start. */
  atWork?: (now: EngineAtWork) => void;
  /** Whether the Mac shows 12 or 24 hours, for the times a person reads; absent, the computer's language says it. */
  hourCycle?: () => "h12" | "h23";
  /** Without it a crewmate has looks only while it waits for a time. */
  quietLooks?: EngineLooks;
  programs?: EnginePrograms;
  /** What of the engine Crew's agents are not offered; absent, all of it is. */
  leftOut?: import("./leftOut.ts").EngineLeftOut;
  /** Without them the engine keeps the switches itself, and serves no runbook of the Owner's own. */
  runbooks?: EngineRunbooks;
  /** Without them a crewmate's program of any size starts by itself, and outlives the task that started it. */
  programRules?: EngineProgramRules;
  /** The crewmates' web pages; without it they have no browser. */
  browsers?: import("./browsers.ts").EngineBrowsers;
};

/** Who works in a project, by the name of the role's file. */
export type EngineRole = "crewmate" | "team-lead" | "specialist";

/** Someone of the crew with a role of its own, as whoever starts it is told of it. */
export type EngineSpecialist = {
  name: string;
  /** One line that says what it is for. */
  for: string;
  /** What it may use beside its files, each only to look. */
  tools: ("web" | "browser" | "github")[];
  model?: "low" | "medium" | "high";
  /** Where it works when nobody says it: a working copy, the project's folder, or nowhere, only answering. */
  where?: "worktree" | "folder" | "none";
  /** With `folder`: the folder inside the project. */
  folder?: string;
  /** What the Owner wants on its result card. */
  card?: string;
};

/** Where the session of a specialist works, or that of a part of its program. */
export type EngineSpecialistPlace = {
  task: string;
  /** The folder it works in, a whole path. */
  cwd: string;
  where: "worktree" | "folder" | "none";
  /** The folders the engine gave the task for its cards, pictures and temporary files. */
  own: string[];
};

/** A skill as its files, each in base64 by its path in the skill's folder. */
export type EngineSkill = { name: string; files: Record<string, string> };

/** A group's specialists, read anew each time. */
export type EngineSpecialists = {
  /** Those that may be started; with `project`, a folder's path, those for work there. Never throws. */
  list: (project?: string) => EngineSpecialist[];
  /** What is wrong with the folder of this name; undefined when nothing is, or there is none. */
  fault: (name: string) => string | undefined;
  /**
   * All that a session of it reads as instructions, its own last, and its skills. `folder`: its project's, or the working
   * copy it has of it; null for work in no project. Throws, in words for a person, when it can't be served.
   */
  brief: (name: string, folder: string | null) => { instructions: EngineGivenPiece[]; skills: EngineSkill[] };
  /** Why no specialist works in this folder of a project, a whole path; undefined when one may. */
  closedTo: (folder: string) => string | undefined;
  /** The file with the sandbox profile for the commands of a session, written at each question; undefined where none can be held. */
  shellLock: (place: EngineSpecialistPlace) => string | undefined;
  /** The same for the process that runs its program's script. */
  programLock: () => string | undefined;
  /** Why it may not write a file without the Owner's yes. */
  writeRefusal: (place: EngineSpecialistPlace, path: string) => string | undefined;
  /** The Owner accepted its result with this note. */
  saveNote: (name: string, note: { task: string; title: string; text: string }) => void;
};

/** Where the documents of a task may lie. */
export type EngineDocumentPlaces = {
  /** The task's project, in its own folder; null for a task without one. */
  project: string | null;
  /** The working copy that is read before the project's folder. */
  copy?: string;
  /** The folders of all the group's projects. */
  projects: readonly string[];
  /** Who reads them, when it is not a crewmate: what that role has read already is not handed over again. */
  role?: EngineRole;
};

/** The documents a brief names. */
export type EngineDocuments = {
  /**
   * The names as a task keeps them, or in one sentence what is wrong with one. `notYet`: those that are not there now,
   * which only `mayCome` lets through, for work that starts after other work.
   */
  check: (named: readonly string[], places: EngineDocumentPlaces, mayCome: boolean) => { documents: string[]; notYet: string[] } | { refused: string };
  /** What stands in the brief: the documents themselves, or with `nameOnly` where they lie. Never throws. */
  brief: (documents: readonly string[], places: EngineDocumentPlaces, nameOnly?: boolean) => EngineGiven;
};

/** A folder the Group Leader asks for as a project. `path` as it was said; whole once `check` has looked at it. */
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
  /** Looks and changes nothing. Rejects with the reason it cannot be a project, a sentence for the Group Leader. */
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
  /** For the Group Leader: how it proposes a project, and why it removes, renames and moves none. */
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

/** The folders the crew only reads. The engine's file tools ask `lockOf`; its shells run under the profile in the file. */
export type EngineReadOnly = {
  /** The locked folder that holds an absolute path, or undefined. */
  lockOf: (path: string) => string | undefined;
  /** The file with the sandbox profile for the commands of a session in `cwd`; an empty file is no lock. Undefined: no macOS here. */
  shellLock: (cwd: string) => string | undefined;
};

/** A card of Crew's own, with nothing to choose. The same `id` again changes the card that is there. */
export type EngineNote = {
  id: string;
  title: string;
  /** Plain text, a paragraph each. */
  paragraphs: string[];
  /** The task's id, when it is about one. */
  task?: string;
};

export type EngineFacts = {
  /** The models its account may use now; none while nobody is signed in. */
  models: number;
  openTasks: number;
  /** The cards the Owner can see; one whose author has not finished with it is not among them. */
  openCards: number;
};

/** A conversation of the Group Leader's that ended. `about`: the Owner's first words, or empty. */
export type EngineConversation = { id: string; startedAt: number; endedAt: number; about: string };

/** Where a part of what an agent reads came from; `whole`: its parts could not be told apart. */
export type EngineGivenFrom =
  | { kind: "role" | "runbooks" | "groups" | "directions" | "brief" | "state" | "note" | "whole" }
  /**
   * Crew's or the engine's words around a part: the next one, or with `after` the one before. `keptOut`: files Crew's
   * settings keep from the agent, which is not told of them; the engine only keeps this with the part.
   */
  | { kind: "frame"; after?: true; keptOut?: readonly EngineInstructionsFile[] }
  | ({ kind: "file" } & EngineInstructionsFile)
  | { kind: "group"; path: string };
/** A file of instructions, and the one that imports it. `inBrief`: a document the task's brief names, not one of instructions. */
export type EngineInstructionsFile = { path: string; importedBy?: string; inBrief?: true };
export type EngineGivenPiece = { from: EngineGivenFrom; text: string };
/** A text for an agent: whole, or in its parts, which the session keeps apart. Joined, they are the text. */
export type EngineGiven = string | readonly EngineGivenPiece[];

/** Claude Code's own count of a context, in tokens. */
export type EngineContextUsage = {
  model: string;
  total: number;
  max: number;
  percentage: number;
  /** Where Claude Code sums the conversation up by itself. */
  foldsAt?: number;
  /** `id` and `kind` are Claude Code's names for what the category is. */
  categories: { id?: string; name: string; tokens: number; kind?: string; deferred?: true }[];
  /** The engine's own tools. */
  tools: { name: string; tokens: number }[];
  calls: { name: string; call: number; result: number }[];
  /** What Claude Code put in messages by itself. */
  attachments: { name: string; tokens: number }[];
};

/** The context of a session in tokens; `max` is the most it holds. */
export type EngineCount = Pick<EngineContextUsage, "model" | "total" | "max">;

/**
 * A file the agent read with its reading tool. `at`: when last, in ms. `tokens`: about how much of the context it takes
 * now, all its readings together; null while nothing tells it. `out`: readings that a fold, or Claude Code alone, has taken
 * out of the context since; they are not in `tokens`.
 */
export type EngineRead = { path: string; times: number; at: number; tokens: number | null; out: number };

/** What one session of an agent's was given, and what it holds. */
export type EngineInside = {
  session: string;
  /** The folder a crewmate works in, a project's or a working copy of it; null for the Group Leader and once it has none. */
  folder: string | null;
  /** What it opened with; null for one that began before the engine kept it. `preset`: Claude Code's own coding instructions stand before the parts. */
  opening: { at: number; preset: boolean; pieces: EngineGivenPiece[] } | null;
  /** Told in messages, in their order. A later one of a `section` stands for the earlier; without pieces it is taken back. `without`: what of it was not kept, by name. */
  told: { at: number; section: string; pieces: EngineGivenPiece[]; without?: string[] }[];
  tools: { name: string; description: string; way: "tool" | "command" }[] | null;
  /** What Claude Code said it has of its own. */
  client: { tools: string[]; skills: string[] } | null;
  /** `live`: counted now; else what was counted last. */
  usage: (EngineContextUsage & { at: number; live: boolean }) | null;
  /** What the last answer's request held, from the transcript. */
  full: { tokens: number; at: number } | null;
  reads: EngineRead[];
};

/** The agents' own sessions, where no request of the engine's answers. A transcript and its parts are in the engine's form. */
/** `text`: the Owner's own words, without the files handed over with them. `cancels`: false for one written under a card, which stays there. */
export type EngineWaitingMessage = { id: string; at: number; text: string; cancels: boolean };

/** `at`: when the Owner answered; `you`: the button's words, with what was written beside it. */
export type EngineAnswered = { at: number; you: string; text: string };

/** What became of a message Crew brought. `heard`: its turn has not ended; `failed`: it ended with an error. */
export type EngineRequest = {
  state: "waiting" | "heard" | "ended" | "failed";
  /** The work it is about, in the order it came to it. */
  tasks: { id: string; key: string; title: string; status: EngineTask["status"]; /** The message began it. */ began: boolean }[];
  /**
   * The ids of the open cards the Owner sees for it: those the Group Leader put up for this message or after the Owner's choice on one of
   * them, those of the work it is about, and Crew's own notice that it has no answer.
   */
  cards: string[];
};

/**
 * What calling a message back makes of a task it is about. `stops`: the message alone began it, and `stopWork` closes it. `over`: nothing of
 * it goes on or needs a word. All others are left alone: `before`, the task was there before the message; `shared`, it serves another message
 * too; `landed`, something of it is on the main branch; `merging`, a merge of it is approved or under way; `in-folder`, it changes the
 * project's own folder; `finished`, it was done.
 */
export type EngineCalledBackTask = { id: string; key: string; title: string; is: "stops" | "over" | "before" | "shared" | "landed" | "merging" | "in-folder" | "finished" };

export type EnginePictureType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";
/** The files of a message of the Owner's. `files`: texts whose words stand in the message; `data` is base64. */
export type EngineFiles = { images?: { mimeType: EnginePictureType; data: string; name: string }[]; files?: { name: string; text: string }[]; attachedFiles?: { name: string; data: string }[] };

/** The Owner's messages that Crew brings the Group Leader, each under an id Crew gives it. To the Group Leader they are the Owner's own. */
export type EnginePassed = {
  /** Settles once the engine has saved it, before any turn begins with it; one it has already is not taken twice. Rejects when it has it not. */
  take: (message: { id: string; text: string } & EngineFiles) => Promise<void>;
  /** Undefined: the engine has no such message, or the Owner cancelled it. */
  request: (id: string) => EngineRequest | undefined;
  /**
   * Takes the message back however far it has got. `cancelled`: the Group Leader never hears it, and nothing of it stays; so also when there is no
   * such message. `undoing`: from now on it can do nothing for it, and is told to undo what it did besides tasks. While `request` says
   * `heard`, its turn goes on, and a task that it was about to file for the message may still come. Harmless a second time.
   */
  callBack: (id: string) => Promise<"cancelled" | "undoing">;
  /** The tasks it is about, by what calling it back makes of each. */
  calledBack: (id: string) => EngineCalledBackTask[];
  /** The Owner's discard of each task that `stops`; settles once they are closed or refused it, which only `calledBack` tells. */
  stopWork: (id: string) => Promise<void>;
};

export type EngineSessions = {
  /** Every session there is, by its Claude id; `past`: a conversation of the Group Leader's that ended. A crewmate's come in the order they were opened. */
  all: () => { id: string; lane: string; past?: true }[];
  /** Whose the Claude session is: a crewmate's, by its task, also an earlier one of the same task; or the Group Leader's, with `past` when it ended. */
  ownerOf: (session: string) => { lane: string; past?: string } | undefined;
  /** Undefined when there is no such session yet. Asks a client that runs for its count of the context; starts no client and no turn. */
  inside: (lane: string, past?: string) => Promise<EngineInside | undefined>;
  /** How full its context is: counted now by a client that runs, else as it was counted last. Null: never. Reads no transcript. */
  count: (lane: string, past?: string) => Promise<EngineCount | null>;
  /** `past`: the id of a conversation that ended; undefined: the present one. */
  mate: {
    /** The id of the one that goes on, also between a start and its next turn; undefined until a new one has begun. */
    present: () => string | undefined;
    /** The newest first. */
    past: () => EngineConversation[];
    /**
     * As `inf:tasks:crewmate` answers; undefined when there is no such conversation. After the present one's own lines come
     * the Owner's messages it does not hold yet, by the id `ask:<the message's>`, `queued` while no turn has begun with them, and
     * with `cancels`, the message's id, while `cancel` takes it.
     */
    read: (past: string | undefined, held: string | undefined) => unknown;
    /** The Owner's messages the Group Leader has not heard, in the order they were sent. */
    waiting: () => EngineWaitingMessage[];
    /** The Owner's last answer on a card that began a turn of the Group Leader's, and its words at the end of that turn; undefined once it has replied to a later message. */
    answered: () => EngineAnswered | undefined;
    /** Cancels such a message, by its id: it never reaches the Group Leader, and nothing of it stays. `read`: it has it, and nothing changed. */
    cancel: (id: string) => Promise<"cancelled" | "read">;
    live: () => { busy: boolean; text: string; since: number | null };
    result: (past: string | undefined, ref: string) => { text: string; cut: number } | null;
    picture: (past: string | undefined, ref: string) => { mimeType: string; data: string } | null;
    /** The next turn begins a new conversation, and the present one is past. False in the middle of a turn. */
    fresh: () => Promise<boolean>;
  } & EnginePassed;
};

/** A task as another group's waits see it. */
export type EngineTask = { id: string; key: string; status: "open" | "active" | "done" | "dropped"; /** The ids of its group's tasks it waits for. */ waitsFor: string[] };

/** What became of the merge the Owner pressed on a card. `on` is the engine's word for what it waits for, `turn` for its turn to land. */
export type EngineCardMerge = { is: "waiting"; on?: string; /** Those that still run, by name. */ checks: string[] } | { is: "merged"; sha: string };

/** A card that is off the stage: answered, or taken back unseen. */
export type EngineClosedCard = {
  id: string;
  /** When it closed, in ms. */
  at: number;
  /** The Owner's answer has not reached the one who asked. */
  unheard: boolean;
  /** It asked for help with its page, and closed as the Owner gave the page back. */
  pageReturned?: true;
  merge?: EngineCardMerge;
};

/** What a card says of its task. `project` is the engine's id of its project. */
export type EngineCardTask = { key: string; title: string; project?: string; closed: boolean; /** Its crewmate is in mid-turn. */ works: boolean };

export type EngineCards = {
  /** The task of a card, however long it is closed. */
  taskOf: (taskId: string) => EngineCardTask | undefined;
  /** The newest, at most `limit`. */
  closed: (limit: number) => EngineClosedCard[];
  /** One of them in the engine's own form: as it was kept, and as `inf:cards:past` gives it. */
  whole: (id: string) => { card: unknown; past: unknown } | undefined;
  /** Where the copies of the Owner's files lie, absolute: those of that line under the card, else those that went with its answer. Pictures first. */
  sent: (id: string, line?: number) => string[];
};

/** Who gave an agent its task or its start. `task`: the one it leads, works on or is, where it has one. */
export type EngineAgent = { is: "owner" | "mate" | "lead" | "crewmate" | "program"; task?: { id: string; key: string; title: string } };

/** How a task stands to the others of its group: who leads it, whom it leads, and what it costs with all under it. */
export type EngineCrewFacts = {
  id: string;
  key: string;
  title: string;
  status: "open" | "active" | "done" | "dropped";
  createdAt: number;
  startedAt: number | null;
  /** The team lead over it. */
  lead?: string;
  /** Its agent is this specialist, by the name of its folder. */
  specialist?: string;
  /** On whose word its agent started first. Absent before the start, and where the record does not tell. */
  started?: EngineAgent;
  /** Who wrote the task down, where that is not who started it. */
  filed?: EngineAgent;
  /** It is no crewmate's task of its own: a program, one of its parts, or a review, for the work of `task`. */
  helps?: { task: string; as: "program" | "part" | "review" };
  /** The steps of its plan, without those it skipped; `now` is the short name of the present one. */
  plan?: { done: number; of: number; now?: string };
  /** Only a team lead has it, also when nobody is in it: the tasks it gave out, closed ones too, in the order they started. */
  crew?: string[];
  /** The programs it started that have not ended. `parts`: those filed so far. */
  programs?: { id: string; name: string; parts: number; done: number }[];
  /** Only for a team lead: its work is merged, and its card asks the Owner to test it. */
  waitsForTest?: true;
  /** For one of a lead's crew that is not closed: the last sentence it wrote. */
  said?: string;
  /** In dollars by list prices. `totalUsd` has all under it, and is what `limitUsd` is held against. `heldBy`: the task whose limit was reached, itself or one above it. */
  cost: { ownUsd: number; totalUsd: number; limitUsd: number | null; heldBy?: string };
};

/** A task as it is saved, for its files. A field that is not set is absent; paths are absolute. */
export type EngineTaskRecord = {
  id: string;
  key: string;
  seq: number;
  title: string;
  shortTitle?: string;
  goal: string;
  userWords: string;
  constraints?: { kind: string; text?: string }[];
  deliveryNote?: string;
  /** All its crewmate was given to read at the start. */
  prompt: string;
  /** The engine's id of its project. */
  project?: string;
  status: "open" | "active" | "done" | "dropped";
  startsByItself: boolean;
  level?: EngineLevel;
  model?: string;
  effort?: string;
  rigor: "quick" | "standard" | "reviewed";
  delivery: "local-only" | "direct-pr" | "queue-pr";
  repoDir?: string;
  worktreeDir?: string;
  branch?: string;
  testPath?: string;
  pullRequest?: { number: number; url: string };
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  closedAt?: number;
  /** Ids of tasks, as in the next three. */
  waitsOn: string[];
  relatedTo: string[];
  discoveredFrom?: string;
  replacedBy?: string;
  /** Its crewmate's Claude sessions, the oldest first. */
  sessions: string[];
  /** What happened, the oldest first. `kind` and `data` are the engine's own. */
  events: { at: number; actor: "captain" | "firstmate" | "crewmate" | "supervisor" | "host"; kind: string; text: string; data: Record<string, unknown> | null }[];
};

/** What Crew writes into files, read as it is saved. */
export type EngineRecords = {
  /** The id of everything on the engine's list of tasks. */
  tasks: () => string[];
  /** Undefined also for a row that is no work of a crewmate's, such as a question of the Owner's. */
  task: (id: string) => EngineTaskRecord | undefined;
  /** Every card there is; `closedAt` for one that is off the stage. */
  cards: () => { id: string; task?: string; closedAt?: number }[];
  /** Hears of each change of tasks once it is saved, in the middle of the engine's own work: it may only note it. `all`: every task went. */
  onChange: (hear: (change: { tasks: readonly string[]; removed: readonly string[]; all: boolean }) => void) => () => void;
};

export type Engine = {
  facts: () => EngineFacts;
  /** Read this moment, with no wait in between. */
  holding: () => EngineHolding;
  records: EngineRecords;
  /** Of every task on the board, with those above and under it, by id. With `also`, of that one and its own too, however long ago it closed. */
  crew: (also?: string) => ReadonlyMap<string, EngineCrewFacts>;
  /** The group's task of this id or key. */
  task: (ref: string) => EngineTask | undefined;
  sessions: EngineSessions;
  cards: EngineCards;
  /** One of the engine's own requests, `inf:…`, with its arguments; the engine checks them. */
  ask: (request: string, args: readonly unknown[]) => Promise<unknown>;
  /** Puts up a card of Crew's own. */
  note: (note: EngineNote) => void;
  /** Hears what the engine tells its views; gives the end of it. */
  onNews: (hear: (channel: string, payload: unknown) => void) => () => void;
  /** With `account` given. */
  account?: {
    /** Takes what another group's session heard. */
    hear: (limit: EngineLimit) => void;
    /** Another login is in the folder, or none: what stood on the old one ends. */
    loginReplaced: () => Promise<void>;
  };
  /** Ends its agents' turns and every program it started. */
  stop: () => Promise<void>;
};

/** The entry's two functions. */
export type StartEngine = (start: EngineStart) => Promise<Engine>;
/** `dataDir` is a folder of its own for its records; made when missing. */
export type OpenLogin = (options: { claudeFolder: string; dataDir: string }) => EngineLogin;
export type EngineCode = { startEngine: StartEngine; openLogin: OpenLogin };
