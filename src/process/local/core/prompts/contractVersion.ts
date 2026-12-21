// Crew's stand-in for upstream `src/core/prompts/contractVersion.ts`, which counts the orchestrator
// contract's version at run time from the revision files in a folder beside it: 4.72, the last
// version written by hand, plus one per revision file. This holds the version that count gives at
// the pinned commit, which has 723 revision files.

export const FIRSTMATE_CONTRACT_VERSION = "4.795";
