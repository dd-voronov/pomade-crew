// Crew's stand-in for the crew stop type the ported idle words read from upstream `src/shared/tasks.ts`,
// which upstream derives from a zod schema.

export type CrewStop = {
  by: "crewmate" | "review";
  review?: string;
  why: string;
  until: string;
  owner?: "task" | "firstmate" | "outside" | "captain";
};
