
/**
 * How a crewmate judges what a repair of its approved change did to that
 * work (FI3-304, guard = builder; INF-493): `none` leaves it as approved and
 * keeps the captain's merge approval, whatever the repair was; `changed-work`
 * ends it; `unknown` holds it until an independent assessment decides
 * (FI3-663). The impact is the crewmate's to declare and the host records
 * it; the host never sorts the repair into a kind.
 */
export const MERGE_REPAIR_IMPACTS = ["none", "changed-work", "unknown"] as const;

/**
 * How a crewmate judges the captain's newer words while his kept merge
 * approval stands (FI3-662): `none` leaves the approved work as it was, so
 * the merge goes on; `changed-work` ends the approval.
 */
export const MERGE_GUIDANCE_IMPACTS = ["none", "changed-work"] as const;

/**
 * Evidence-backed flake and repair settlement judgments remain crew-owned.
 * So does `answered`, the crewmate's answer to the host's own merge queue
 * removing this exact version: it judged that nothing is left to change
 * there, so the kept approval sends the version to that queue once more
 * (docs/forge.md, "The host's merge queue").
 */
export const CHECK_DECLARATION_VERDICTS = ["flake", "settled", "answered"] as const;

