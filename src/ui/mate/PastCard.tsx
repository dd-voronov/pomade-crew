// The past conversations with a group's first mate in the main popup, the last one first. A press opens one beside, as
// the document Crew keeps of it.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useCallback } from "react";

import { MATES_CHANGED, type PastConversation } from "../../mates/api";
import { useLoaded } from "../core/backend";
import { fullTime, shortTime } from "../core/time";
import { listPast } from "./crewCalls";
import styles from "./PastCard.module.css";
import { PopupFrame } from "./PopupFrame";

const never = () => false;
const EVENTS = [MATES_CHANGED] as const;

export type PastCardProps = {
  host: HostClient;
  groupId: string;
  group: string;
  now: number;
  tools: ReactNode;
  width: number | undefined;
  onOpen: (path: string) => void;
};

export function PastCard({ host, groupId, group, now, tools, width, onOpen }: PastCardProps): ReactElement {
  const load = useCallback(() => listPast(host, groupId), [host, groupId]);
  const { loaded } = useLoaded(host, load, never, undefined, EVENTS);
  const list = loaded.status === "ready" ? loaded.value.conversations : undefined;
  return (
    <PopupFrame tag="Past conversations" name={group} tools={tools} width={width}>
      <div className={styles.body}>
        {loaded.status === "silent" && <p>Crew’s background part does not answer. Asking again…</p>}
        {list?.length === 0 && <p>No past conversations yet.</p>}
        <ul>
          {list?.map((each) => (
            <li key={each.path}>
              <button type="button" className={styles.line} title={`${fullTime(each.startedAt)} – ${fullTime(each.endedAt)}`} onClick={() => onOpen(each.path)}>
                <span className={styles.about}>{each.about === "" ? "No message of yours" : each.about}</span>
                <span className={styles.time}>{spanOf(each, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </PopupFrame>
  );
}

const spanOf = ({ startedAt, endedAt }: PastConversation, now: number): string => {
  const [from, to] = [shortTime(startedAt, now), shortTime(endedAt, now)];
  return from === to ? to : `${from} – ${to}`;
};
