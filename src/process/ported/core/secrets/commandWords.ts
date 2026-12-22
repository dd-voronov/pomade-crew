import type { UseFailure, UseReceipt } from "../../../local/core/secrets/requests.ts";

/** The one command name, shared by its launcher, help and a granted task's instructions. */
export const SECRETS_COMMAND = "pomade-crew-secrets";

const SECRETS_USE_START = `Your task can request protected secret access: run \`${SECRETS_COMMAND}\` to list the secrets the captain added, and its help for exact requests, status and cancellation. Before asking, \`check\` the exact run: it says which check fails, or whether asking raises the captain's card. Values and raw recipient output never return to you. Crew raises its own approval card; never ask for a value in a card or conversation. `;
/**
 * What a protected run leaves out (docs/secrets.md, "The recipient"), said
 * before the crew writes one: it is not the crewmate's shell, so a task
 * command inside it never reaches its task, and the load line cannot admit it.
 */
// i18n-exempt: served to the asking agent, which reads English
const SECRETS_USE_RUN = `A protected run starts outside your shell, from private copies with only a few variables, so never put \`pomade-crew-load\` or another Crew command inside it; run a heavy one without the load wrapper. `;
const SECRETS_USE_END = `A waiting request releases your shell: end the turn, and its result resumes this task through its inbox. After an app restart, read its status before continuing; never repeat an unknown outcome. Listing or naming a reference grants no access, and approval to use a secret authorizes no external action; only the captain's Allow on a use's card also covers the check its request's reason named.`;

/** Served only with the closed command facade, never because a task names a project or secret. */
export const CREWMATE_SECRETS_LINE = `${SECRETS_USE_START}${SECRETS_USE_RUN}When the work needs a secret the captain has not kept, or one that stopped working, run \`${SECRETS_COMMAND} ask --help\`. ${SECRETS_USE_END}`;

/**
 * Served instead to a task on a computer that runs work whose app takes uses
 * but not asks (docs/secrets.md, "On a computer that runs work"): the same
 * uses, and no ask to keep a secret, which that computer's command does not
 * offer. One whose app takes asks too reads `CREWMATE_SECRETS_LINE`.
 */
export const CREWMATE_SECRETS_THERE_LINE = `${SECRETS_USE_START}${SECRETS_USE_RUN}This task runs on another computer, where asking the captain to keep a new secret is not offered: when the work needs one the captain has not kept, name it and its place in your report so the first mate can ask for it. ${SECRETS_USE_END}`;

/**
 * Served instead to a task on another computer, whose command lists the
 * home's catalog and has no use (docs/secrets.md, "Current command seam").
 */
export const CREWMATE_SECRETS_CATALOG_LINE = `Your task can list the secrets the captain added: run \`${SECRETS_COMMAND}\` to list them, or its \`show <reference>\` for one, by name, environment, reference and version, never a value. This task runs on another computer, so it cannot request a use; when the work needs one, say so in your report. Never ask for a value in a card or conversation, and listing or naming a reference grants no access.`;


// i18n-exempt: served to the asking agent, which reads English
const KEEP_FILES =
  "name an absolute output folder as an argument and have the script write its files there.";

/**
 * Where a run's files go (docs/secrets.md, "Files a run saves"): said before
 * the run, while its asker can still name an output folder, and after it, by
 * number alone.
 */
export const SECRETS_FILES_WORDS = {
  // i18n-exempt: served to the asking agent, which reads English
  check: `The script and file arguments run from private copies, and their folder is removed when the run ends, with every file saved beside them. To keep files, ${KEEP_FILES}`,
  // i18n-exempt: served to the asking agent, which reads English
  waiting: `If this run saves files beside its script, cancel it and inject it again with that folder and a new --id.`,
  // i18n-exempt: served to the asking agent, which reads English
  removed: (files: number) =>
    `${files === 1 ? "1 file the run left in its private folder was" : `${files} files the run left in its private folder were`} removed when it ended. To keep files, ${KEEP_FILES}`,
} as const;


/**
 * Why a run failed, from its typed reason (docs/secrets.md, "Why a run
 * failed"): host words for each value of the closed list, never the run's
 * output. Exit codes 126 and 127 with no reason get words on what they
 * usually mean, which the crewmate judges.
 */
export const SECRETS_FAILURE_WORDS = {
  // i18n-exempt: served to the asking agent, which reads English
  notStarted: {
    lead: (code: string) =>
      `The system refused to start the program (${code}), so nothing ran and no secret reached it.`,
    ENOENT: "A file its start needs, such as the interpreter a #! line names, was not found.",
    EACCES: "It may not be run as a program.",
    ENOEXEC:
      "It is not a program this system can run: name its interpreter as the program and it as the first argument.",
    other: "",
    after: "Fix that, then inject it again with a new --id.",
  },
  // i18n-exempt: served to the asking agent, which reads English
  signal: (signal: string) =>
    `A signal, ${signal}, stopped the program, so it may have done part of its work.`,
  // i18n-exempt: served to the asking agent, which reads English
  "task-command":
    "Its error output holds the lines one of Crew's own task commands prints when it has no channel to its task: the run called one, and it never reaches its task from a protected run. Run that command from your own shell instead, before or after the protected run.",
  // i18n-exempt: served to the asking agent, which reads English
  "missing-beside":
    "Its error output names a file beside its private copy that is not there: the program or script needs files beside it, which its copy leaves out. If the captain presses Allow for this task on its card, the task's runs of it start where they are, beside their files.",
  // i18n-exempt: served to the asking agent, which reads English
  "read-only-copy":
    "It exited 126 and its error output names a file argument's read-only copy: the run tried to run that file as a program, which a read-only copy cannot do. Name that file as the program instead.",
  // i18n-exempt: served to the asking agent, which reads English
  "names-copy":
    "Its error output names its private copy, so it may need files beside it, which its copy leaves out. That alone does not prove it: a shell names its script's path in every error.",
  // i18n-exempt: served to the asking agent, which reads English
  exit126:
    "Exit 126 usually means a file the run started could not be run as a program; Crew found no reason of its own in the error output.",
  // i18n-exempt: served to the asking agent, which reads English
  exit127:
    "Exit 127 usually means a command the run started was not found, such as one only your own shell's search path holds; Crew found no reason of its own in the error output.",
} as const;

/** What a failed run's reason says, or what its exit code usually means; nothing otherwise. */
export function failureWords(
  receipt: Pick<UseReceipt, "exitCode" | "failure">,
): string | undefined {
  const failure: UseFailure | undefined = receipt.failure;
  if (!failure) {
    if (receipt.exitCode === 126) return SECRETS_FAILURE_WORDS.exit126;
    if (receipt.exitCode === 127) return SECRETS_FAILURE_WORDS.exit127;
    return undefined;
  }
  switch (failure.reason) {
    case "not-started": {
      const words = SECRETS_FAILURE_WORDS.notStarted;
      return [words.lead(failure.code), words[failure.code], words.after]
        .filter((part) => part.length > 0)
        .join(" ");
    }
    case "signal":
      return SECRETS_FAILURE_WORDS.signal(failure.signal);
    default:
      return SECRETS_FAILURE_WORDS[failure.reason];
  }
}

