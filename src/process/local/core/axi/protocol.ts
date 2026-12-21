// Crew's stand-in for the one type the ported command table reads from upstream
// `src/core/axi/protocol.ts`: how the app answers a command.

export type ChannelReply<Answer> =
  | { kind: "answer"; answer: Answer }
  | { kind: "running"; command: string }
  | { kind: "earlier"; command: string; answer: Answer }
  | { kind: "busy"; command: string };
