// A group's shared document, `<workspace>/Apps/pomade-crew/groups/<group's id>/GROUP.md`: what the group is for, how
// its projects depend on each other, what is agreed for all. It is a person's text: Crew makes the first one, hands
// it to every crewmate of the group, and checks nothing in it. The id outlives a rename of the group.

import { existsSync } from "node:fs";
import { join } from "node:path";

import { cardOwnerSchema } from "pomade-kit/cards";

import type { Group } from "../groups/api.ts";
import { type VersionedText, versionedFiles } from "./versionedFiles.ts";

const GROUPS_FOLDER = "Apps/pomade-crew/groups";
export const groupsFolderOf = (workspace: string): string => join(workspace, GROUPS_FOLDER);

export type GroupDocument = VersionedText;

/** Relative to the workspace. An id that is not one part of a path throws. */
export const documentPathOf = (groupId: string): string => `${GROUPS_FOLDER}/${cardOwnerSchema.parse({ kind: "group", id: groupId }).id}/GROUP.md`;

export function firstText({ name, projects }: Group): string {
  return [
    `# ${name}`,
    "What every crewmate of this group is given to read.",
    "## What this group is for",
    "## Its projects and how they depend on each other",
    ...(projects.length > 0 ? [projects.map((project) => `- ${project.name} (\`${project.root}\`)`).join("\n")] : []),
    "## Agreed for all of them",
  ].join("\n\n") + "\n";
}

export function groupDocuments(workspace: string) {
  const files = versionedFiles(workspace);
  const read = (groupId: string): GroupDocument => files.read(documentPathOf(groupId));
  return {
    read,
    /** The document, with a first text when there is none. */
    make(group: Group): GroupDocument {
      const there = read(group.id);
      return there.text === null ? files.put(there.path, firstText(group)) : there;
    },
    /** Writes over the version named; undefined when the document is at another one. */
    write: (groupId: string, text: string, version: string | null): GroupDocument | undefined => files.write(documentPathOf(groupId), text, version),
    /** The absolute path, when there is a document. */
    fileOf(groupId: string): string | undefined {
      const file = join(workspace, documentPathOf(groupId));
      return existsSync(file) ? file : undefined;
    },
  };
}

export type GroupDocuments = ReturnType<typeof groupDocuments>;
