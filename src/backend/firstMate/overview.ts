// How all groups stand, for the First Mate's screen: which need the Owner, what goes on, what finished since they last
// looked. It is read from what the engines have in memory and from each engine's board once, however many tasks it has.

import type { ProjectListResult } from "pomade-kit/protocol";

import { isOfCrew, isWaiting } from "../../cards/ofCrew.ts";
import type { EngineState } from "../../engine/api.ts";
import type { CrewUpdate, FirstMateAnswer, GroupLine } from "../../firstMate/api.ts";
import { groupList } from "../../groups/tree.ts";
import type { OwnShown } from "../engine/cardShapes.ts";
import type { RunningGroup } from "../engine/engines.ts";
import { goingOn } from "../engine/leadShapes.ts";
import type { EngineTask } from "../engine/taskShapes.ts";
import type { Abouts } from "./knows.ts";
import { type Lists, onRow } from "./lines.ts";
import type { Looked } from "./looked.ts";

export type OverviewOptions = {
  /** Pomade's groups and projects as they are now. */
  list: () => Promise<ProjectListResult>;
  states: () => readonly EngineState[];
  running: () => readonly RunningGroup[];
  /** The groups' cards as they were read last, without those about the account, which every group's list has. */
  cards: () => readonly OwnShown[];
  /** What keeps every session from its work, in a few words. */
  hindrance: () => string | undefined;
  abouts: Pick<Abouts, "group" | "project">;
  looked: Looked;
  /** Whether the First Mate takes messages. */
  isOn: () => boolean;
  /** The card about an update of Crew. */
  update: () => CrewUpdate | undefined;
  /** Requests and conversations. */
  kept: { lists: () => Lists; problem: () => string | undefined };
  say: (words: string) => void;
  now?: () => number;
};

type Work = Pick<GroupLine, "working" | "finished" | "leader">;

export function overviewOf({ list, states, running, cards, hindrance, abouts, looked, isOn, update, kept, say, now = Date.now }: OverviewOptions): () => Promise<FirstMateAnswer> {
  const workOf = async ({ group, engine, projectOf, waiting }: RunningGroup): Promise<Work> => {
    const { tasks: board } = (await engine.ask("inf:tasks:board", [])) as { tasks: EngineTask[] };
    const facts = engine.crew();
    const projectIdOf = (task: string): string => {
      const project = engine.cards.taskOf(task)?.project;
      return project === undefined ? "" : (projectOf(project) ?? project);
    };
    const since = looked.at(group.id);
    return {
      leader: engine.sessions.mate.present() !== undefined,
      working: goingOn({ facts, board, waiting: waiting(), now: now() }).map(({ id, ...task }) => ({ task: id, projectId: projectIdOf(id), ...task })),
      finished: board
        .flatMap(({ id, key, title, kind, status, closedAt }) => (kind === "work" && status === "done" && closedAt !== null && closedAt > since && facts.get(id)?.lead === undefined && facts.get(id)?.helps === undefined ? [{ task: id, key, title, at: closedAt }] : []))
        .sort((a, b) => b.at - a.at),
    };
  };

  return async () => {
    const tree = await list();
    const engines = new Map(states().map((state) => [state.groupId, state]));
    const works = new Map(
      await Promise.all(
        running().map(async (each): Promise<[string, Work]> => [
          each.group.id,
          await workOf(each).catch((error: unknown): Work => {
            say(`${each.group.name}: its work was not read for the First Mate: ${String(error)}`);
            return { leader: false, working: [], finished: [] };
          }),
        ]),
      ),
    );
    const icons = new Map([...tree.groups, ...tree.projects].map(({ id, icon }) => [id, icon ?? null]));
    const groups = groupList(tree).groups.map(({ id, name, projects }): GroupLine => {
      const state = engines.get(id);
      return {
        id,
        name,
        icon: icons.get(id) ?? null,
        about: abouts.group(id),
        projects: projects.map((project) => ({ id: project.id, name: project.name, icon: icons.get(project.id) ?? null, about: abouts.project(project.id)?.text ?? null })),
        engine: state?.status ?? "starting",
        ...(state?.status === "failed" ? { reason: state.reason } : {}),
        leader: false,
        cards: cards()
          .flatMap(({ groupId, row }) => (groupId === id && isOfCrew(row) && isWaiting(row) ? [{ id: row.cardId, kind: row.kind, title: row.title, projectId: row.owner.kind === "project" ? row.owner.id : null, when: row.createdAt }] : []))
          .sort((a, b) => a.when - b.when),
        working: [],
        finished: [],
        ...works.get(id),
      };
    });
    const lists = kept.lists();
    const [hinders, problem] = [hindrance(), kept.problem()];
    const [on, updated] = [isOn(), update()];
    return {
      on,
      ...(hinders === undefined ? {} : { hindrance: hinders }),
      ...(problem === undefined ? {} : { problem }),
      number: onRow(on, cards(), lists, updated).number,
      ...(updated ? { update: updated } : {}),
      groups,
      ...lists,
      lookedAt: looked.own(),
    };
  };
}
