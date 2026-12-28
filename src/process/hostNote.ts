// Crew's one sentence of its own in what every agent is told. It is served in the slot Infinitary
// keeps for host notes, beside the backend note of a crewmate's prompt (`crewmateBackendNote` in
// upstream `src/core/pi/piResources.ts`) and in the same place of the Group Leader's. A prompt that
// carries it differs from its upstream copy there, so each carrying file holds it through an entry
// of the exceptions list (`src/process/exceptions/`), whose Crew text holds this sentence verbatim.

export const CREW_HOST_NOTE = "The captain is the person this workspace's documents call the Owner.";
