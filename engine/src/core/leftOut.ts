import { OwnCoreValue } from "./ownCore";

/**
 * What the host doesn't offer its agents, by the app's own names. A tool left
 * out is served to nobody, a command to no crewmate's shell, an action or a
 * read of the app is neither listed nor run, a built-in runbook is as if it
 * weren't there, and a field of a tool that stays is not in its schema.
 */
export type LeftOut = {
  readonly tools?: readonly string[];
  readonly commands?: readonly string[];
  readonly actions?: readonly string[];
  readonly reads?: readonly string[];
  readonly runbooks?: readonly string[];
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
