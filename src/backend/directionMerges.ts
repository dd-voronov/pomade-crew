// A Group Leader's merge of a crewmate's finished work under a standing direction, with no press by the Owner. The Group
// Leader names the line and judges what its words ask of the work; code checks all it can: that the Owner approved these
// very words by Crew's own record, that the line reaches the project, that the ratings it names are given and met, that
// no other line says to ask, and that the work is what its crewmate reported finished. Whatever is in doubt is refused.
// The merge itself is the one a press on the crewmate's merge card sets going (`taskLandings.ts`).

import type { SavedCard } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";

import { RISK_LEVELS } from "../process/ported/shared/risk.ts";
import { type RatingsRead, type Ratings, ratingNames, ratingsIn, READABLE_RATINGS, unmetIn } from "../directions/ratings.ts";
import { reachesProject, shownId } from "../directions/texts.ts";
import type { GroupProject } from "../groups/api.ts";
import type { ReportEvent } from "../tasks/api.ts";
import { MERGED_ON_NOTE } from "../tasks/landingTexts.ts";
import { type MergeOffer, taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { DirectionLists, ListedLine } from "./directionLists.ts";
import { handleOf } from "./filedTasks.ts";
import { lineNamed } from "./groupLeaderDirections.ts";
import type { Git } from "./git.ts";
import type { UnderDirection } from "./landings.ts";
import { branchOf, mergeAfter, type MergeCards } from "./mergeCards.ts";
import { isWorking } from "./settleTask.ts";
import { refuse, type TaskEdits } from "./taskEdits.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskLandings } from "./taskLandings.ts";

export type DirectionMerges = {
  merge(call: { task: TaskRecord; direction: string; groupId: string; tabs: readonly AgentTabInfo[] }): Promise<string>;
  /** Why a merge that is under way may not go on under its direction. */
  refusal(task: TaskRecord, under: UnderDirection): Promise<string | undefined>;
};

export type DirectionMergesOptions = {
  files: Pick<TaskFiles, "history" | "states">;
  edits: Pick<TaskEdits, "current" | "refuseStarting">;
  workspace: string;
  git: Pick<Git, "version">;
  lists: Pick<DirectionLists, "lines">;
  /** The projects of a group; undefined for a group that is not there. */
  projectsOf: (groupId: string) => Promise<readonly GroupProject[] | undefined>;
  /** Every card of the task's crewmate, with when the Owner last wrote on it. */
  cardsOf: (task: TaskRecord) => { saved: SavedCard; captainWroteAt: number }[];
  mergeCards: Pick<MergeCards, "offer">;
  landings: Pick<TaskLandings, "land">;
  /** Whether the crewmate is held, or a text is on its way to it. */
  isHeld: (folder: string) => boolean;
  hasTextWaiting: (folder: string) => boolean;
};

export function directionMerges({ files, edits, workspace, git, lists, projectsOf, cardsOf, mergeCards, landings, isHeld, hasTextWaiting }: DirectionMergesOptions): DirectionMerges {
  const no = (task: TaskRecord, why: string): string => `Nothing was merged. ${handleOf(task)} cannot merge under this direction: ${why}`;

  const lastReport = (task: TaskRecord): ReportEvent | undefined => files.history(taskFolderOf(task)).filter((event) => event.kind === "report").at(-1);
  const openMergeCard = (task: TaskRecord): SavedCard | undefined => cardsOf(task).find(({ saved }) => saved.state === "open" && mergeAfter(saved.card.actions) !== undefined)?.saved;

  /** What the crewmate rated its change: in its report, else on its open merge card. Of one rated twice, the higher counts. */
  const ratingsOf = (task: TaskRecord): Ratings => {
    const reported = lastReport(task)?.declared.risk ?? {};
    const onCard: Ratings = openMergeCard(task)?.card.risk?.declared ?? {};
    const higher = Object.entries(onCard).filter(([name, { level }]) => {
      const other = reported[name as keyof Ratings]?.level;
      return other === undefined || RISK_LEVELS.indexOf(level) > RISK_LEVELS.indexOf(other);
    });
    return { ...reported, ...Object.fromEntries(higher) };
  };

  /** Why this line, which reaches the work, is against merging it unasked; undefined when it is not, or is not for code to say. */
  const askedBy = (line: ListedLine, read: RatingsRead, ratings: Ratings): string | undefined => {
    if (read.names === "none" || !read.asks) return undefined;
    const says = `${shownId(line.id)} says to ask: "${line.text}"`;
    if (read.names === "unclear") return `${says}. Crew cannot read which ratings it means, so the captain is asked.`;
    const { missing, above } = unmetIn(read.limits, ratings);
    if (missing.length > 0) return `${says}. The crewmate gave no rating for ${ratingNames(missing)}.`;
    return above.length > 0 ? `${says}. ${ratingNames(above)} ${above.length === 1 ? "is" : "are"} rated above that.` : undefined;
  };

  /** Everything the lists and the ratings say, read afresh. */
  const underLists = (task: TaskRecord, ref: string, groupId: string, projects: readonly GroupProject[]): ListedLine | string => {
    const all = lists.lines(groupId, projects);
    const line = lineNamed(all, ref);
    if (typeof line === "string") return line;
    const reaches = (each: ListedLine): boolean => each.reach.to === "first-mate" || reachesProject(each, task.projectId);
    const its = `${shownId(line.id)}, "${line.text}",`;
    if (line.isNew) return `${its} is new: the captain has not approved it, and a new line is no permission.`;
    if (!line.heard) return `${its} is approved in the file alone. Crew has no record that the captain approved these words, and any agent can write the file. Once they said it, in a message or on a card, save it with \`direction replace\` and --from.`;
    if (!reaches(line)) return `${its} is not for this task's project.`;
    const ratings = ratingsOf(task);
    const read = ratingsIn(line.text);
    if (read.names === "unclear") return `${its} names ratings in words Crew does not read, and it guesses none. Forms it reads: ${READABLE_RATINGS}.`;
    if (read.names === "ratings") {
      const { missing, above } = unmetIn(read.limits, ratings);
      if (missing.length > 0) return `${its} needs a rating the crewmate did not give: ${ratingNames(missing)}. One that is left out never counts as low. Have it report finished again with its ratings.`;
      if (above.length > 0) return `${its} is not met: ${above.map((name) => `${ratingNames([name])} is rated ${ratings[name]?.level ?? "high"}`).join(", ")}.`;
    }
    const asks = all.filter((each) => each !== line && reaches(each)).flatMap((each) => askedBy(each, ratingsIn(each.text), ratings) ?? []);
    return asks[0] ?? line;
  };

  /** The card on which the Owner answered or wrote since the report. */
  const captainSince = (task: TaskRecord, report: ReportEvent): string | undefined =>
    cardsOf(task).find(({ saved, captainWroteAt }) => captainWroteAt >= report.at || (saved.state === "answered" && saved.answered.at >= report.at))?.saved.card.title;
  const captainSpoke = (title: string): string => `the captain answered or wrote on its card "${title}" after the last report.`;

  /** Why the work is not what its crewmate reported finished, with nothing said since. */
  const unfinished = (task: TaskRecord, groupId: string, tabs: readonly AgentTabInfo[]): string | undefined => {
    const folder = taskFolderOf(task);
    if (task.startedBy?.mateOf !== groupId) return "another agent started its crewmate and hears its reports.";
    if (isWorking(task, tabs)) return "its crewmate is at work.";
    if (isHeld(folder)) return "its crewmate is paused or its session was cut off.";
    if (hasTextWaiting(folder)) return "a text is on its way to its crewmate.";
    const history = files.history(folder);
    const report = lastReport(task);
    if (!report?.declared.finished) return "its crewmate has not reported it finished.";
    const { needsFirstmate, waitingOnCaptain, checkBack, waitsOn, stop } = report.declared;
    if (needsFirstmate !== undefined || waitingOnCaptain || checkBack || waitsOn?.length || stop) return "its last report says that it waits for something.";
    if (files.states(folder).some((state) => state.at > report.at && state.state === "working")) return "its crewmate worked on after it reported. Have it report finished again.";
    if (history.slice(history.findIndex((event) => event.kind === "report" && event.file === report.file)).some(({ kind }) => kind === "message")) return "its crewmate was told something after it reported. Have it report finished again.";
    const spoke = captainSince(task, report);
    if (spoke !== undefined) return captainSpoke(spoke);
    for (const { saved } of cardsOf(task)) {
      const { title } = saved.card;
      if (saved.state !== "open") continue;
      if (mergeAfter(saved.card.actions) === undefined) {
        if (saved.card.actions.length > 0) return `its card "${title}" waits for the captain's choice.`;
      } else if ((saved.card.requiredActions ?? []).length > 0) return `its merge card "${title}" names steps that only the captain can take.`;
    }
    return undefined;
  };

  const offerFor = async (task: TaskRecord): Promise<Omit<MergeOffer, "cardId"> | MergeOffer> => {
    const card = openMergeCard(task);
    const shown = card && task.offers?.find(({ cardId }) => cardId === card.card.id);
    if (shown) return { ...shown, after: "close" };
    const made = await mergeCards.offer(task, { title: task.title, after: "close" });
    if (!made.ok) return refuse(no(task, `a merge card of this version is refused, and so is this merge. ${made.refusal}`));
    return made.maintainer === undefined ? made.offer : refuse(no(task, `the account on this computer cannot merge in ${made.maintainer}: its maintainer decides.`));
  };

  return {
    async refusal(task, { id, text, groupId }) {
      // The merge may have waited a while, with the crewmate's card open to the Owner.
      const report = lastReport(task);
      const spoke = report && captainSince(task, report);
      if (spoke !== undefined) return `T${captainSpoke(spoke).slice(1)}`;
      const line = underLists(task, id, groupId, (await projectsOf(groupId)) ?? []);
      return typeof line === "string" ? line : line.text === text ? undefined : "The direction is not in the words this merge was for.";
    },
    async merge({ task: named, direction, groupId, tabs }) {
      edits.refuseStarting([named]);
      const { status } = named;
      if (status !== "active") return refuse(`Nothing was merged. ${handleOf(named)} ${status === "open" ? "has not started, so there is nothing to merge" : "is closed"}.`);
      const projects = (await projectsOf(groupId)) ?? [];
      const stands = (task: TaskRecord): ListedLine => {
        const not = unfinished(task, groupId, tabs);
        if (not !== undefined) return refuse(no(task, not));
        const line = underLists(task, direction, groupId, projects);
        return typeof line === "string" ? refuse(no(task, line)) : line;
      };
      stands(named);
      const at = branchOf(workspace, named);
      const head = at && (await git.version(at.repo, at.branch));
      const reported = lastReport(named)?.head;
      if (head === undefined || reported === undefined) refuse(no(named, "Crew does not know which version of its branch was reported finished. Have it report finished again."));
      if (head !== reported) refuse(no(named, `its branch is at ${head?.slice(0, 7)}, and ${reported?.slice(0, 7)} was reported finished. Have it report finished again.`));
      const offer = await offerFor(named);
      // What was read before the offer was made may have changed while it was.
      const task = edits.current(named);
      const line = stands(task);
      const under: UnderDirection = { id: line.id, text: line.text, groupId };
      const made = await landings.land({ own: { folder: taskFolderOf(task), task }, under, offer }, () => {
        const now = underLists(task, line.id, groupId, projects);
        return typeof now === "string" ? now : undefined;
      });
      if (typeof made === "string") return refuse(no(task, made));
      if (made.status === "refused") return refuse(`Nothing was merged. ${handleOf(task)}: ${made.reason} Its crewmate is told, and reports again.`);
      if (made.status === "waiting") return `The merge of ${handleOf(task)} is on its way and waits: ${made.reason} You hear when it is over.`;
      const { commit, pullRequest, leftOut } = made;
      return [
        `Merged ${handleOf(task)}${pullRequest !== undefined ? ` with pull request #${pullRequest} on GitHub` : " into main"}${commit !== null ? `, as ${commit.slice(0, 7)}` : ""}, under ${shownId(line.id)}: "${line.text}". The task is done and its crewmate ended.`,
        ...(leftOut.length > 0 ? [`Kept out as copies of private files: ${leftOut.join(", ")}.`] : []),
        MERGED_ON_NOTE,
      ].join(" ");
    },
  };
}
