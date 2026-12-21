// Crew's stand-in for upstream `src/shared/keyboardCommands.ts`, which the ported voice moves read
// only to check, at compile time, that each move names a command of the window. Crew's window has
// no command table yet, so any name passes.

export const KEYBOARD_COMMANDS: Readonly<Record<string, unknown>> = {};
