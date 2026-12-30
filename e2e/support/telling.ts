import type { HostClient, JsonValue } from "pomade-kit/sdk";

/** Tells the screens of a change and waits for nothing, as Crew's backend does. An event still on its way as the test ends goes with the connection, and is no fault of the test. */
export function telling(host: Pick<HostClient, "events">): { tell: (event: string, change?: JsonValue) => void; over: () => void } {
  let isOver = false;
  return {
    tell: (event, change = {}) =>
      void host.events.publish(event, change).catch((error: unknown) => {
        if (!isOver) throw error;
      }),
    over: () => void (isOver = true),
  };
}
