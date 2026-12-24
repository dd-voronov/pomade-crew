import type { ReactElement } from "react";

import { FileSwitchRow, type FileSwitchRowProps } from "./FileSwitchRow";

/** Whether the Mac may fall asleep under the crew. */
export const KeepAwake = ({ kept }: Pick<FileSwitchRowProps, "kept">): ReactElement => (
  <FileSwitchRow heading="Your Mac" name="Keep the Mac awake while the crew works" kept={kept}>
    {(about) => <p className={about}>Off, the Mac may fall asleep in the middle of a task. The work goes on when it wakes.</p>}
  </FileSwitchRow>
);
