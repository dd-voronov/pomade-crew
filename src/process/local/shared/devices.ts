// Crew's stand-in for the device types the ported messages read from upstream `src/shared/devices.ts`,
// which upstream derives from zod schemas.

export type DeviceSystem = "macos" | "linux" | "windows" | "ios" | "android";
export type DeviceChip = "arm64" | "x64";
