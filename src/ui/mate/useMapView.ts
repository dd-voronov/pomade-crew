// How the Owner looks at a crew with team leads: which leads are unfolded and how large everybody is drawn. It lives as
// long as the group's screen, under every popup and while the backend is silent, and is saved nowhere.

import { useMemo, useState } from "react";

import { type Placed, type Size, SIZES } from "./mapLayout";

export type MapView = {
  unfolded: ReadonlySet<string>;
  fold: (ids: readonly string[], unfolded: boolean) => void;
  /** Undefined while the size follows the room. */
  chosen: Size | undefined;
  choose: (size: Size | undefined) => void;
};

export function useMapView(): MapView {
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [chosen, choose] = useState<Size>();
  return useMemo(
    () => ({
      unfolded,
      fold: (ids, isUnfolded) => setUnfolded((old) => new Set(isUnfolded ? [...old, ...ids] : [...old].filter((id) => !ids.includes(id)))),
      chosen,
      choose,
    }),
    [unfolded, chosen],
  );
}

/** What is drawn. `bare`: at the full size with room for all, where no control for the size shows. `own`: the size by itself. */
export type Shown = { size: Size; own: Size; bare: boolean; placed: Placed };

/** By itself the size goes no further than small: icons alone have no names. */
export function shownAt(chosen: Size | undefined, place: (size: Size, bare: boolean) => Placed): Shown {
  const whole = place("full", true);
  const own: Size = whole.fits ? "full" : "small";
  const size = chosen ?? own;
  const bare = size === "full" && whole.fits;
  return { size, own, bare, placed: bare ? whole : place(size, false) };
}

/** The size one step from here, as it is chosen: the one the room gives by itself is none. */
export function stepSize({ size, own }: Pick<Shown, "size" | "own">, by: 1 | -1): { choose: Size | undefined } | undefined {
  const next = SIZES[SIZES.indexOf(size) + by];
  return next && { choose: next === own ? undefined : next };
}
