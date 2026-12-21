// Crew's stand-in for the types of upstream `src/shared/through.ts`, which upstream derives from zod
// schemas over its constants `THROUGH_THE_COMMAND` ("command") and `THROUGH_THE_VOICE` ("voice").

export type Through = "command";
export type MarkedThrough = "command" | "voice";
