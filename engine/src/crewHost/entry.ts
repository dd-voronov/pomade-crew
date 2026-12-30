import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { hostPrograms } from "@core/hostPrograms";
import { nameReadOnlyFolders } from "@core/workspace/readOnlyFolders";
import { type Core, startCore } from "@core/index";
import { everUnderLead } from "@core/orchestrator/chain";
import { OwnCore } from "@core/ownCore";
import { onStage } from "@shared/cards";
import { followHourCycle } from "@shared/i18n/format";
import type { StartEngine } from "../../../src/engine/contract";
import { agentSessions } from "./agentSessions";
import { tellAtWork } from "./atWork";
import { closedCards } from "./closedCards";
import { crewFacts } from "./crewFacts";
import { sentCopies } from "./sentCopies";
import { firstStart } from "./firstStart";
import { holdingNow } from "./holding";
import { crewHost } from "./host";
import { insideSessions } from "./inside";
import { crewLimits, loginReplaced } from "./limits";
import { crewModels } from "./models";
import { raiseNote } from "./notes";
import { passedMessages } from "./passed";
import { crewPages } from "./browserPages";
import { crewPolicy } from "./policy";
import { readyProcess } from "./process";
import { crewRecords } from "./records";

export { openLogin } from "./login";

/** The folder the build put this file in, with the helpers' files and `resources/` beside it. */
const BUILT = fileURLToPath(new URL(".", import.meta.url));

/** Starts one group's core. Several run beside each other in one process (`ownCore.ts`). */
export const startEngine: StartEngine = async ({
  dataDir,
  copiesDir,
  claudeFolder,
  version,
  texts,
  say,
  directions,
  mergeRules,
  cardChoices,
  outsideWaits,
  passedRequests,
  crewPlaces,
  limits: ownersLimits,
  restartHold,
  landing,
  browsers,
  clearing,
  pushes,
  folders,
  readOnly,
  projects,
  instructions,
  documents,
  models,
  account,
  atWork,
  quietLooks,
  specialists,
  hourCycle,
  programs,
  leftOut,
  runbooks,
  programRules,
}) => {
  readyProcess(claudeFolder, instructions);
  // One computer, and so one answer for every core.
  followHourCycle(hourCycle);
  const own = new OwnCore();
  const limits = crewLimits(account);
  const choice = models && crewModels(models, say);
  const pages = browsers && crewPages(browsers, (work) => own.run(work));
  // A change of a file comes from outside the core, and is heard inside it.
  const heard = directions && {
    ...directions,
    onChange: (hear: () => void) => directions.onChange(() => own.run(hear)),
  };
  const switches = runbooks && {
    ...runbooks,
    onChange: (hear: () => void) => runbooks.onChange(() => own.run(hear)),
  };
  const core: Core = await own.run(async () => {
    hostPrograms.set(programs);
    firstStart(dataDir, claudeFolder);
    nameReadOnlyFolders(
      readOnly && { ...readOnly, shellPrograms: join(BUILT, "resources", "axi-bin") },
    );
    const host = crewHost({
      dataDir,
      copiesDir,
      version,
      built: BUILT,
      say,
      ...(heard ? { directions: heard } : {}),
      ...(mergeRules ? { mergeRules } : {}),
      ...(cardChoices ? { cardChoices } : {}),
      ...(outsideWaits ? { outsideWaits } : {}),
      ...(passedRequests ? { passedRequests } : {}),
      ...(crewPlaces ? { crewPlaces } : {}),
      ...(ownersLimits ? { limits: ownersLimits } : {}),
      ...(restartHold ? { restartHold } : {}),
      ...(landing ? { landing } : {}),
      ...(pages ? { browserPages: pages.pages } : {}),
      ...(clearing ? { clearing } : {}),
      ...(pushes ? { pushes } : {}),
      ...(folders ? { folders } : {}),
      ...(projects ? { projects } : {}),
      ...(account || choice ? { account: limits.host } : {}),
      ...(choice ? { routing: choice.routing } : {}),
      ...(quietLooks ? { quietLooks } : {}),
      ...(leftOut ? { leftOut } : {}),
      ...(switches ? { runbooks: switches } : {}),
      ...(programRules ? { programRules } : {}),
    });
    return startCore(
      { ...host, agentTexts: texts, ...(documents ? { documents } : {}), ...(specialists ? { specialists } : {}) },
      { policy: await crewPolicy(dataDir), startedByCommand: true },
    );
  });
  const { services, events, dispatch } = core;
  // A page wakes its crewmate, which is opened on its own model only once the account's models were read.
  if (pages) void own.run(() => services.servedModels.refreshAll()).then(pages.up, pages.up);
  own.run(() => choice?.follow(services, limits.hear, (work) => own.run(work)));
  const unlook = events.subscribe((channel) => {
    if (channel === "inf:models:changed") own.run(() => choice?.look());
  });
  const sessions = agentSessions(services);
  const passed = passedMessages(services, say);
  const within = insideSessions(services);
  const records = crewRecords(services);
  const crew = crewFacts(services);
  const closed = closedCards(
    services.recordDatabase,
    (id) => services.tasks.get(id),
    (card) => services.supervisor.cards.askedAbout(card),
    (taskId) => everUnderLead(services.tasks, taskId),
  );
  const noMoreWork = atWork && own.run(() => tellAtWork(core, atWork));
  return {
    facts: () =>
      own.run(() => ({
        models: services.availableModels().length,
        openTasks: services.tasks.list().filter(({ status }) => status !== "done" && status !== "dropped")
          .length,
        openCards: services.supervisor.cards.snapshot().filter(onStage).length,
      })),
    holding: () => own.run(() => holdingNow(core)),
    sessions: {
      all: () => own.run(() => sessions.all()),
      inside: (lane, past) => own.run(() => within.of(lane, past)),
      count: (lane, past) => own.run(() => within.count(lane, past)),
      ownerOf: (session) => own.run(() => sessions.ownerOf(session)),
      mate: {
        present: () => own.run(() => sessions.mate.present()),
        past: () => own.run(() => sessions.mate.past()),
        read: (past, held) => own.run(() => sessions.mate.read(past, held)),
        waiting: () => own.run(() => sessions.mate.waiting()),
        answered: () => own.run(() => sessions.mate.answered()),
        cancel: (id) => own.run(() => sessions.mate.cancel(id)),
        live: () => own.run(() => sessions.mate.live()),
        result: (past, ref) => own.run(() => sessions.mate.result(past, ref)),
        picture: (past, ref) => own.run(() => sessions.mate.picture(past, ref)),
        fresh: () => own.run(() => sessions.mate.fresh()),
        take: (message) => own.run(() => passed.take(message)),
        request: (id) => own.run(() => passed.request(id)),
        callBack: (id) => own.run(() => passed.callBack(id)),
        calledBack: (id) => own.run(() => passed.calledBack(id)),
        stopWork: (id) => own.run(() => passed.stopWork(id)),
      },
    },
    cards: {
      taskOf: (id) => own.run(() => closed.taskOf(id)),
      closed: (limit) => own.run(() => closed.closed(limit)),
      whole: (id) => own.run(() => closed.whole(id)),
      sent: (id, line) => own.run(() => sentCopies(services.recordDatabase, id, line)),
    },
    crew: (also) => own.run(() => crew(also)),
    records: {
      tasks: () => own.run(() => records.tasks()),
      task: (id) => own.run(() => records.task(id)),
      cards: () => own.run(() => records.cards()),
      onChange: (hear) => own.run(() => records.onChange(hear)),
    },
    ask: (request, args) =>
      own.run(async () => dispatch(request as Parameters<typeof dispatch>[0], args as never)),
    onNews: (hear) => events.subscribe((channel, payload) => hear(channel, payload)),
    task: (ref) =>
      own.run(() => {
        const { tasks } = services;
        const record = tasks.resolve(ref);
        return (
          record && {
            id: record.id,
            key: record.key || record.id,
            status: record.status,
            waitsFor: tasks.graph.waitingOn(record.id).map(({ id }) => id),
          }
        );
      }),
    note: (note) => own.run(() => raiseNote(core, note)),
    account: {
      hear: (limit) => own.run(() => limits.take(limit)),
      loginReplaced: () => own.run(() => loginReplaced(services)),
    },
    stop: () => {
      unlook();
      choice?.stop();
      noMoreWork?.();
      pages?.down();
      return own.run(() => core.dispose());
    },
  };
};
