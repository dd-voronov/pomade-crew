// The icons of the projects as Pomade's Projects panel shows them. A picture is a data URL, so they are read here, straight
// from Pomade, and are in none of Crew's files, answers or events.

import type { ProjectIcon, ProjectInfo } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { createContext, useEffect, useState } from "react";

/** By the project's id; one with no icon chosen, or whose Pomade sends none, is not there. */
export type IconsById = ReadonlyMap<string, ProjectIcon>;

const NONE: IconsById = new Map();

export const iconsOf = (projects: readonly Pick<ProjectInfo, "id" | "icon">[]): IconsById => new Map(projects.flatMap(({ id, icon }) => (icon ? [[id, icon] as const] : [])));

export const ProjectIcons = createContext(NONE);

export function useProjectIcons(host: HostClient): IconsById {
  const [icons, setIcons] = useState(NONE);
  useEffect(() => {
    let asked = 0;
    let current = true;
    const read = async (): Promise<void> => {
      const mine = (asked += 1);
      try {
        const { projects } = await host.project.list();
        // One that was overtaken may hold the icon there was before.
        if (current && mine === asked) setIcons(iconsOf(projects));
      } catch (error) {
        console.error("Crew: the projects' icons could not be read", error);
      }
    };
    const heard = host.events.subscribe("project.updated", ({ changes }) => {
      if (current && changes.includes("icon")) void read();
    });
    void read();
    heard.catch((error: unknown) => console.error("Crew: changes of the projects' icons are not heard", error));
    return () => {
      current = false;
      heard.then((subscription) => subscription.close()).catch(() => undefined);
    };
  }, [host]);
  return icons;
}
