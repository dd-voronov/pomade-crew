// Crew's stand-in for the place type the ported wakes read from upstream
// `src/core/devices/captainPlaces.ts`: where the captain wrote from.

export type LastComputerPlace =
  | { kind: "home"; name?: string; at: number }
  | { kind: "computer"; id: string; name: string; at: number };

export type CaptainInputPlace =
  | { kind: "home"; name?: string }
  | { kind: "computer"; id: string; name: string }
  | { kind: "phone"; name: string; lastComputer?: LastComputerPlace };
