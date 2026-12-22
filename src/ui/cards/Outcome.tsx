// The foot of a card that waits no more.

import type { SavedCard } from "pomade-kit/cards";
import type { ReactElement, ReactNode } from "react";

import type { CardDelivery, CardLanding } from "../../cards/api";
import { fullTime, shortTime } from "../core/time";
import styles from "./Outcome.module.css";

const RUNNING = { merge: "Merging into main", discard: "Discarding the branch and its worktree", close: "Closing the task" };
const RUNNING_PULL = { ...RUNNING, merge: "Merging the pull request", discard: "Closing the pull request and discarding the branch and its worktree" };
const WAITING = { merge: "Not merged yet.", discard: "Not discarded yet.", close: "The task is not closed yet." };

function landedWords(landing: Extract<CardLanding, { status: "done" }>): string {
  const { pullRequest } = landing;
  if (landing.kind === "discard") {
    if (pullRequest === undefined) return "Discarded the branch and its worktree";
    return landing.open ? `Discarded the branch and its worktree. Pull request #${pullRequest} is still open: close it on GitHub` : `Closed pull request #${pullRequest} and discarded the branch and its worktree`;
  }
  if (landing.kind === "close") {
    const left = pullRequest === undefined ? "" : `. Pull request #${pullRequest} stays open for its maintainer`;
    return landing.branch === undefined ? `Closed the task${left}` : `Closed the task${left}. The branch ${landing.branch} stays: it has work that is not on ${pullRequest === undefined ? "main" : "GitHub"}`;
  }
  if (pullRequest !== undefined) return `Merged on GitHub${landing.commit === null ? "" : ` as ${landing.commit.slice(0, 7)}`}`;
  return landing.commit === null ? "Nothing was left to merge into main" : `Merged into main as ${landing.commit.slice(0, 7)}`;
}

/** What became of a card that waits no more, and when; then what the press did, or whether its agent has the answer. */
export function Outcome({ saved, delivery, landing, now }: { landing: CardLanding | null; saved: Exclude<SavedCard, { state: "open" }>; delivery: CardDelivery | null; now: number }): ReactElement {
  return (
    <div className={styles.outcome}>
      {saved.state === "answered" ? (
        <OutcomeLine at={saved.answered.at} now={now}>
          You chose <strong>{saved.answered.button.label}</strong>
        </OutcomeLine>
      ) : (
        <OutcomeLine at={saved.withdrawn.at} now={now}>
          <strong>Withdrawn</strong>{saved.withdrawn.reason ? `: ${saved.withdrawn.reason}` : ""}
        </OutcomeLine>
      )}
      {saved.state === "answered" && delivery?.status === "delivered" && (
        <OutcomeLine at={delivery.at} now={now}>
          Delivered to the agent
        </OutcomeLine>
      )}
      {saved.state === "answered" && delivery?.status === "waiting" && <OutcomeLine now={now}>Not delivered yet. {delivery.reason}</OutcomeLine>}
      {landing?.status === "running" && <OutcomeLine now={now}>{(landing.pullRequest === undefined ? RUNNING : RUNNING_PULL)[landing.kind]}</OutcomeLine>}
      {landing?.status === "waiting" && (
        <OutcomeLine now={now}>
          {WAITING[landing.kind]} {landing.reason}
        </OutcomeLine>
      )}
      {landing?.status === "done" && (
        <OutcomeLine at={landing.at} now={now}>
          {landedWords(landing)}
        </OutcomeLine>
      )}
    </div>
  );
}

function OutcomeLine({ at, now, children }: { at?: number; now: number; children: ReactNode }): ReactElement {
  return (
    <p>
      <span>{children}</span>
      {at !== undefined && (
        <time className={styles.time} title={fullTime(at)}>
          {shortTime(at, now)}
        </time>
      )}
    </p>
  );
}
