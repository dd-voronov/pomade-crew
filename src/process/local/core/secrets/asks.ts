// Crew's stand-in for the ended-ask type the ported wakes read from upstream `src/core/secrets/asks.ts`.

export type KeptSecret = { ref: string; name: string; place: string; version: number };

export type SecretAskEnded =
  | { ask: string; state: "kept"; secrets: KeptSecret[] }
  | { ask: string; state: "not-kept" }
  | { ask: string; state: "withdrawn"; why: string };
