import { SESSIONS_APP_ID } from "pomade-kit/protocol";

/** The Agents app's event: it serves the reports' calls from now on, after each start of its own. */
export const AGENTS_READY = `${SESSIONS_APP_ID}:provider.ready`;
