// Where the crew that works in its own sessions has its files: beside those of the crew in Pomade's terminals, which are in
// `cards/` and `tasks/`, and with the same two folders below. So a file's place says whose it is, a key such as SHOP-12
// may be on both sides, and neither way comes near the other's.

/** In `Apps/pomade-crew/`. */
export const OWN_SESSIONS = "own-sessions";
const FOLDER = `Apps/pomade-crew/${OWN_SESSIONS}`;
export const OWN_CARDS_FOLDER = `${FOLDER}/cards`;
export const OWN_TASKS_FOLDER = `${FOLDER}/tasks`;
