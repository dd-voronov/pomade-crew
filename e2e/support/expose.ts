// A function of the test's that the page calls. A page loaded anew keeps its functions, and a new Pomade over it brings
// its own: the latest one answers.

import type { Page } from "@playwright/test";

const exposed = new WeakMap<Page, Map<string, (...args: never[]) => unknown>>();

export async function expose<Args extends unknown[]>(page: Page, name: string, answer: (...args: Args) => unknown): Promise<void> {
  const known = exposed.get(page) ?? new Map<string, (...args: never[]) => unknown>();
  exposed.set(page, known);
  const isNew = !known.has(name);
  known.set(name, answer as (...args: never[]) => unknown);
  if (isNew) await page.exposeFunction(name, (...args: never[]) => known.get(name)?.(...args));
}
