import type { HostClient, ProjectRef } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

/** The project in front in Pomade, for the panel, which belongs to none. */
export function useActiveProject(host: HostClient): ProjectRef {
  const [project, setProject] = useState(host.welcome.project);
  useEffect(() => host.project.onChange(setProject), [host]);
  return project;
}
