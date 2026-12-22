// The entry of `pomade-crew-fold`.

import { text } from "node:stream/consumers";

import { answerFold } from "./foldCli.ts";
import { runCommand } from "./run.ts";

await runCommand((argv, deps) => answerFold(argv, deps, () => text(process.stdin)));
