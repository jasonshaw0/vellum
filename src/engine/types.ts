/** One pen report, in page units. `p` is pressure 0..1, `t` is milliseconds. */
export interface RawSample {
  x: number;
  y: number;
  p: number;
  t: number;
}

/** A point on a finished centreline. `w` is the full stroke width at this point. */
export interface StrokePoint extends RawSample {
  w: number;
}

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface StrokeGeometry {
  points: StrokePoint[];
  bbox: BBox;
}

export interface Vec {
  x: number;
  y: number;
}
