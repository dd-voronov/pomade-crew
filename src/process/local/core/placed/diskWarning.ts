// Crew's stand-in for the volume type the ported notice wakes read from upstream
// `src/core/placed/diskWarning.ts`; a notice serves it as data.

export type DiskWarningVolume = { readonly diagnosing?: unknown; readonly [field: string]: unknown };
