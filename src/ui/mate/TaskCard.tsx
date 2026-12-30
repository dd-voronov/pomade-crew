// The task of one of the crew in the main popup: what it does, its steps, times and session, what was asked, and the
// buttons to hold it, end it and go to it. A team lead's has its crew too (`LeadParts.tsx`), which these buttons cover.

import type { PopupItem } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import { effortName, modelName } from "../../tasks/modelTexts";
import type { SessionFacts, PlacedAgent } from "../../tasks/onScreen";
import { pageItem, pageLine } from "../cards/taskPage";
import { usePage } from "../cards/usePage";
import { Button } from "../core/Button";
import { CodeText } from "../core/CodeText";
import { PauseIcon, PlayIcon, StopIcon } from "../core/icons";
import { notHereWords } from "../core/offWords";
import { StatePage } from "../core/StatePage";
import { fullTime, sinceWords } from "../core/time";
import { continueCrewmate, pauseCrewmate, stopCrewmate } from "./crewCalls";
import type { CrewState } from "./crewState";
import { Difficulty } from "./Difficulty";
import { Face, StateWords } from "./Face";
import { KeptOfTask } from "./KeptWork";
import { CrewList, LeadFigures, Programs } from "./LeadParts";
import { PopupFrame } from "./PopupFrame";
import styles from "./TaskCard.module.css";
import { type Crewmate, type CrewProject, type LeadOf, useTask } from "./useCrew";
import { useSession } from "./useSession";
import { agentName, dollarWords, exactDollars, fullModelName, levelOf, noTerminal, roleWords, timeWords, tokenWords } from "./words";

export type TaskCardProps = {
  host: HostClient;
  project: CrewProject;
  /** The group whose crew it is of. */
  groupId: string;
  taskId: string;
  /** What the crew's list knows of it, until the task itself is read. */
  known: Crewmate | undefined;
  /** A team lead's open crew. */
  crew: readonly Crewmate[];
  now: number;
  tools: ReactNode;
  /** Undefined beside another popup: as wide as its place. */
  width: number | undefined;
  /** Stop was pressed once, and waits for the second press. */
  confirming: boolean;
  onConfirm: (confirming: boolean) => void;
  onOpenCard: (crewmate: Crewmate) => void;
  /** Back to its team lead, whose popup it was opened from. */
  onBack: (() => void) | undefined;
  onOpenLead: (lead: LeadOf) => void;
  /** One of its own crew. */
  onOpenMember: (taskId: string) => void;
  onOpenTerminal: () => void;
  onOpenInProject: (crewmate: Crewmate) => Promise<string | undefined>;
  onOpenPage: (page: PopupItem) => void;
  /** Something was done to the crewmate. */
  onChanged: () => void;
};

const HELD: ReadonlySet<CrewState> = new Set(["paused", "stopped", "broken", "cut-off", "closed", "ended", "held", "paused-crew", "paused-lead"]);

export function TaskCard(props: TaskCardProps): ReactElement {
  const { host, project, taskId, known, now, tools, width } = props;
  const { loaded, reload } = useTask(host, project, taskId, now);
  const crewmate = loaded.status === "ready" ? loaded.value : known;
  if (!crewmate || "gone" in crewmate) {
    const words = crewmate && notHereWords("task", crewmate.off);
    return (
      <PopupFrame tag="Task" name={project.name} tools={tools} width={width}>
        <div className={styles.empty}>{words && <StatePage title={words.title}>{words.text}</StatePage>}</div>
      </PopupFrame>
    );
  }
  return <Shown {...props} crewmate={crewmate} reload={reload} />;
}

function Shown({ host, groupId, crewmate, crew, now, tools, width, confirming, onConfirm, onOpenCard, onBack, onOpenLead, onOpenMember, onOpenTerminal, onOpenInProject, onOpenPage, onChanged, reload }: TaskCardProps & { crewmate: Crewmate; reload: () => void }): ReactElement {
  const { project, task, state, steps, card, lead, gaveTo } = crewmate;
  const isLead = task.role === "lead";
  const withCrew = isLead && crew.length > 0;
  const told = useSession(host, task.crewmate?.sessionId);
  const { own } = crewmate;
  const session = crewmate.session ?? told;
  const page = own ? { groupId, task: task.id } : undefined;
  const web = usePage(host, page);
  const [refusal, setRefusal] = useState<string>();
  const [busy, setBusy] = useState(false);
  const run = (work: () => Promise<string | undefined>) => {
    setBusy(true);
    setRefusal(undefined);
    void work().then((said) => {
      setBusy(false);
      setRefusal(said);
      reload();
      onChanged();
    });
  };
  const foot = confirming ? (
    <>
      <span className={styles.question}>
        <b>
          Stop {task.key}
          {withCrew && ` and its crew of ${crew.length}`} now?
        </b>{" "}
        {withCrew ? "Their sessions end at once. The tasks and their files stay." : "Its session ends at once. The task and its files stay."}
      </span>
      <Button onPress={() => onConfirm(false)}>Cancel</Button>
      <Button
        look="stop"
        onPress={() => {
          onConfirm(false);
          run(() => stopCrewmate(host, crewmate));
        }}
      >
        {own ? "Stop now" : "Stop"}
      </Button>
    </>
  ) : (
    <>
      <Hold crewmate={crewmate} withCrew={withCrew} busy={busy} onPause={() => run(() => pauseCrewmate(host, crewmate))} onContinue={() => run(() => continueCrewmate(host, crewmate))} />
      <Button look="danger" square name="Stop" hint={withCrew && crewmate.canStop ? "Stop it and its crew now" : crewmate.isOpen ? "Stop now and end the session" : crewmate.canStop ? "Stop it, so that it does not go on" : "Its session is not open"} onPress={crewmate.canStop && !busy ? () => onConfirm(true) : undefined}>
        <StopIcon />
      </Button>
      <span className={styles.gap} />
      <span className={own ? styles.roomy : undefined}>
        <Button look="ghost" hint={crewmate.hasTab ? "Go to its tab in the project" : "Its session is not open in any tab"} onPress={crewmate.hasTab ? () => run(() => onOpenInProject(crewmate)) : undefined}>
          Open in project
        </Button>
      </span>
      <Button look="primary" hint={noTerminal(crewmate)} onPress={crewmate.hasTab ? onOpenTerminal : undefined}>
        {own ? "Open session" : "Open terminal"}
      </Button>
    </>
  );
  return (
    <PopupFrame tag={tagOf(crewmate)} name={[...(task.specialist === undefined ? [] : [roleWords(task.specialist)]), task.key, project.name].join(" · ")} back={onBack && lead && { to: `${lead.key}, ${withoutCodeMarks(lead.title)}`, onPress: onBack }} tools={tools} width={width} collapses={own} foot={foot}>
      <h1 className={styles.title}>
        <CodeText>{task.title}</CodeText>
      </h1>
      {refusal !== undefined && (
        <p className={styles.refusal} role="alert">
          {refusal}
        </p>
      )}
      <div className={styles.body} tabIndex={0} role="region" aria-label="Task">
        <div className={styles.state}>
          <Face state={state} project={project} />
          <div>
            <StateWords state={state} />
            <p>{crewmate.now}</p>
          </div>
          {card && (
            <Button size="small" onPress={() => onOpenCard(crewmate)}>
              Open its card
            </Button>
          )}
        </div>
        {own && state === "dropped" && <KeptOfTask host={host} groupId={groupId} project={project} task={task.id} />}
        {isLead && <LeadFigures task={task} crew={crew} />}
        {isLead && <CrewList crew={crew} finished={gaveTo.filter((each) => each.state === "done" || each.state === "dropped")} project={project} state={state} onOpen={onOpenMember} />}
        {task.programs && task.programs.length > 0 && <Programs programs={task.programs} />}
        <h2>{isLead ? "Plan" : "Steps"}</h2>
        {steps.length === 0 ? (
          <p className={styles.faint}>It has not said its steps yet.</p>
        ) : (
          <ol className={styles.steps}>
            {steps.map((step, at) => (
              <li key={at} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}>
                {step.label}
              </li>
            ))}
          </ol>
        )}
        {task.specialist !== undefined && <p className={styles.may}>A specialist reads, searches the web and writes documents in its project. It asks on a card before it sends, deletes or changes anything else.</p>}
        <h2>Time</h2>
        <Times crewmate={crewmate} now={now} />
        <h2>Session</h2>
        <Session crewmate={crewmate} session={session} onOpenLead={(one) => (onBack && one.id === lead?.id ? onBack() : onOpenLead(one))} page={page && web ? { line: pageLine(web), onPress: () => onOpenPage(pageItem(page)) } : undefined} />
        <h2>{lead ? "What its team lead asked" : "What you asked"}</h2>
        {lead ? <p className={styles.faint}>Its brief is at the start of its session.</p> : task.intent.userWords.trim() === "" ? <p className={styles.faint}>An agent filed it, with no words of yours.</p> : <p className={styles.asked}>“{task.intent.userWords.trim()}”</p>}
      </div>
    </PopupFrame>
  );
}

/** One that stands under nobody and leads nobody is a task as in a crew of the terminals. */
const tagOf = ({ task, lead }: Crewmate): string => (task.role === "lead" ? "Team lead" : task.specialist !== undefined ? "Specialist" : lead ? "Crewmate" : "Task");

/** Pause while it works or would go on by itself; Continue once something holds it. */
function Hold({ crewmate: { state, canPause }, withCrew, busy, onPause, onContinue }: { crewmate: Crewmate; withCrew: boolean; busy: boolean; onPause: () => void; onContinue: () => void }): ReactElement {
  if (HELD.has(state) && !canPause) {
    return (
      <Button square name="Continue" hint={state === "broken" ? "Start it again" : withCrew ? "Continue, with its crew" : "Continue"} onPress={busy ? undefined : onContinue}>
        <PlayIcon />
      </Button>
    );
  }
  const works = state === "working" || state === "crew" || state === "program";
  return (
    <Button square name="Pause" hint={withCrew && works ? "Pause it and its crew, each after the step it is on" : state === "working" ? "Pause after the step it is on" : state === "pausing" ? "It pauses after this step" : canPause ? "Pause it, so that it does not go on by itself" : "It is not at work"} onPress={canPause && !busy ? onPause : undefined}>
      <PauseIcon />
    </Button>
  );
}

function Times({ crewmate: { times }, now }: { crewmate: Crewmate; now: number }): ReactElement {
  if (!times) return <p className={styles.faint}>Not started</p>;
  const { parts, reviewing, turnaround, startedAt } = times;
  const rows: [string, number | null][] = [
    ["worked", parts && parts.working],
    ["waited for you", parts && parts.waiting],
    ["you reviewed", reviewing],
    ["since the start", turnaround],
  ];
  return (
    <>
      <dl className={styles.times}>
        {rows.map(([name, ms]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd title={ms === null ? "Not recorded" : undefined}>{ms === null ? "–" : timeWords(ms)}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.faint} title={fullTime(startedAt)}>
        Started {sinceWords(startedAt, now)}
      </p>
    </>
  );
}

/** What it spent of what it may; of a lead with a crew, who spent it: the limit stands with the plan. */
function costWords({ cost, programs, role }: Crewmate["task"], hadCrew: boolean): string | undefined {
  if (!cost) return undefined;
  const { ownUsd, totalUsd, limitUsd } = cost;
  if (role === "lead" && hadCrew) return `${exactDollars(ownUsd)} itself, ${exactDollars(Math.max(0, totalUsd - ownUsd))} its crew`;
  return `about ${exactDollars(totalUsd)}${limitUsd === null ? "" : ` of ${dollarWords(limitUsd)}`}${programs?.length ? ", its program included" : ""}`;
}

/** Who started its agent, or wrote its task down: a task is opened with a press. */
function Agent({ agent, onOpen }: { agent: PlacedAgent; onOpen: (task: LeadOf) => void }): ReactElement {
  const { is, task } = agent;
  if (!task || is === "program") return <>{agentName(agent)}</>;
  return (
    <button type="button" className={styles.page} title={`Show ${task.key}`} onClick={() => onOpen(task)}>
      {task.key} {withoutCodeMarks(task.title)}
    </button>
  );
}

function Session({ crewmate: { task, own, lead, gaveTo }, session, onOpenLead, page }: { crewmate: Crewmate; session: SessionFacts | "off" | undefined; onOpenLead: (lead: LeadOf) => void; page: { line: string; onPress: () => void } | undefined }): ReactElement {
  const facts = session === "off" ? undefined : session;
  const none = facts === undefined && task.crewmate?.sessionId === undefined ? "It has no session yet" : session === undefined ? "" : session === "off" ? "The Agents app does not tell" : "Not known yet";
  const model = facts?.model ? fullModelName(facts.model) : task.model === undefined ? undefined : modelName(task.model);
  const effort = facts?.effort ?? task.effort;
  const used = facts?.context && Math.min(100, Math.round((100 * facts.context.used) / facts.context.window));
  const inCrew = task.role === "lead" || lead || task.specialist !== undefined || task.programs?.length ? costWords(task, gaveTo.length > 0) : undefined;
  return (
    <dl className={styles.session}>
      {task.started && (
        <>
          <dt>Started by</dt>
          <dd>
            <Agent agent={task.started} onOpen={onOpenLead} />
          </dd>
        </>
      )}
      {task.filed && (
        <>
          <dt>Filed by</dt>
          <dd>
            <Agent agent={task.filed} onOpen={onOpenLead} />
          </dd>
        </>
      )}
      {lead && (
        <>
          <dt>Team lead</dt>
          <dd>
            <button type="button" className={styles.page} title={`Show ${lead.key}`} onClick={() => onOpenLead(lead)}>
              {withoutCodeMarks(lead.title)}
            </button>
          </dd>
        </>
      )}
      {page && (
        <>
          <dt>Page</dt>
          <dd>
            <button type="button" className={styles.page} title={`Show the page beside the task: ${page.line}`} onClick={page.onPress}>
              {page.line}
            </button>
          </dd>
        </>
      )}
      {/* The Agents app tells it of a terminal alone; a session of Crew's own has it in its view, under Inside. */}
      {!own && (
        <>
          <dt>Context</dt>
          <dd>
            {facts?.context && typeof used === "number" ? (
              <>
                <span className={styles.bar} data-level={levelOf(used)}>
                  <i style={{ width: `${used}%` }} />
                </span>
                {used}% · {tokenWords(facts.context.used)}
              </>
            ) : (
              <span className={styles.faint}>{none}</span>
            )}
          </dd>
        </>
      )}
      <dt>Cost</dt>
      <dd>{inCrew !== undefined ? inCrew : typeof facts?.costUsd === "number" ? `about $${facts.costUsd.toFixed(2)}` : <span className={styles.faint}>{none}</span>}</dd>
      <dt>Model</dt>
      <dd>{model === undefined ? "The agent’s own" : `${model}${effort === undefined ? "" : `, ${effortName(effort).toLowerCase()} effort`}`}</dd>
      <dt>Difficulty</dt>
      <dd>
        <Difficulty level={task.level} />
      </dd>
    </dl>
  );
}
