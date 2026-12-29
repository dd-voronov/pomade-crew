// The Owner has come from the First Mate's screen, whose flag flew to where the Group Leader stands here: the rest of this
// screen comes up around it, and a line at the top says who one is with now.

import type { HostClient } from "pomade-kit/sdk";
import { type ReactElement, useEffect, useState } from "react";

import { FlagIcon, WheelIcon } from "../core/icons";
import { type Arrival, arrivalOf } from "./arrival";
import styles from "./Arrived.module.css";

const SAYS_MS = 2400;

/** The arrival that is under way, for as long as the line about it stands. Pomade keeps the frame, so there may be many. */
export function useArrival(host: HostClient): Arrival | undefined {
  const [arrival, setArrival] = useState(() => arrivalOf(host.welcome.route));
  useEffect(() => host.onRouteChange((route) => setArrival(arrivalOf(route))), [host]);
  useEffect(() => {
    if (!arrival) return;
    const timer = setTimeout(() => setArrival(undefined), SAYS_MS);
    return () => clearTimeout(timer);
  }, [arrival]);
  return arrival;
}

export function Arrived({ group }: { group: string }): ReactElement {
  return (
    <div className={styles.words} role="status">
      <WheelIcon size={14} />
      <span>First Mate</span>
      <i aria-hidden="true">→</i>
      <FlagIcon size={14} />
      <b>{group}, Group Leader</b>
    </div>
  );
}
