// The Owner's hand on what a group's agents read, while the crew works in its own sessions: the groups with their
// documents and accesses, the standing directions, and the card that changes a group's document. The files are the same
// as in terminals and so are the methods; an edit made in any editor is told to the screens too.

import { basename } from "node:path";

import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import { DIRECTIONS_CHANGED } from "../../directions/api.ts";
import type { EngineCardChoices } from "../../engine/contract.ts";
import { GROUP_METHODS, GROUPS_CHANGED, type GroupList } from "../../groups/api.ts";
import { GROUP_DOCUMENT_BUTTON } from "../../mates/groupChange.ts";
import { DIRECTIONS_FILE, directionLists } from "../directionLists.ts";
import { ownersDirections } from "../directionService.ts";
import type { Git } from "../git.ts";
import { groupDocumentCard } from "../groupDocumentCard.ts";
import { type GroupDocuments, groupsFolderOf } from "../groupDocuments.ts";
import { groupService } from "../groupService.ts";
import { accessFolderOf } from "../projectAccess.ts";
import { watchFolder } from "../watchFolder.ts";

export type OwnersFilesOptions = {
  workspace: string;
  git: Git;
  documents: GroupDocuments;
  /** The groups as Pomade has them now. */
  groups: () => Promise<GroupList>;
  /** The Owner kept, dismissed or deleted a direction: the engines read them again. */
  reread: () => void;
  /** The Owner chose what the crew may do in a project; the crew works by it when this ends. */
  accessChanged: () => Promise<void>;
  say: (words: string) => void;
};

export type OwnersFiles = {
  handlers: Record<string, ApiHandler>;
  cardsOf: (groupId: string) => EngineCardChoices;
  /** A list of directions may have changed, by whatever hand. */
  directionsChanged: () => void;
  connected: (host: Pick<HostClient, "events"> | undefined) => void;
  stop: () => void;
};

export function ownersFiles({ workspace, git, documents, groups, reread, accessChanged, say }: OwnersFilesOptions): OwnersFiles {
  let pomade: Pick<HostClient, "events"> | undefined;
  const tell = (event: string) => (): void => void pomade?.events.publish(event, {}).catch((error: unknown) => say(`${event} was not published: ${String(error)}`));
  const [groupsChanged, directionsChanged] = [tell(GROUPS_CHANGED), tell(DIRECTIONS_CHANGED)];
  const card = groupDocumentCard({ documents, changed: groupsChanged });
  const watching = [groupsFolderOf(workspace), accessFolderOf(workspace)].map((folder) => watchFolder(folder, { heard: (path) => path === null || basename(path) !== DIRECTIONS_FILE, read: groupsChanged }));
  const service = groupService({ workspace, git, groups: { list: groups }, documents, changed: groupsChanged });

  return {
    handlers: {
      ...service,
      // The Owner is answered once it holds.
      [GROUP_METHODS.setAccess]: async (params, context) => {
        const answer = await (service[GROUP_METHODS.setAccess] as ApiHandler)(params, context);
        await accessChanged();
        return answer;
      },
      ...ownersDirections({ lists: directionLists({ workspace }), group: async (groupId) => (await groups()).groups.find(({ id }) => id === groupId), changed: reread }),
    },
    cardsOf: (groupId) => ({
      refusal: (actionIds, body) => {
        try {
          return card.refusal(groupId, actionIds, body);
        } catch (error) {
          return `Card refused: the group's document cannot be read now: ${error instanceof Error ? error.message : String(error)}. Nothing was shown.`;
        }
      },
      chosen: (actionId, body) => {
        if (actionId !== GROUP_DOCUMENT_BUTTON) return undefined;
        try {
          return card.change(groupId, body);
        } catch (error) {
          return `Crew did not change the group's document: ${error instanceof Error ? error.message : String(error)}.`;
        }
      },
    }),
    directionsChanged,
    connected: (host) => void (pomade = host),
    stop: () => {
      for (const each of watching) each.stop();
    },
  };
}
