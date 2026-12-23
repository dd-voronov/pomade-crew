// Preloaded into the engine's process and the Node programs it starts: writes down each connection tried beyond this
// Mac, a line each, with where in the code it was asked for. The box refuses them; this tells which there were. Beside
// them, each address it listens at (`how` is `listen`) and each program it starts (`how` is `program`).

const { appendFileSync } = require("node:fs");
const dns = require("node:dns");
const net = require("node:net");
const dgram = require("node:dgram");
const programs = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");

const FILE = process.env.CREW_TRIP_NETWORK;
const HERE = /^(127\.|::1$|::ffff:127\.|localhost$|0\.0\.0\.0$|::$)/;
const note = (how, host) => {
  if (!FILE || typeof host !== "string" || host === "" || HERE.test(host)) return;
  const from = (new Error().stack ?? "").split("\n").slice(3).filter((line) => !line.includes("node:")).slice(0, 2).map((line) => line.trim());
  appendFileSync(FILE, `${JSON.stringify({ how, host, from })}\n`);
};
const write = (how, host) => FILE && appendFileSync(FILE, `${JSON.stringify({ how, host: String(host), from: [] })}\n`);
const before = (owner, name, look) => {
  const real = owner[name];
  owner[name] = function watched(...args) {
    look.apply(this, args);
    return Reflect.apply(real, this, args);
  };
};

before(net.Socket.prototype, "connect", (...args) => {
  const [first] = Array.isArray(args[0]) ? args[0] : args;
  if (typeof first === "object" && first !== null) note("connect", first.path ? "" : (first.host ?? "localhost"));
  else if (typeof first === "number" && typeof args[1] === "string") note("connect", args[1]);
});
for (const name of ["lookup", "resolve", "resolve4", "resolve6"]) {
  before(dns, name, (host) => note("lookup", host));
  before(dns.promises, name, (host) => note("lookup", host));
}
before(dgram.Socket.prototype, "send", (...args) => args.forEach((each) => note("send", typeof each === "string" && /[.:]/.test(each) ? each : "")));
before(globalThis, "fetch", (input) => {
  try {
    note("fetch", new URL(typeof input === "string" ? input : (input.url ?? String(input))).hostname);
  } catch {
    // Not an address: the fetch itself says so.
  }
});
before(net.Server.prototype, "listen", function listens() {
  this.once("listening", () => {
    const at = this.address();
    write("listen", typeof at === "string" ? "a socket in a folder" : at?.address);
  });
});
before(programs.ChildProcess.prototype, "spawn", ({ file, args = [] }) => write("program", [file, ...args.slice(1)].join(" ").slice(0, 200)));
for (const name of ["spawnSync", "execFileSync", "execSync"]) before(programs, name, (file, args) => write("program", [file, ...(Array.isArray(args) ? args : [])].join(" ").slice(0, 200)));
// The engine's files import these by name.
syncBuiltinESMExports();
