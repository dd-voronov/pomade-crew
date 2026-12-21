// Crew's stand-in for the memory notice facts the ported job wakes read from upstream
// `src/core/placed/crewMemoryNotices.ts`.

export type CrewMemoryFacts = {
  kind: "crew-memory";
  label: string;
  event: "held" | "stopped";
  refused?: true;
  program?: string;
  memoryBytes: number;
  ceilingBytes: number;
};
