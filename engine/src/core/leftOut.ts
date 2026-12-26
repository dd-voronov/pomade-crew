import { OwnCoreValue } from "./ownCore";

/**
 * What the host doesn't offer its agents, by the app's own names. A tool left
 * out is served to nobody, a command to no crewmate's shell, an action or a
 * read of the app is neither listed nor run, a built-in runbook is as if it
 * weren't there, and a field of a tool that stays is not in its schema. A part
 * of the first mate's context is not sent, and a project's own files in a
 * folder of `.crew` are as if they weren't committed. A place the host has no
 * page for is opened by no card's button: a press of one is an answer.
 */
export type LeftOut = {
  readonly tools?: readonly string[];
  readonly commands?: readonly string[];
  readonly actions?: readonly string[];
  readonly reads?: readonly string[];
  readonly runbooks?: readonly string[];
  /** Parts of the first mate's context, and of the turn's own. */
  readonly context?: readonly string[];
  /** Folders and files right under a project's `.crew`. */
  readonly projectFiles?: readonly string[];
  /** Where a card's button leads, by its open effect's target. */
  readonly opens?: readonly string[];
  /** By tool. */
  readonly fields?: Readonly<Record<string, readonly string[]>>;
};

const given = new OwnCoreValue<LeftOut>();

/** Named once as the core starts (`HostCapabilities.leftOut`); absent, everything is offered. */
export function nameLeftOut(leftOut: LeftOut | undefined): void {
  given.set(leftOut);
}

/** `names` without those the host leaves out. */
export function offeredNames<N extends string>(
  part: Exclude<keyof LeftOut, "fields">,
  names: readonly N[],
): N[] {
  const out = given.get()?.[part] ?? [];
  return names.filter((name) => !out.includes(name));
}

/** Whether the host offers this one. */
export function isOffered(part: Exclude<keyof LeftOut, "fields">, name: string): boolean {
  return offeredNames(part, [name]).length > 0;
}

/** The parts of a context the host sends. */
export function offeredContext<P extends Record<string, unknown>>(parts: P): P {
  const names = new Set(offeredNames("context", Object.keys(parts)));
  return Object.fromEntries(Object.entries(parts).filter(([name]) => names.has(name))) as P;
}

/** What a task's command reaches, or nothing when the host leaves the command out. */
export function offeredCommand<T>(command: string, reached: T | undefined): T | undefined {
  return isOffered("commands", command) ? reached : undefined;
}

/** An agent's tools as the host offers them. */
export function offeredTools<
  T extends { readonly name: string; readonly parameters: { readonly properties: object } },
>(tools: readonly T[]): T[] {
  const names = new Set(
    offeredNames(
      "tools",
      tools.map(({ name }) => name),
    ),
  );
  return tools
    .filter(({ name }) => names.has(name))
    .map((tool) => {
      const fields = given.get()?.fields?.[tool.name];
      if (!fields) return tool;
      const properties = Object.fromEntries(
        Object.entries(tool.parameters.properties).filter(([field]) => !fields.includes(field)),
      );
      return { ...tool, parameters: { ...tool.parameters, properties } };
    });
}
