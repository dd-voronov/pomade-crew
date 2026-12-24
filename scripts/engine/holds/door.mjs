// Stands in the place of the engine's entry in the copy that `engine:holds`, `engine:pages` and `engine:day` run: the same
// engine, and a door by which the script that started the backend asks it what the Owner would. A message for one of
// several engines names its `group`. `pass` puts the clocks of the process forward, where jumpClock.cjs is preloaded.

import { startEngine as start } from "./builtEntry.mjs";

// The engine's other files take what they share from the entry.
export * from "./builtEntry.mjs";

const answer = (id, asked) =>
  asked.then(
    (given) => process.send?.({ id, answer: given ?? null }),
    (error) => process.send?.({ id, error: String(error) }),
  );

process.on("message", ({ id, pass }) => {
  if (pass !== undefined) answer(id, globalThis.jumpClock(pass, 60_000));
});

export const startEngine = async (given) => {
  const engine = await start(given);
  process.on("message", ({ id, group, request, args }) => {
    if (request !== undefined && (group === undefined || given.dataDir.includes(`/${group}/`))) answer(id, engine.ask(request, args));
  });
  return engine;
};
