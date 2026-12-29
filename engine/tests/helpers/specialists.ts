import {
  type HostSpecialist,
  type HostSpecialistPlace,
  type HostSpecialists,
  nameHostSpecialists,
} from "@core/orchestrator/specialists";
import type { GivenPiece } from "@core/session/given";

/** A specialist made up for a test, and the host that lists it. `kept` holds the notes it was given to keep, `places` those it was asked to lock, `folders` those it was asked to read in. */
export function hostWith(given: Partial<HostSpecialist> = {}, others: readonly HostSpecialist[] = []) {
  const one: HostSpecialist = {
    name: "tax-advisor",
    for: "questions about QuizLab's taxes",
    tools: ["web"],
    ...given,
  };
  const own: GivenPiece[] = [{ from: { kind: "file", path: "/w/CLAUDE.md" }, text: "Cite the law you rest on." }];
  const kept: { name: string; task: string; title: string; text: string }[] = [];
  const places: HostSpecialistPlace[] = [];
  const folders: (string | null)[] = [];
  const list: HostSpecialist[] = [one, ...others];
  const host: HostSpecialists = {
    list: () => list,
    fault: (name) => (name === "half" ? "CLAUDE.md is missing or empty" : undefined),
    brief: (_name, folder) => {
      folders.push(folder);
      return { instructions: own, skills: [{ name: "vat", files: { "SKILL.md": "# VAT" } }] };
    },
    closedTo: () => undefined,
    shellLock: (place) => {
      places.push(place);
      return "/w/lock.sb";
    },
    programLock: () => "/w/program.sb",
    writeRefusal: ({ cwd, own }, path) =>
      [cwd, ...own].some((folder) => path.startsWith(`${folder}/`)) ? undefined : "It lies outside.",
    saveNote: (name, note) => void kept.push({ name, ...note }),
  };
  nameHostSpecialists(host);
  return { list, own, kept, places, folders };
}
