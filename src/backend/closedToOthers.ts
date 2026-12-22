// Who may call an API this app serves. Pomade lets any app whose manifest lists this one in `calls` call it,
// and names the caller to the handler. Only this app's own command and frames call under its id, so a method
// that is not named as a read answers them alone, and a method added later is closed until it is named.

import { type ApiHandler, HostError } from "pomade-kit/sdk";

import { APP_ID, APP_NAME } from "../app.ts";

/** `handlers` with every method not in `reads` refusing every caller but this app, before the handler runs. */
export function closedToOthers(handlers: Record<string, ApiHandler>, reads: readonly string[]): Record<string, ApiHandler> {
  return Object.fromEntries(
    Object.entries(handlers).map(([method, handler]): [string, ApiHandler] => [
      method,
      reads.includes(method)
        ? handler
        : async (params, context) => {
            if (context.from !== APP_ID) throw new HostError("capability-denied", `${APP_NAME} alone may call ${method}.`);
            return handler(params, context);
          },
    ]),
  );
}
