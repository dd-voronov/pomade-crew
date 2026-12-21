// Crew's stand-in for the `axi-sdk-js` package, which the ported command table reads for its error
// and the names it keeps for itself. The package's dispatcher is not used: the ported
// `answerTaskAxiLine` answers a command line without it.

/** The commands the package's dispatcher answers itself. */
export const RESERVED_COMMANDS: readonly string[] = ["update"];

/** A refused or failed command: the message, a code scripts branch on, and lines that help to retry. */
export class AxiError extends Error {
  readonly code: string;
  readonly suggestions: string[];

  constructor(message: string, code: string, suggestions: string[] = []) {
    super(message);
    this.name = "AxiError";
    this.code = code;
    this.suggestions = suggestions;
  }
}
