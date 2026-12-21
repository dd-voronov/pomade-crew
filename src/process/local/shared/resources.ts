// Crew's stand-in for the reading type the ported notice wakes read from upstream
// `src/shared/resources.ts`, which upstream derives from a zod schema; a notice serves it as data.

export type FseventsdReading = {
  pid: number;
  started: number;
  footprintBytes: number;
  compressedBytes: number;
  cpuPercent: number;
  automatic?: unknown;
};
