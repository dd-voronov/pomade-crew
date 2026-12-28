// Preloaded into the engine's process and the Node programs it starts: this Mac has a made-up name there, each of its
// three with MARK in it, so that place.ts finds it in whatever is sent to Claude.

const programs = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");
const os = require("node:os");
const { promisify } = require("node:util");

const NAMES = { ComputerName: "Nora's Marzipan Mac", LocalHostName: "Noras-Marzipan-Mac", HostName: "noras-marzipan-mac.lan" };
os.hostname = () => NAMES.HostName;
const { execFile } = programs;
const asked = (file, args) => (String(file).endsWith("scutil") ? ["/bin/echo", [NAMES[args?.[1]] ?? ""]] : [file, args]);
programs.execFile = function named(file, args, ...rest) {
  return Reflect.apply(execFile, this, [...asked(file, args), ...rest]);
};
// Its promise form answers with both outputs, which `promisify` knows only by this mark on the function.
programs.execFile[promisify.custom] = (file, args, ...rest) => promisify(execFile)(...asked(file, args), ...rest);
// The engine's files import these by name.
syncBuiltinESMExports();
