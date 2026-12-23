// Stands in the place of the engine's entry in the copy that `engine:holds` and `engine:pages` run: the same engine, and a door by which
// the script that started the backend asks it what the Owner would.

import { startEngine as start } from "./builtEntry.mjs";

// The engine's other files take what they share from the entry.
export * from "./builtEntry.mjs";

export const startEngine = async (given) => {
  const engine = await start(given);
  process.on("message", ({ id, request, args }) => {
    engine.ask(request, args).then(
      (answer) => process.send?.({ id, answer: answer ?? null }),
      (error) => process.send?.({ id, error: String(error) }),
    );
  });
  return engine;
};
