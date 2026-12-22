// Why a crewmate is still in its tab: names and types only, so any side may read it. The words for an agent are in
// `deliveryWords.ts`, those for the Owner with whoever shows them.

/** After Crew asked Pomade to end its session. */
export type StaysWhy = "working" | "needs-you" | "draft" | "not-yours" | "no-pomade" | "not-ready" | "failed";

/** After a Stop. `background`: its turn is over, and something it started still runs. */
export type StopStaysWhy = StaysWhy | "background";
