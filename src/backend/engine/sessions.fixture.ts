// The sessions of a stand-in engine that has none.

import type { EngineSessions } from "../../engine/contract.ts";

export const NO_SESSIONS: EngineSessions = {
  all: () => [],
  ownerOf: () => undefined,
  inside: () => Promise.resolve(undefined),
  count: () => Promise.resolve(null),
  mate: { present: () => undefined, past: () => [], read: () => ({ earlier: 0, lines: [], revision: "none" }), waiting: () => [], answered: () => undefined, cancel: () => Promise.resolve("read"), live: () => ({ busy: false, text: "", since: null }), result: () => null, picture: () => null, fresh: () => Promise.resolve(true), take: () => Promise.reject(new Error("no first mate here")), request: () => undefined, callBack: () => Promise.resolve("cancelled"), calledBack: () => [], stopWork: () => Promise.resolve() },
};
