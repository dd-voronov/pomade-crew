// The project "Bakery", which has no git: its folder, and starts from a plain terminal in it.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CrewWorld, Finished } from "./crew";

/** A plain terminal in it. */
export const BAKERY = { POMADE_TAB_ID: "tab-9", POMADE_PROJECT_ID: "bakery" };

/** Its folder with a file, on disk and for Pomade. Called before the backend starts. */
export async function openBakery({ workspace, fake }: CrewWorld): Promise<void> {
  await mkdir(join(workspace, "Projects/bakery"), { recursive: true });
  await writeFile(join(workspace, "Projects/bakery/menu.md"), "Bread\n");
  fake.writeFile("Projects/bakery/menu.md", "Bread\n");
}

export const startInBakery = (crew: Pick<CrewWorld, "crew">, title: string): Promise<Finished> => crew.crew(["start", "--title", title, "--goal", "The menu is ready to print.", "--user-words", "Make it look good!"], BAKERY);
