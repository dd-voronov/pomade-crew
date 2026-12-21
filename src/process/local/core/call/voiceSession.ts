// Crew's stand-in for upstream `src/core/call/voiceSession.ts`, which the ported live voice prompt
// reads only for types. Upstream's module is the socket session itself: mechanism, which is not
// Crew's to port.

/** One turn said on a call. */
export type Said = { role: "USER" | "ASSISTANT"; text: string };

/** A tool the voice calls: its name, what it does and the arguments it takes. */
export type VoiceTool = {
  kind: "work" | "press";
  name: string;
  description: string;
  parameters: Readonly<
    Record<
      string,
      {
        description: string;
        options?: readonly string[];
        optional?: true;
        flag?: true;
      }
    >
  >;
};

/** What a voice session opens with: the instructions and tools, or `marking` alone. */
export type VoiceSetup = {
  instructions: string;
  tools: readonly VoiceTool[];
  marking: string;
  typed?: string;
};
