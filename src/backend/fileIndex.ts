// A SQLite database in the app's machine-local state that stands for a folder of files, a row a file. The
// files are the truth: the database is made anew from them at every start and follows them after, so it
// holds nothing a file does not, and deleting it loses nothing.

import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export type Values = Record<string, SQLInputValue>;

export type FileIndexOptions = {
  /** The files' table. It has `id INTEGER PRIMARY KEY`, `path TEXT UNIQUE` and `digest TEXT`, which this module fills. */
  table: string;
  schema: string;
  files: {
    /** The path of every file, relative to their folder. */
    paths(): string[];
    /** A file's text; undefined when it is gone. */
    text(path: string): string | undefined;
  };
  /** The columns of a file's row but the three above. */
  rowOf: (path: string, text: string) => Values;
  /** After a row came, with its id. */
  added?: (db: DatabaseSync, id: number | bigint, path: string, text: string) => void;
  /** Before a row goes. */
  removing?: (db: DatabaseSync, id: number) => void;
};

export type FileIndex = {
  readonly db: DatabaseSync;
  /** Reads the file at a path again. True when its row changed, appeared or went. */
  follow(path: string): boolean;
  /** Reads every file again; the paths whose rows changed. */
  followAll(): string[];
  close(): void;
};

/** Opens the index at `file`, made anew from the files. */
export function openFileIndex(file: string, { table, schema, files, rowOf, added, removing }: FileIndexOptions): FileIndex {
  for (const end of ["", "-journal", "-wal", "-shm"]) rmSync(`${file}${end}`, { force: true });
  const db = new DatabaseSync(file);
  // Made again at the next start, so it is never worth waiting for the disk.
  db.exec(`PRAGMA synchronous = OFF; ${schema}`);

  const known = db.prepare(`SELECT id, digest FROM ${table} WHERE path = ?`);
  const remove = (id: number): void => {
    removing?.(db, id);
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  };

  const follow = (path: string): boolean => {
    const text = files.text(path);
    const before = known.get(path) as { id: number; digest: string } | undefined;
    if (text === undefined) {
      if (before) remove(before.id);
      return before !== undefined;
    }
    // Tells a changed file from a touched one.
    const digest = createHash("sha256").update(text).digest("hex");
    if (before?.digest === digest) return false;
    if (before) remove(before.id);
    const all: Values = { ...rowOf(path, text), path, digest };
    const names = Object.keys(all);
    const { lastInsertRowid } = db
      .prepare(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
      .run(...Object.values(all));
    added?.(db, lastInsertRowid, path, text);
    return true;
  };

  /** One step for a reader: a row is never seen half changed. */
  const inOneStep = <T>(work: () => T): T => {
    db.exec("BEGIN");
    try {
      const done = work();
      db.exec("COMMIT");
      return done;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };

  const followAll = (): string[] => {
    const indexed = (db.prepare(`SELECT path FROM ${table}`).all() as { path: string }[]).map(({ path }) => path);
    return [...new Set([...files.paths(), ...indexed])].filter(follow);
  };

  inOneStep(followAll);
  return {
    db,
    follow: (path) => inOneStep(() => follow(path)),
    followAll: () => inOneStep(followAll),
    close: () => db.close(),
  };
}
