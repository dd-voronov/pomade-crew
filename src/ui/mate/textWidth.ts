// The width of a unit's title as the page draws it, for the map's layout, which has to know what a title needs before it is there.

let pen: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, number>();
/** Titles come and go for as long as the screen lives. */
const KNOWN_MOST = 5000;

/** In the interface's font at `--fs-sm`. */
export function textWidth(text: string, weight: number): number {
  const key = `${weight} ${text}`;
  const had = known.get(key);
  if (had !== undefined) return had;
  if (pen === undefined) pen = document.createElement("canvas").getContext("2d");
  if (!pen) return text.length * 6.5;
  const style = getComputedStyle(document.documentElement);
  pen.font = `${weight} ${style.getPropertyValue("--fs-sm")} ${style.getPropertyValue("--font-ui")}`;
  const { width } = pen.measureText(text);
  if (known.size > KNOWN_MOST) known.clear();
  known.set(key, width);
  return width;
}
