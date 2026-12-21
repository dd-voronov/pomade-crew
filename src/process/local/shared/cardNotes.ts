// Crew's stand-in for the note types of upstream `src/shared/cardNotes.ts`, which upstream derives from
// zod schemas. The shapes are the schemas' own.

export type PlaceBox = { x: number; y: number; width: number; height: number };

type PlacePoint = { x: number; y: number; w?: number };

export type NotePlace = {
  width: number;
  height: number;
  picture?: number;
  box?: PlaceBox | undefined;
  lines?: PlacePoint[][] | undefined;
};

export type NotePage = { url: string; title: string; under?: { role: string; name: string } };

export type NoteWhere =
  | {
      found: true;
      line?: string;
      question?: string;
      heading?: string;
      row?: { task: string; title: string; card: string };
    }
  | { found: false; why: "gone" | "moved" };

export type CardNote = {
  start: number;
  key: string;
  endKey?: string;
  kind: string;
  excerpt: string;
  span?: { start: number; end: number; endPart?: number };
  comment: string;
  line: number;
  place?: NotePlace;
  page?: NotePage;
  where?: NoteWhere;
};
