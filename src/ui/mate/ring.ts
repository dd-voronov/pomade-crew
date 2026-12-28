// Where the crewmates stand around the Group Leader: evenly on an ellipse. A crew no ellipse holds in the room stands in
// two columns beside the Group Leader, in the same order around it, and the stage scrolls when they are taller than it.

export const FACE_HEIGHT = 52;
/** The least room between two faces. */
const GAP = 8;
const RISE = 0.37;
const ROW = FACE_HEIGHT + 16;

export type Ring = { height: number; places: readonly { x: number; y: number }[] };

/** The middle of each face, in a room of this size. */
export function ringOf(count: number, room: { width: number; height: number }, face: { width: number; reach: number }): Ring {
  const angles = Array.from({ length: count }, (_, at) => -Math.PI / 2 + ((at + 0.5) * 2 * Math.PI) / count);
  const round = angles.map((angle) => ({ x: room.width * (0.5 + face.reach * Math.cos(angle)), y: room.height * (0.5 + RISE * Math.sin(angle)) }));
  const fits = round.every((one, at) => round.slice(at + 1).every((other) => Math.abs(one.x - other.x) >= face.width + GAP || Math.abs(one.y - other.y) >= FACE_HEIGHT + GAP));
  if (fits) return { height: room.height, places: round };
  const right = Math.ceil(count / 2);
  const height = Math.max(room.height, right * ROW + GAP * 2);
  const places = angles.map((_, at) => {
    const [side, row, rows] = at < right ? [1, at, right] : [-1, count - 1 - at, count - right];
    return { x: room.width * (0.5 + side * face.reach), y: height / 2 + (row - (rows - 1) / 2) * ROW };
  });
  return { height, places };
}
