// Everything the backend makes of the tasks folder beside its API, put together in one place: who the crewmates
// are and where, the texts on their way, their turns, their merge cards and the landings of those, and the starts.
// The parts know each other here and nowhere else.

import { join } from "node:path";

import type { HostClient } from "pomade-kit/sdk";

import type { CardsChanged } from "../cards/api.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { type TaskTimes, taskTimes } from "../tasks/times.ts";
import { ownerOfProject } from "./caller.ts";
import type { CardTasks } from "./cardService.ts";
import { type CrewmateCalls, crewmateCalls } from "./crewmateCalls.ts";
import { crewmateCards } from "./crewmateCards.ts";
import { type CrewmateStates, crewmateStates } from "./crewmateStates.ts";
import { type CrewmateTabs, crewmateTabs } from "./crewmateTabs.ts";
import { type CrewmateTurns, crewmateTurns } from "./crewmateTurns.ts";
import type { CardStore } from "./emitCard.ts";
import { afterClose } from "./closeTask.ts";
import { type EndCrewmate, endCrewmate } from "./endCrewmate.ts";
import { type FirstMateCalls, firstMateCalls } from "./firstMateCalls.ts";
import type { Git } from "./git.ts";
import { type KeptTexts, keptTexts } from "./keptTexts.ts";
import { type BeforeMergeCard, mergeAfter, type MergeCards, mergeCards } from "./mergeCards.ts";
import { taskOfCaller } from "./ownTasks.ts";
import type { PullRequests } from "./pullRequests.ts";
import { type QueuedStarts, queuedStarts } from "./queuedStarts.ts";
import { type SettleTask, settleTask } from "./settleTask.ts";
import { crewmateStarts, type Starts } from "./startCrewmate.ts";
import { taskEdits } from "./taskEdits.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";
import { type BeforeMerge, type TaskLandings, taskLandings } from "./taskLandings.ts";
import { isOpen, taskOfId } from "./taskWaits.ts";

export type CrewPartsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  store: CardStore;
  /** The app's machine-local state. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  git: Git;
  /** Pomade; undefined while it is away. */
  host: () => HostClient | undefined;
  changed: (change: CardsChanged) => void;
  /** A task closed. */
  closed: () => void;
  say: (words: string) => void;
  now?: () => number;
  /** Steps of their own around a merge card and its landing; without them there is nothing to do there. */
  beforeMergeCard?: BeforeMergeCard;
  beforeMerge?: BeforeMerge;
  /** GitHub, for the tasks that are delivered as pull requests; without it there are none. */
  pullRequests?: PullRequests;
};

export type CrewParts = {
  crewmates: CrewmateTabs;
  messages: KeptTexts;
  news: KeptTexts;
  turns: CrewmateTurns;
  states: CrewmateStates;
  /** The task's times as they are now; null for one nobody has started. */
  timesOf: (task: TaskRecord) => TaskTimes | null;
  mergeCards: MergeCards;
  landings: TaskLandings;
  end: EndCrewmate;
  starts: Starts;
  crewmateCalls: CrewmateCalls;
  firstMateCalls: FirstMateCalls;
  queued: QueuedStarts;
  /** What the cards' API asks of tasks. */
  cardTasks: CardTasks;
  /** Whether the task of this id has closed, or is gone. */
  taskClosed: (id: string) => boolean;
  stop: () => void;
};

export function crewParts(options: CrewPartsOptions): CrewParts {
  const { files, index, store, state, workspace, git, host, changed, closed, say, beforeMergeCard, beforeMerge, pullRequests, now = Date.now } = options;
  const agentTabs = (): HostClient["agentTabs"] | undefined => host()?.agentTabs;
  const crewmates = crewmateTabs({ files, index, now });
  const kept = (folder: string, what: string, agentOf: CrewmateTabs["agentOf"]): KeptTexts => keptTexts({ folder: join(state, folder), what, agentOf, agentTabs, changed: () => {}, say, now });
  const messages = kept("messages", "The message", crewmates.agentOf);
  const news = kept("news", "The news", crewmates.starterOf);
  const cards = crewmateCards(store);
  const states = crewmateStates({ files, index, state, agentTabs, cards, say, now });
  const turns = crewmateTurns({
    files,
    index,
    state,
    agentTabs,
    openCards: cards.open,
    messages,
    news,
    // A turn may end with a commit the crewmate's merge card does not show.
    turnEnded: (folder) => void merge.follow(folder).catch((error: unknown) => say(`the merge cards of ${folder} were not looked at: ${String(error)}`)),
    say,
    now,
  });
  const merge = mergeCards({ files, index, store, workspace, git, isLanding: (folder) => landings.isLanding(folder), messages, changed, say, now, ...(beforeMergeCard ? { beforeMergeCard } : {}), ...(pullRequests ? { pullRequests } : {}) });
  const end = endCrewmate({ agentTabs, crewmates, turns, say });
  const landings: TaskLandings = taskLandings({
    files,
    index,
    state,
    workspace,
    store,
    git,
    host,
    mergeCards: merge,
    end,
    turns,
    messages,
    news,
    isSettling: (folder) => settling.isSettling(folder),
    closed: () => {
      closed();
      queued.sweep();
    },
    changed,
    say,
    now,
    ...(beforeMerge ? { beforeMerge } : {}),
    ...(pullRequests ? { pullRequests } : {}),
  });
  const starts = crewmateStarts({ files, index, state, workspace, git, host, started: states.started, say, now, ...(pullRequests ? { pullRequests } : {}) });
  const queued = queuedStarts({ files, index, starts, connected: () => host() !== undefined, news, say, now });
  const edits = taskEdits({ files, index, starts, now });
  const follows = afterClose({ files, index, store, turns, messages, changed, now });
  const settling: SettleTask = settleTask({
    files,
    index,
    edits,
    workspace,
    git,
    mergeCards: merge,
    isLanding: landings.isLanding,
    openCards: (task) =>
      cards.open(task).flatMap(({ id, decides }) => {
        const read = store.files.read({ owner: ownerOfProject(task.projectId), cardId: id });
        return read.status === "ok" ? [{ title: read.saved.card.title, decides, merges: mergeAfter(read.saved.card.actions) !== undefined }] : [];
      }),
    end,
    messages,
    news,
    afterClose: (...closing) => {
      follows(...closing);
      closed();
    },
    now,
    ...(pullRequests ? { pullRequests } : {}),
  });
  return {
    crewmates,
    messages,
    news,
    turns,
    states,
    timesOf: (task) => (task.startedAt === undefined ? null : taskTimes({ startedAt: task.startedAt, ...(task.closedAt !== undefined ? { closedAt: task.closedAt } : {}) }, states.of(taskFolderOf(task)), cards.places(task).map(store.reviews.of), now())),
    mergeCards: merge,
    landings,
    end,
    starts,
    firstMateCalls: firstMateCalls({ files, index, edits, settling, starts, queued, workspace, host, say, now }),
    queued,
    crewmateCalls: crewmateCalls({ files, index, cards, turns, starts, now }),
    cardTasks: {
      ownTask: (caller, tabs) => taskOfCaller(files, index, caller, tabs),
      named(ref, projectId) {
        const near = index.named(ref, projectId);
        const [row] = near.length > 0 ? near : index.named(ref);
        const read = row && files.read(folderOfPath(row.path));
        return read?.status === "ok" ? read.task : undefined;
      },
      mergeCards: merge,
      landings,
    },
    taskClosed(id) {
      const task = taskOfId(files, index, id);
      // A file that cannot be read says nothing; one that is gone will never close.
      return task ? !isOpen(task) : index.named(id).length === 0;
    },
    stop() {
      landings.stop();
      turns.stop();
      states.stop();
      messages.stop();
      news.stop();
    },
  };
}
