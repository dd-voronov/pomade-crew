import type {
  KnowledgeDirectionChange,
  KnowledgeDirectionChanged,
  KnowledgeDirectionRow,
} from "@shared/knowledge";
import type {
  DirectionMark,
  DirectionRevision,
  DirectionRow,
  KnowledgeStore,
} from "../storage/knowledgeStore";
import {
  clean,
  EVERYWHERE_SCOPE,
  type KnowledgeActor,
  MAX,
  PRIVATE_SCOPE,
  refuse,
} from "./access";
import { StandingDirections } from "./directions";
import type { HeldDirection } from "./endedDirections";
import type { HostDirection, HostDirections, HostReach } from "./hostDirections";
import type { KnowledgeHandle } from "./knowledgeService";

/** The scope every crewmate of this first mate reads. A project id is eight hex characters, so this word never names one. */
export const GROUP_SCOPE = "group";
// i18n-exempt: served to the first mate and crew, which stays English
const GROUP_SCOPE_NAME = "This group";
/** Stands before the name of a project this core does not have: only the first mate reads such a direction. */
const NO_PROJECT = "no-project:";

type Row = DirectionRow & { heard: DirectionMark };

/**
 * Standing directions over the host's (`HostDirections`): the readers of
 * `StandingDirections` as they are, handed the host's directions in place of
 * the database's rows. Directions that cannot be read hold up nobody: a
 * conversation keeps the copy it has, nothing is a yes, and only a merge's
 * reading fails.
 */
export class FileDirections extends StandingDirections {
  constructor(
    private readonly outer: KnowledgeHandle,
    private readonly host: HostDirections,
  ) {
    // All of the store the readers use; `fileDirections.test.ts` runs each of them.
    const store: Pick<KnowledgeStore, "directions" | "directionHistory"> = {
      directions: () => this.rows(),
      directionHistory: (id) => this.historyOf(id),
    };
    const lent = store as KnowledgeStore;
    super({
      ...outer,
      open: () => lent,
      browsing: (read) => {
        try {
          return read(lent);
        } catch (error) {
          return { state: "unavailable", reason: reasonOf(error) };
        }
      },
    });
  }

  override standing(actor: KnowledgeActor): KnowledgeDirectionRow[] {
    return this.orNone(() => super.standing(actor));
  }

  override every(): string[] {
    return this.orNone(() => super.every());
  }

  override applying(repoId: string): KnowledgeDirectionRow[] {
    return this.orNone(() => super.applying(repoId));
  }

  /** Throws when they cannot be read, since one of them may say to ask. */
  override forMerge(repoId: string): KnowledgeDirectionRow[] {
    return super.applying(repoId);
  }

  override held(actor: KnowledgeActor): HeldDirection[] | undefined {
    try {
      this.rows();
    } catch {
      return undefined;
    }
    return super.held(actor);
  }

  override block(actor: KnowledgeActor): string | undefined {
    try {
      this.rows();
    } catch (error) {
      // A crewmate gets them with a later turn. The first mate would take a missing part for directions taken back.
      return actor.kind === "firstmate"
        ? // i18n-exempt: served to the first mate, which stays English
          `Your standing directions cannot be read now (${reasonOf(error)}). Work on under those you read last. None is a yes until they can be read again; the captain can mend their file.`
        : undefined;
    }
    const block = super.block(actor);
    return block && actor.kind === "firstmate" ? `${block}\n${this.host.words}` : block;
  }

  override change(change: KnowledgeDirectionChange): KnowledgeDirectionChanged {
    const named = change.op === "add" ? undefined : this.resolveId(change.id);
    if (named && !named.ok) refuse(named.text);
    const previous = named && this.rows().find((row) => row.id === named.id);
    if (
      change.op !== "add" &&
      previous &&
      change.expectedRevision !== undefined &&
      change.expectedRevision !== previous.revision
    )
      refuse(
        `d:${previous.id} is at revision ${previous.revision} now; read it again before changing it.`,
      );
    if (change.op !== "retire" && change.until)
      // i18n-exempt: a refusal served to the first mate, which stays English
      refuse(
        "until cannot be kept here: retire the direction yourself when the task is done. Nothing was saved.",
      );
    const why = {
      reason: clean(change.reason, "reason", MAX.reason, true),
      ...(change.heard ? { heard: change.heard } : {}),
    };
    const id = previous?.id ?? "";
    const made = this.host.change(
      change.op === "retire"
        ? { op: "retire", id, ...why }
        : {
            ...(change.op === "add"
              ? {
                  op: "add",
                  ...(change.id ? { id: change.id.trim().replace(/^d:/, "") } : {}),
                  reach: this.reachOf(change.scope ?? PRIVATE_SCOPE),
                }
              : {
                  op: "revise",
                  id,
                  ...(change.scope !== undefined && change.scope !== previous?.scope
                    ? { reach: this.reachOf(change.scope) }
                    : {}),
                }),
            text: clean(change.text, "text", MAX.explanation, true),
            ...why,
          },
    );
    if ("refusal" in made) refuse(made.refusal);
    this.outer.changed();
    const saved =
      change.op === "retire"
        ? previous && {
            ...previous,
            revision: previous.revision + 1,
            retired: true,
            heard: change.heard ?? null,
          }
        : this.rows().find((row) => row.id === made.id);
    if (!saved) throw new Error(`The host saved d:${made.id} and does not list it.`);
    return {
      op: change.op,
      direction: this.row(saved),
      ...(previous ? { wasHeard: Boolean(previous.heard) } : {}),
    };
  }

  protected override visible(actor: KnowledgeActor, row: DirectionRow): boolean {
    return row.scope === GROUP_SCOPE || super.visible(actor, row);
  }

  protected override known(scope: string): boolean {
    return scope === GROUP_SCOPE || scope.startsWith(NO_PROJECT) || super.known(scope);
  }

  protected override row(row: Row): KnowledgeDirectionRow {
    const served = super.row(row);
    if (row.scope === GROUP_SCOPE) return { ...served, scopeName: GROUP_SCOPE_NAME };
    return row.scope.startsWith(NO_PROJECT)
      ? { ...served, scopeName: row.scope.slice(NO_PROJECT.length) }
      : served;
  }

  private rows(): Row[] {
    return this.host.read().map((direction) => ({
      id: direction.id,
      scope: this.scopeOf(direction.reach),
      text: direction.text,
      origin: originOf(direction),
      revision: direction.revision,
      retired: false,
      createdAt: direction.createdAt,
      updatedAt: direction.updatedAt,
      // Never `undefined`, which stands for a mark from before marks were kept.
      heard: (!direction.isNew && direction.heard) || null,
    }));
  }

  private historyOf(id: string): DirectionRevision[] {
    const direction = this.host.read().find((each) => each.id === id);
    if (!direction) return [];
    return direction.history.map(({ reason, heard, ...revision }) => ({
      ...revision,
      origin: heard ? "captain-turn" : "firstmate",
      scope: this.scopeOf(direction.reach),
      evidence: reason,
      heard: heard ?? null,
    }));
  }

  private scopeOf(reach: HostReach): string {
    switch (reach.to) {
      case "everywhere":
        return EVERYWHERE_SCOPE;
      case "group":
        return GROUP_SCOPE;
      case "first-mate":
        return PRIVATE_SCOPE;
      case "project": {
        const project = this.outer.deps.projects.list().find(({ path }) => path === reach.path);
        return project?.id ?? `${NO_PROJECT}${reach.name}`.slice(0, 64);
      }
    }
  }

  private reachOf(scope: string): HostReach {
    if (scope === EVERYWHERE_SCOPE) return { to: "everywhere" };
    if (scope === GROUP_SCOPE) return { to: "group" };
    if (scope === PRIVATE_SCOPE) return { to: "first-mate" };
    const project = this.outer.deps.projects.get(scope);
    return project
      ? { to: "project", path: project.path, name: project.name }
      : refuse("This project is not available.");
  }

  private orNone<T>(read: () => T[]): T[] {
    try {
      return read();
    } catch {
      return [];
    }
  }
}

const originOf = ({ isNew }: HostDirection): string => (isNew ? "firstmate" : "captain-turn");
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
