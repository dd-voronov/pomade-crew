import { AsyncLocalStorage } from "node:async_hooks";

/**
 * A process that runs several cores beside each other gives each one its own
 * value of what would otherwise be a variable of the whole module. The host
 * runs every entry into a core (its start, each command, its end) inside
 * `run`; Node carries that core through every promise, timer and child
 * process started there.
 */
const current = new AsyncLocalStorage<OwnCore>();

export class OwnCore {
  /** @internal The values this core set, by slot. */
  readonly values = new Map<OwnCoreValue<unknown>, unknown>();

  run<T>(work: () => T): T {
    return current.run(this, work);
  }

  /** Whether this runs inside a core of its own. */
  static isRunning(): boolean {
    return current.getStore() !== undefined;
  }
}

/** One such variable. With no core of its own running, as in a test, it is one value for the process. */
export class OwnCoreValue<T> {
  private shared: T | undefined;

  get(): T | undefined {
    const core = current.getStore();
    return core ? (core.values.get(this) as T | undefined) : this.shared;
  }

  set(value: T | undefined): void {
    const core = current.getStore();
    if (core) core.values.set(this, value);
    else this.shared = value;
  }
}
