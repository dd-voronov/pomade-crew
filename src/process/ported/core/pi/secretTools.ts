import { Type } from "../../../local/typebox.ts";

/**
 * The first mate's ask to keep a secret (docs/secrets.md, "Asking to keep a
 * secret"): the same ask a crewmate makes with `pomade-crew-secrets ask`.
 * The first mate names each secret and why, never a value; Crew raises
 * its own card with a masked field per secret, and the first mate hears
 * once, as a wake, the references kept or that the captain did not keep them.
 */

export const ASK_SECRET_TOOL_NAME = "ask_secret";

export const ASK_SECRET_TOOL_DESCRIPTION =
  "Ask the captain to keep a key, token or password in Secrets: name each short (place only tells two of one name apart) or a reference to replace, and why; never a value. Give how when the captain must make or find it. The app raises its masked card; emit none. You hear once what was kept; cancel withdraws. Never ask for one in another tool: a crewmate moves it (bring-secrets skill).";


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 27
  {
      name: ASK_SECRET_TOOL_NAME,
      label: "Ask to keep a secret",
      description: ASK_SECRET_TOOL_DESCRIPTION,
      parameters: Type.Object({
        id: Type.String({ minLength: 1, maxLength: 64 }),
        reason: Type.Optional(Type.String()),
        secrets: Type.Optional(
          Type.Array(
            Type.Object({
              name: Type.Optional(Type.String()),
              place: Type.Optional(Type.String()),
              replace: Type.Optional(Type.String()),
            }),
          ),
        ),
        how: Type.Optional(
          Type.String({
            description:
              "How to get it, an HTML fragment: <ol> steps, <code> names, <table>, <details>. No script, style or field; each link a full https:// address shown as its text.",
          }),
        ),
        cancel: Type.Optional(Type.Boolean()),
      }),
  },
];
