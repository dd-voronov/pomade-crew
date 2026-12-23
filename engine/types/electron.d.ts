// What the core reads of Electron's own `process`, whose types come with Electron and are not installed here.
declare namespace NodeJS {
  interface Process {
    readonly resourcesPath: string;
  }
}
