import type { HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

/** The frame's route: the one it was opened at, then each Pomade navigates it to. */
export function useRoute(host: HostClient): string {
  const [route, setRoute] = useState(host.welcome.route);
  useEffect(() => host.onRouteChange(setRoute), [host]);
  return route;
}
