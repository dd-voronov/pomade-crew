
/**
 * A job's id as `run` makes it: eight lowercase hexadecimal characters,
 * never a heavy run's hold id, which is a whole UUID, so one cancel command
 * takes both (docs/axi-commands.md, "The load command").
 */
export const JOB_ID = /^[0-9a-f]{8}$/;

