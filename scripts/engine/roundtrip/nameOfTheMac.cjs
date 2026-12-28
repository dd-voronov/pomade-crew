// Preloaded into the engine's process and the Node programs it starts: this Mac has a made-up name there, each of its
// three with MARK in it, so that place.ts finds it in whatever is sent to Claude.

const programs = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");
const os = require("node:os");

const NAMES = { ComputerName: "Nora's Marzipan Mac", LocalHostName: "Noras-Marzipan-Mac", HostName: "noras-marzipan-mac.lan" };
os.hostname = () => NAMES.HostName;
const { execFile } = programs;
programs.execFile = function named(file, args, ...rest) {
  if (!String(file).endsWith("scutil")) return Reflect.apply(execFile, this, [file, args, ...rest]);
  return Reflect.apply(execFile, this, ["/bin/echo", [NAMES[args?.[1]] ?? ""], ...rest]);
};
// The engine's files import these by name.
syncBuiltinESMExports();
