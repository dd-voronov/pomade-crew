// Crew's stand-in for the panel read types the ported notice wakes read from upstream
// `src/shared/personal/manifest.ts`, which upstream derives from zod schemas.

export type PanelRead =
  | { kind: "background"; task: string }
  | { kind: "call"; place: string; action: string }
  | { kind: "event"; place: string; event: string };

export type PanelFailingRead = {
  read: PanelRead;
  since: string;
  tries: number;
  answer: string;
  asked: boolean;
};
