import type { HostClient } from "pomade-kit/sdk";
import type { ReactElement } from "react";

import { continueCrewmate, continueEach } from "../mate/crewCalls";
import { CutOff, waitingWords } from "../mate/CutOff";
import { ProjectIcons, useProjectIcons } from "../mate/projectIcons";
import { useCrewmatesOf } from "../mate/useCrew";

/** The bar after a restart, for the crewmates of one project. */
export function ProjectCutOff({ host, projectId }: { host: HostClient; projectId: string }): ReactElement | null {
  const { loaded, reload } = useCrewmatesOf(host, projectId);
  const icons = useProjectIcons(host);
  const crewmates = loaded.status === "ready" ? loaded.value : [];
  const waiting = crewmates.filter(({ state }) => state === "cut-off");
  const words = waitingWords(waiting.length, false);
  if (!words) return null;
  const then = async (work: Promise<string | undefined>): Promise<string | undefined> => {
    const said = await work;
    reload();
    return said;
  };
  return (
    <ProjectIcons value={icons}>
      <CutOff tight words={words} crewmates={crewmates} onContinue={() => then(continueEach(host, waiting))} onContinueOne={(crewmate) => then(continueCrewmate(host, crewmate))} />
    </ProjectIcons>
  );
}
