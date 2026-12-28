// The index entries of the lifted words of the Group Leader's commands on tasks: what create_task, update_task,
// link_tasks and settle_task answer and refuse, each rendered with made-up inputs.

import { PORTED_WORDS as DONE } from "../ported/core/orchestrator/doneClose.ts";
import { PORTED_WORDS as CONTEXT } from "../ported/core/orchestrator/firstmateContext.ts";
import { PORTED_WORDS as FIRSTMATE } from "../ported/core/orchestrator/firstmateTaskTools.ts";
import { PORTED_WORDS as HOST } from "../ported/core/orchestrator/hostOps.ts";
import { PORTED_WORDS as INTAKE } from "../ported/core/orchestrator/intake.ts";
import { PORTED_WORDS as DROP } from "../ported/core/orchestrator/taskDrop.ts";
import { PORTED_WORDS as TOOLS } from "../ported/core/pi/taskTools.ts";
import { PORTED_WORDS as GRAPH } from "../ported/core/tasks/taskGraph.ts";
import { PORTED_WORDS as LINKS } from "../ported/core/tasks/taskLinkWrites.ts";
import type { WordEntry } from "./types.ts";

type Occasion = readonly [name: string, occasion: string, render: () => string];

const TASK = { id: "3f2a9c1e", key: "QL-12", title: "Add a quiz timer" };
const CLOSED = { ...TASK, status: "dropped" } as const;
const HANDLE = `${TASK.key} "${TASK.title}"`;
const LINK = { a: TASK.key, b: "QL-13" };
const PHRASE = INTAKE.linkBlocks(LINK);
const LEAD = INTAKE.dropHeldLead({ handle: HANDLE });
const WAITS = HOST.startWaits({ handle: HANDLE, named: ['QL-13 "Store the scores"'] });

const inFile = (module: string, words: readonly Occasion[]): WordEntry[] =>
  words.map(([name, occasion, render]) => ({ name: `PORTED_WORDS.${name}`, module, receiver: "first mate", occasion, step: 5, render }));

export const FIRSTMATE_TASK_ENTRIES: readonly WordEntry[] = [
  ...inFile("core/orchestrator/firstmateContext.ts", [
    ["contextText", "Each turn begins with the facts Crew has for it.", () => CONTEXT.contextText({ context: { as_of: "Tue, Dec 22, 10:00 AM GMT+1", tasks: [{ task: TASK.key, title: TASK.title }] } })],
    ["openCardLine", "The context names a card that waits for the captain.", () => CONTEXT.openCardLine({ card: { id: "card-1a2b-colors", title: "Which colors?", actions: [1] }, by: `the crewmate of ${TASK.key}`, mark: (words) => words, digest: "Two palettes are ready.", choices: ["Warm", "Cold"] })],
    ["captainDid", "The context lists what the captain did past the first mate.", () => CONTEXT.captainDid()],
    ["captainDidMore", "The captain did more past the first mate than one context lists.", () => CONTEXT.captainDidMore({ rest: 3 })],
    ["projectScopesNote", "The context lists the group's projects.", () => CONTEXT.projectScopesNote()],
  ]),
  ...inFile("core/tasks/taskLinkWrites.ts", [["linkSelf", "link_tasks names one task twice.", () => LINKS.linkSelf({ type: "blocks" })]]),
  ...inFile("core/orchestrator/intake.ts", [
    ["unknownTask", "A call on tasks names one that is not there.", () => INTAKE.unknownTask({ ref: "QL-99", param: "task" })],
    ["linkBlocks", "The answer to a link names it: one task waits on another.", () => INTAKE.linkBlocks(LINK)],
    ["linkRelated", "The answer to a link names it: two tasks are related.", () => INTAKE.linkRelated(LINK)],
    ["linkDiscovered", "The answer to a link names it: one task was found while doing another.", () => INTAKE.linkDiscovered(LINK)],
    ["linkReplaced", "The answer to a link names it: another task does the work.", () => INTAKE.linkReplaced(LINK)],
    ["linkKnown", "link_tasks names a link that is there already.", () => INTAKE.linkKnown({ phrase: PHRASE })],
    ["linkRecorded", "link_tasks recorded a link.", () => INTAKE.linkRecorded({ phrase: PHRASE })],
    ["linkMissing", "link_tasks removes a link that is not there.", () => INTAKE.linkMissing({ phrase: PHRASE })],
    ["linkRemoved", "link_tasks removed a link.", () => INTAKE.linkRemoved({ phrase: PHRASE })],
    ["dropHeldLead", "update_task drops a task a crewmate works on: the refusal's first sentence.", () => INTAKE.dropHeldLead({ handle: HANDLE })],
    ["dropCarriedWay", "A refused drop says how a task closes whose work another task does.", () => INTAKE.dropCarriedWay({ who: "another task", key: TASK.key, by: "that task" })],
    ["dropDiscardWay", "A refused drop says what is for work nobody wants.", () => INTAKE.dropDiscardWay()],
    ["dropHeldWaits", "update_task drops a task a crewmate works on, which waits on another.", () => INTAKE.dropHeldWaits({ lead: LEAD, names: "QL-13", key: TASK.key, one: true, carried: (who) => `When ${who} does it, close it.`, discard: INTAKE.dropDiscardWay() })],
    ["dropHeld", "update_task drops a task a crewmate works on.", () => INTAKE.dropHeld({ lead: LEAD, carried: (who) => `When ${who} does it, close it.`, discard: INTAKE.dropDiscardWay() })],
    ["alreadyClosed", "update_task names a task that has closed.", () => INTAKE.alreadyClosed({ handle: HANDLE, record: CLOSED })],
    ["closedCarriedOn", "A task closed whose work another task does.", () => INTAKE.closedCarriedOn({ handle: HANDLE, other: "QL-13", named: "" })],
    ["dropped", "update_task dropped a task nobody had started.", () => INTAKE.dropped({ dropped: [], handle: HANDLE, named: "" })],
  ]),
  ...inFile("core/orchestrator/doneClose.ts", [
    ["refused", "settle_task done refuses: the frame each reason stands in.", () => DONE.refused({ handle: HANDLE, why: DONE.notReported() })],
    ["underWay", "settle_task done names a task that is being settled.", () => DONE.underWay()],
    ["alreadyClosed", "settle_task done names a task that has closed.", () => DONE.alreadyClosed({ record: CLOSED })],
    ["needsWhy", "settle_task done says neither why nor the captain's words.", () => DONE.needsWhy()],
    ["needsCarrier", "settle_task done is carried_on and names no task.", () => DONE.needsCarrier()],
    ["needsRelease", "settle_task done is released and names no release.", () => DONE.needsRelease()],
    ["needsResult", "settle_task done is finished and names no result.", () => DONE.needsResult()],
    ["needsDelivery", "settle_task done is merged and names no commit.", () => DONE.needsDelivery()],
    ["deliveryUnread", "settle_task done names a delivery nobody can read.", () => DONE.deliveryUnread({ named: "the timer branch" })],
    ["cardAsks", "settle_task done names a task whose card waits for the captain.", () => DONE.cardAsks({ asking: { title: "Merge the quiz timer?" } })],
    ["stillWorking", "settle_task done names a task whose crewmate works.", () => DONE.stillWorking()],
    ["notReported", "settle_task done names a task whose crewmate has not reported.", () => DONE.notReported()],
    ["ownOpenCarried", "The refusal over an open pull request says when it does not hold.", () => DONE.ownOpenCarried()],
    ["ownOpen", "settle_task done names a task whose own pull request is open.", () => DONE.ownOpen({ upstream: false, name: "#12", carried: DONE.ownOpenCarried() })],
    ["notMerged", "settle_task done names a commit that is not on the main branch.", () => DONE.notMerged()],
    ["notStarted", "settle_task done names a task nobody started, and nowhere its work went.", () => DONE.notStarted()],
    ["workNotMerged", "settle_task done names a task whose work is merged nowhere.", () => DONE.workNotMerged()],
    ["commitMissing", "A done close says the commit it names is not there.", () => DONE.commitMissing({ short: "abc1234" })],
    ["commitRead", "A done close says whether the commit it names is on the main branch.", () => DONE.commitRead({ on: true, short: "abc1234" })],
    ["ownPullOpen", "A done close says the task's own pull request stays open.", () => DONE.ownPullOpen({ why: "finished", name: "#12" })],
    ["carriedBy", "A done close names the task that does the work.", () => DONE.carriedBy({ carrier: TASK })],
    ["evidenceNamed", "A done close says what it rests on.", () => DONE.evidenceNamed({ why: "released", evidence: "version 1.4 has the timer" })],
    ["mergedIn", "A done close names the commit that holds the work.", () => DONE.mergedIn({ name: "commit abc1234" })],
    ["closedMerged", "settle_task closed a task whose work is merged.", () => DONE.closedMerged({ handle: HANDLE, merged: { text: "Merged in commit abc1234." }, factLine: "" })],
    ["closedAs", "settle_task closed a task as done.", () => DONE.closedAs({ handle: HANDLE, close: { reason: "finished" }, words: undefined, factLine: "" })],
  ]),
  ...inFile("core/orchestrator/hostOps.ts", [
    ["startWaits", "start_now names a task that waits on another: the refusal's first sentence.", () => HOST.startWaits({ handle: HANDLE, named: ['QL-13 "Store the scores"'] })],
    ["startWaitsOpen", "start_now names a task that waits on work that is open.", () => HOST.startWaitsOpen({ waits: WAITS })],
    ["startWaitsDropped", "start_now names a task that waits on dropped work.", () => HOST.startWaitsDropped({ waits: WAITS, plural: () => "", dead: [CLOSED], edges: "blocks QL-13 -> QL-12", rest: "" })],
    ["startNotOpen", "start_now names a task that is not open.", () => HOST.startNotOpen({ handle: HANDLE, record: CLOSED, audience: "tool" })],
    ["startUnderWay", "start_now names a task that is starting.", () => HOST.startUnderWay({ handle: HANDLE })],
  ]),
  ...inFile("core/orchestrator/taskDrop.ts", [
    ["dropUnderWay", "settle_task discards a task that is being settled.", () => DROP.dropUnderWay({ taskId: TASK.key, pending: "a merge" })],
    ["dropClosed", "settle_task discards a task that has closed.", () => DROP.dropClosed({ taskId: TASK.key, record: CLOSED })],
    ["dropWorking", "settle_task discards a task whose crewmate is on a turn.", () => DROP.dropWorking({ taskId: TASK.key, record: TASK })],
  ]),
  ...inFile("core/orchestrator/firstmateTaskTools.ts", [
    ["startsNow", "create_task filed a task that starts at once: the end of its answer.", () => FIRSTMATE.startsNow()],
    ["planned", "create_task filed a task.", () => FIRSTMATE.planned({ record: TASK, waiting: "starts when QL-13 finishes", watched: undefined, stop: undefined })],
    ["unchanged", "update_task changes nothing.", () => FIRSTMATE.unchanged({ record: TASK })],
    ["updated", "update_task changed a task.", () => FIRSTMATE.updated({ now: TASK, record: TASK, changes: ["waits for QL-13"], policyNote: "", wrote: [], repositoryMove: undefined, move: undefined, backlog: undefined, stopText: undefined })],
  ]),
  ...inFile("core/pi/taskTools.ts", [
    ["waitsUndeclared", "A task is to start by itself and the call does not say what it waits on.", () => TOOLS.waitsUndeclared({ verb: "filed" })],
    ["dropNeedsReason", "update_task drops a task and does not say why.", () => TOOLS.dropNeedsReason()],
  ]),
  ...inFile("core/tasks/taskGraph.ts", [
    ["carrierSelf", "A task is to be replaced by itself.", () => GRAPH.carrierSelf({ key: TASK.key })],
    ["carrierDropped", "A task is to be replaced by one that was dropped.", () => GRAPH.carrierDropped({ other: "QL-13", key: TASK.key })],
  ]),
];
