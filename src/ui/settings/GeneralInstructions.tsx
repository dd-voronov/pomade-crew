import type { ReactElement } from "react";

import { FileSwitchRow, type FileSwitchRowProps } from "./FileSwitchRow";

/** Whether the crew reads the workspace's instructions; one switch for Group Leaders and crewmates. */
export const GeneralInstructions = ({ kept }: Pick<FileSwitchRowProps, "kept">): ReactElement => (
  <FileSwitchRow heading="What the crew reads" hint="For the Group Leaders and crewmates of all groups." name="Your general instructions" kept={kept}>
    {(about) => (
      <>
        <p className={about}>The workspace’s CLAUDE.md with all it imports, and any CLAUDE.md in a folder above the project.</p>
        <p className={about}>Off leaves them out. What stays: Agents/Crew-agent/CLAUDE.md with its imports, GROUP.md, your directions, runbooks, and for a crewmate its project’s CLAUDE.md.</p>
        <p className={about}>Crewmates that start after a change follow it. A Group Leader is told at its next turn, but the old text leaves its conversation only when that is summed up, or with Start fresh.</p>
      </>
    )}
  </FileSwitchRow>
);
