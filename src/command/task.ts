// The entry of `pomade-crew-task`.

import { runCommand } from "./run.ts";
import { answerTaskCommand } from "./taskCli.ts";

await runCommand(answerTaskCommand);
