/** A call to Pomade nothing waits for: its failure goes to the console. */
export function inBackground(call: Promise<unknown>, what: string): void {
  call.catch((error: unknown) => {
    console.error(`Crew: ${what}`, error);
  });
}
