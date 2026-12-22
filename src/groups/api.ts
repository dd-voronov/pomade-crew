// What Crew's backend answers about groups of projects (the manifest's `api`): the names and shapes its screen
// shares with it. Types and names only, so any side may read it.

export const GROUP_METHODS = {
  /** No parameters → `GroupList`: the top-level groups with their projects, and the projects in none. */
  list: "groups.list",
  /** `GroupAccessRequest` → `GroupAccessAnswer`: what the crew may do in each project of a group, or in the one named. */
  access: "groups.access",
  /** `SetAccessRequest` → `GroupAccessAnswer`: the Owner opens a project for the crew, or sets it to read-only. */
  setAccess: "groups.setAccess",
  /** `DocumentRequest` → `DocumentAnswer`: the group's `GROUP.md`, made with a first text when `make` asks for it. */
  document: "groups.document",
  /** `WriteDocumentRequest` → `DocumentAnswer`: writes the document over the version the writer has read. */
  writeDocument: "groups.writeDocument",
} as const;

/** Published when a group, a project in it, its access or its document may have changed; the payload is `{}`. */
export const GROUPS_CHANGED = "groups.changed";

export type GroupProject = { id: string; name: string; /** Relative to the workspace. */ root: string };
/** A top-level group with every project inside it, those of its sub-groups too, in Pomade's order. */
export type Group = { id: string; name: string; projects: GroupProject[] };
/** `ungrouped` has the Workspace first. */
export type GroupList = { groups: Group[]; ungrouped: GroupProject[] };

export type Access = "open" | "read-only";
/** What the crew may do in a project, and where a crewmate would work. */
export type ProjectAccess = {
  access: Access;
  /** `worktree`: a git worktree of its own. `folder`: the project's folder itself, one crewmate at a time. */
  worksIn: "worktree" | "folder";
  /** With `folder`: why there is no worktree, a sentence. */
  noGit?: string;
};

export type GroupAccessRequest = { groupId: string } | { projectId: string };
export type SetAccessRequest = { projectId: string; access: Access };
export type GroupAccessAnswer = { status: "ok"; projects: (GroupProject & ProjectAccess)[] } | { status: "missing" };

export type DocumentRequest = { groupId: string; make?: boolean };
/** `version` is that of the text the writer has read; null when there was no document. */
export type WriteDocumentRequest = { groupId: string; text: string; version: string | null };
export type DocumentAnswer =
  /** `path` is relative to the workspace. `text` and `version` are null while there is no document. */
  | { status: "ok"; path: string; text: string | null; version: string | null }
  /** Nothing was written: the document is not the one the writer has read. This is the one there is now. */
  | { status: "changed"; path: string; text: string | null; version: string | null }
  /** Pomade has no such top-level group. */
  | { status: "missing" };
