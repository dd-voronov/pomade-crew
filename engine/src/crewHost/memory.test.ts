/** Crew's reading of this Mac's memory, which the line for heavy runs starts nothing without. */

import { expect, it } from "vitest";
import { macMemory } from "./memory";

/** As a Mac of 18 GB printed it, with pages of 16 KB. */
const VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                   183350.
Pages active:                                 178490.
Pages inactive:                               180077.
Pages speculative:                             13249.
Pages throttled:                                   0.
Pages wired down:                             252704.
Pages purgeable:                                5760.
"Translation faults":                    31711644448.
Pages copy-on-write:                      1697535143.
Pages zero filled:                       14945561116.
Pages reactivated:                        3446877869.
Pages purged:                              462764026.
File-backed pages:                            108008.
Anonymous pages:                              263808.
Pages stored in compressor:                  1421454.
Pages occupied by compressor:                 330780.
`;

it.each([
  ["1\n", "normal"],
  ["2\n", "warning"],
  ["4\n", "critical"],
])("reads the pages in bytes, and a pressure level of %j as %s", async (level, memoryPressure) => {
  const read = async (file: string) => (file.endsWith("vm_stat") ? VM_STAT : level);
  expect(await macMemory(read, 19_327_352_832)).toEqual({
    totalBytes: 19_327_352_832,
    freeBytes: 3_004_006_400,
    purgeableBytes: 94_371_840,
    fileBackedBytes: 1_769_603_072,
    inactiveBytes: 2_950_381_568,
    speculativeBytes: 217_071_616,
    memoryPressure,
  });
});
