// Preloaded into the engine's process beside watchNetwork.cjs: `globalThis.jumpClock(ms, stepMs)` puts its clocks
// forward and runs every timer that comes due on the way, a step at a time, each once in a step as after a sleep of the
// Mac. Timers shorter than HELD run by the Mac's own clock, so files, programs and answers take the time they take.

const { AsyncResource } = require("node:async_hooks");
const { syncBuiltinESMExports } = require("node:module");
const { performance } = require("node:perf_hooks");
const timers = require("node:timers");

const HELD = 20_000;
const { setTimeout: startTimeout, setInterval: startInterval, clearTimeout: endTimeout, clearInterval: endInterval } = timers;
const RealDate = Date;
const realNow = Date.now;
const realPerformance = performance.now.bind(performance);
const realHr = process.hrtime;
/** A process started again goes on at the time the one before it had reached. */
let ahead = Number(process.env.CREW_CLOCK_AHEAD ?? 0);
const now = () => realNow() + ahead;

globalThis.Date = class Date extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(now());
    else super(...args);
  }
  static now() {
    return now();
  }
};
Object.defineProperty(performance, "now", { value: () => realPerformance() + ahead, configurable: true });
const hrtime = (before) => {
  const [seconds, nanos] = realHr();
  const total = BigInt(seconds) * 1_000_000_000n + BigInt(nanos) + BigInt(ahead) * 1_000_000n - (before ? BigInt(before[0]) * 1_000_000_000n + BigInt(before[1]) : 0n);
  return [Number(total / 1_000_000_000n), Number(total % 1_000_000_000n)];
};
hrtime.bigint = () => realHr.bigint() + BigInt(ahead) * 1_000_000n;
process.hrtime = hrtime;

const held = new Set();
const fired = new Map();
class HeldTimer {
  constructor(run, delay, args, repeats) {
    // Which engine a timer is of is known by where it was started.
    Object.assign(this, { run: AsyncResource.bind(run), delay, args, repeats, due: now() + delay, from: (new Error().stack ?? "").split("\n").slice(3).find((line) => !line.includes("node:"))?.trim() ?? "" });
    held.add(this);
  }
  ref() {
    return this;
  }
  unref() {
    return this;
  }
  hasRef() {
    return false;
  }
  refresh() {
    this.due = now() + this.delay;
    held.add(this);
    return this;
  }
  close() {
    held.delete(this);
    return this;
  }
  [Symbol.dispose]() {
    held.delete(this);
  }
}
const isLong = (run, delay) => typeof run === "function" && Number(delay) >= HELD;
timers.setTimeout = Object.assign((run, delay, ...args) => (isLong(run, delay) ? new HeldTimer(run, Number(delay), args, false) : startTimeout(run, delay, ...args)), startTimeout);
timers.setInterval = Object.assign((run, delay, ...args) => (isLong(run, delay) ? new HeldTimer(run, Number(delay), args, true) : startInterval(run, delay, ...args)), startInterval);
timers.clearTimeout = (timer) => (timer instanceof HeldTimer ? void held.delete(timer) : endTimeout(timer));
timers.clearInterval = (timer) => (timer instanceof HeldTimer ? void held.delete(timer) : endInterval(timer));
for (const name of ["setTimeout", "setInterval", "clearTimeout", "clearInterval"]) globalThis[name] = timers[name];
syncBuiltinESMExports();

/** Gives how often each timer's own place in the code ran. */
globalThis.jumpClock = async (ms, stepMs) => {
  for (let left = ms; left > 0; left -= stepMs) {
    ahead += Math.min(left, stepMs);
    for (const timer of [...held]) {
      if (!held.has(timer) || timer.due > now()) continue;
      if (timer.repeats) timer.due = now() + timer.delay;
      else held.delete(timer);
      fired.set(timer.from, (fired.get(timer.from) ?? 0) + 1);
      timer.run(...timer.args);
    }
    await new Promise((resolve) => startTimeout(resolve, 25));
  }
  return { fired: Object.fromEntries(fired), waiting: [...held].map(({ from, delay }) => ({ from, delay })) };
};
