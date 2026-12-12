import { BALL, CAP_F, ENGINES, JETS, MAST, TABLE as TABLE_AT, TILT, WINDOWS } from './craft3d';
import { FEATHER, SHADES } from './scene/ring';

/**
 * The craft as a solid thing, for the view from outside it: the same shape as the line model in craft3d.ts
 * (where the reasons for it are set out), built as surfaces, given materials, and lit by the disk.
 *
 * Coordinates are the craft's own, in metres: f towards the heat, which is down at the disk and a little
 * towards the hole; l towards the hole; u to the craft's right. The light is the disk itself: a floor of
 * glowing gas under the craft, brightest ahead where the gas is hottest, the hole's bright arc standing over
 * the horizon in front, and a black sky above. Nothing here is a point lamp. Every surface gathers that light
 * from a dozen directions, and each direction is checked against the craft's own body: that is what leaves
 * its top dark.
 */

type V3 = [number, number, number];

// Materials, by number (see the fragment shader).
const FOIL = 0, ANTENNA = 2, METAL = 3, RADIATOR = 4, DARK = 5, LENS = 6, GLOW = 7, BELL = 8;
const PAINT = 11;
// Markings: on both craft, on SLV-1 only, on SLV-2 only.
const DECAL = 12, DECAL_1 = 13, DECAL_2 = 14;
// Structure with a row of fasteners: along the craft, or round it.
const RAIL = 15;
// Plumbing, and the white tiles on the side that faces the disk.
const COPPER = 17;
// The ranging strobe.
const STROBE = 19;
// Black-anodised metal: the inside of anything that looks at the light.
const BLACK = 20;
// A window that turns the heat away and lets the picture through.
const WINDOW = 22;
// The middle of an ion engine's beam.
const BEAM = 23;
// Carbon: the belt, and the barrels the engines sit in.
const EDGE = 24;
// One mirror tile of the ball's skin. The fraction carries the tile's own chance: how it is tilted, how bright.
const SHELL = 25;


const rad = (deg: number): number => (deg * Math.PI) / 180;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** A marking's place on the sheet of markings: left, top, width, height, as fractions. */
type Rect = [number, number, number, number];

/** Triangles (position, normal, material, place on the markings sheet: 9 floats a corner), markings the same, and thin lines (position, shade: 4 floats an end). */
function build(marks: Record<string, Rect>): { tris: Float32Array; decals: Float32Array; lines: Float32Array } {
  const tris: number[] = [];
  const decals: number[] = [];
  const lines: number[] = [];
  const corner = (p: V3, n: V3, mat: number): void => void tris.push(p[0], p[1], p[2], n[0], n[1], n[2], mat, 0, 0);
  /** A flat piece, its corners in order (anticlockwise as seen from the side it faces), each with its place in the piece's own plane, in metres. */
  const sheetFace = (pts: V3[], flats: [number, number][], mat: number): void => {
    const n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    for (let i = 1; i + 1 < pts.length; i++) {
      for (const k of [0, i, i + 1]) tris.push(pts[k][0], pts[k][1], pts[k][2], n[0], n[1], n[2], mat, flats[k][0], flats[k][1]);
    }
  };
  /**
   * A marking laid flat on a surface: its middle, half its width as a vector along its reading direction, and half
   * its height as a vector towards its top. It stands a hair off the surface, facing the way those two imply.
   */
  const decal = (name: string, mid: V3, right: V3, up: V3, mat = DECAL): void => {
    const [x, y, w, h] = marks[name];
    const n = unit(cross(right, up));
    const at = (i: number, j: number): number[] => [
      mid[0] + right[0] * i + up[0] * j + n[0] * 0.012, mid[1] + right[1] * i + up[1] * j + n[1] * 0.012, mid[2] + right[2] * i + up[2] * j + n[2] * 0.012,
      n[0], n[1], n[2], mat, x + (w * (i + 1)) / 2, y + (h * (1 - j)) / 2,
    ];
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) decals.push(...at(i, j));
  };
  const scaled = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];
  const plus = (...v: V3[]): V3 => v.reduce((a, b): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  /** A flat face given by its corners in order, anticlockwise as seen from outside. */
  const face = (pts: V3[], mat: number): void => {
    const n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) corner(p, n, mat);
  };
  const line = (a: V3, b: V3, shade: number): void => void lines.push(...a, shade, ...b, shade);
  const ring = (f: number, r: number, n: number, turn = 0): V3[] =>
    Array.from({ length: n }, (_, k): V3 => [f, r * Math.cos(rad(turn) + (2 * Math.PI * k) / n), r * Math.sin(rad(turn) + (2 * Math.PI * k) / n)]);
  /** The wall between two six-cornered rings, f0 the forward one, facing outwards (or inwards). */
  const wall = (a: V3[], b: V3[], mat: number, inside = false): void => {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      face(inside ? [a[i], a[j], b[j], b[i]] : [a[i], b[i], b[j], a[j]], mat);
    }
  };
  /**
   * A turned part: a profile of (distance along the axis, radius) pairs spun
   * round an axis from `o`. Shaded round, not as flats, so a cylinder reads as
   * a cylinder. Ends are closed where the profile starts or stops off the axis.
   */
  const lathe = (o: V3, axis: V3, prof: [number, number][], mat: number, n = 28, capMat = mat, caps: 'both' | 'start' | 'none' = 'both'): void => {
    const ax = unit(axis);
    const e1 = unit(cross(ax, Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
    const e2 = cross(ax, e1);
    const at = (d: number, r: number, k: number): V3 => {
      const c = Math.cos((2 * Math.PI * k) / n), s = Math.sin((2 * Math.PI * k) / n);
      return [o[0] + ax[0] * d + (e1[0] * c + e2[0] * s) * r, o[1] + ax[1] * d + (e1[1] * c + e2[1] * s) * r, o[2] + ax[2] * d + (e1[2] * c + e2[2] * s) * r];
    };
    const out = (dd: number, dr: number, k: number): V3 => {
      const c = Math.cos((2 * Math.PI * k) / n), s = Math.sin((2 * Math.PI * k) / n);
      return unit([(e1[0] * c + e2[0] * s) * dd - ax[0] * dr, (e1[1] * c + e2[1] * s) * dd - ax[1] * dr, (e1[2] * c + e2[2] * s) * dd - ax[2] * dr]);
    };
    for (let i = 0; i + 1 < prof.length; i++) {
      const [d0, r0] = prof[i], [d1, r1] = prof[i + 1];
      for (let k = 0; k < n; k++) {
        const na = out(d1 - d0, r1 - r0, k), nb = out(d1 - d0, r1 - r0, k + 1);
        corner(at(d0, r0, k), na, mat); corner(at(d1, r1, k), na, mat); corner(at(d1, r1, k + 1), nb, mat);
        corner(at(d0, r0, k), na, mat); corner(at(d1, r1, k + 1), nb, mat); corner(at(d0, r0, k + 1), nb, mat);
      }
    }
    const cap = (d: number, r: number, way: number): void => {
      if (r <= 0) return;
      const nrm: V3 = [ax[0] * way, ax[1] * way, ax[2] * way];
      for (let k = 0; k < n; k++) { corner(at(d, 0, 0), nrm, capMat); corner(at(d, r, k), nrm, capMat); corner(at(d, r, k + 1), nrm, capMat); }
    };
    if (caps !== 'none') cap(prof[0][0], prof[0][1], -1);
    if (caps === 'both') cap(prof[prof.length - 1][0], prof[prof.length - 1][1], 1);
  };
  /** A box from its centre, two half-axes and a height axis. */
  const box = (c: V3, a: V3, b: V3, h: V3, mat: number, topMat = mat): void => {
    const p = (i: number, j: number, k: number): V3 => [c[0] + a[0] * i + b[0] * j + h[0] * k, c[1] + a[1] * i + b[1] * j + h[1] * k, c[2] + a[2] * i + b[2] * j + h[2] * k];
    const quad = (pts: V3[], m: number, outward: V3): void => {
      const n = unit(outward);
      for (const t of [[0, 1, 2], [0, 2, 3]]) for (const i of t) corner(pts[i], n, m);
    };
    quad([p(1, -1, 0), p(1, 1, 0), p(1, 1, 1), p(1, -1, 1)], mat, a);
    quad([p(-1, -1, 0), p(-1, 1, 0), p(-1, 1, 1), p(-1, -1, 1)], mat, [-a[0], -a[1], -a[2]]);
    quad([p(-1, 1, 0), p(1, 1, 0), p(1, 1, 1), p(-1, 1, 1)], mat, b);
    quad([p(-1, -1, 0), p(1, -1, 0), p(1, -1, 1), p(-1, -1, 1)], mat, [-b[0], -b[1], -b[2]]);
    quad([p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)], topMat, h);
    quad([p(-1, -1, 0), p(1, -1, 0), p(1, 1, 0), p(-1, 1, 0)], mat, [-h[0], -h[1], -h[2]]);
  };
  /**
   * A part whose cross-section is a triangle with rounded corners (or a circle, where `size` is 0), changing along
   * an axis: sections are (distance, triangle size, corner radius). `up` is the way one corner points.
   */
  const loft = (o: V3, axis: V3, up: V3, sections: [number, number, number][], mat: number, n = 48): V3[][] => {
    const ax = unit(axis);
    const e2 = unit(sub(up, scaled(ax, up[0] * ax[0] + up[1] * ax[1] + up[2] * ax[2])));
    const e1 = cross(e2, ax);
    const rings = sections.map(([d, size, rho]) =>
      Array.from({ length: n }, (_, k) => {
        const t = (2 * Math.PI * k) / n, c = Math.cos(t), sn = Math.sin(t);
        // The corner of the triangle furthest out this way, then the rounding.
        let best = -Infinity, vx = 0, vy = 0;
        for (let j = 0; j < 3; j++) {
          const x = size * Math.cos(rad(90 + 120 * j)), y = size * Math.sin(rad(90 + 120 * j));
          if (x * c + y * sn > best) { best = x * c + y * sn; vx = x; vy = y; }
        }
        const x = vx + rho * c, y = vy + rho * sn;
        return { p: plus(o, scaled(ax, d), scaled(e1, x), scaled(e2, y)), radial: plus(scaled(e1, c), scaled(e2, sn)), reach: x * c + y * sn };
      }));
    for (let i = 0; i + 1 < rings.length; i++) {
      const dd = sections[i + 1][0] - sections[i][0];
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n;
        const nrm = (q: number): V3 => unit(plus(scaled(rings[i][q].radial, dd), scaled(ax, -(rings[i + 1][q].reach - rings[i][q].reach))));
        corner(rings[i][k].p, nrm(k), mat); corner(rings[i + 1][k].p, nrm(k), mat); corner(rings[i + 1][j].p, nrm(j), mat);
        corner(rings[i][k].p, nrm(k), mat); corner(rings[i + 1][j].p, nrm(j), mat); corner(rings[i][j].p, nrm(j), mat);
      }
    }
    return rings.map((r) => r.map((q) => q.p));
  };
  /** A pipe through a run of points, with a ball at every bend. */
  const pipe = (pts: V3[], r: number, mat: number, n = 10): void => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const d = sub(pts[i + 1], pts[i]);
      lathe(pts[i], d, [[0, r], [Math.hypot(...d), r]], mat, n, mat, 'none');
    }
    const ball: [number, number][] = [];
    for (let i = 0; i <= 6; i++) ball.push([-r * Math.cos(Math.PI * (i / 6)), r * Math.sin(Math.PI * (i / 6))]);
    for (const q of pts) lathe(q, [1, 0, 0], ball, mat, n, mat, 'none');
  };
  /** A ball: a tank, a float, a joint. */
  const sphere = (c: V3, r: number, mat: number, n = 24): void => {
    const prof: [number, number][] = [];
    for (let i = 0; i <= 12; i++) prof.push([-r * Math.cos(Math.PI * (i / 12)), r * Math.sin(Math.PI * (i / 12))]);
    lathe(c, [1, 0, 0], prof, mat, n, mat, 'none');
  };

  const UP: V3 = [-1, 0, 0];       // away from the heat
  const R = BALL.r;
  const TABLE = TABLE_AT.f;
  /** A place on the table (l, u), a height above it. */
  const onTable = (l: number, u: number, h = 0): V3 => [TABLE - h, l, u];
  /** A place on the ball: `a` degrees round from straight down, `turn` degrees round the axis from the side towards the hole. */
  const onBall = (a: number, turn: number): V3 => [R * Math.cos(rad(a)), R * Math.sin(rad(a)) * Math.cos(rad(turn)), R * Math.sin(rad(a)) * Math.sin(rad(turn))];
  /** The belt at `turn` degrees round: out from it, along it (to the right as one faces it from outside), and its middle. */
  const belt = (turn: number): { out: V3; along: V3; mid: V3 } => {
    const out: V3 = [0, Math.cos(rad(turn)), Math.sin(rad(turn))];
    return { out, along: cross(UP, out), mid: scaled(out, BALL.belt.r) };
  };

  // ---- the skin: small flat mirror tiles, in rounds, from the window at the bottom up to the belt and from
  // the belt up to the cap. A flat mirror that bears the heat can be made and a curved one cannot, so the ball
  // is made of flats; no two lie quite true, and each shows its own piece of the disk.
  let seed = 7;
  const chance = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tiles = (a0: number, a1: number): void => {
    const rows = Math.max(1, Math.round((rad(a1 - a0) * R) / BALL.tile));
    for (let i = 0; i < rows; i++) {
      const p = a0 + ((a1 - a0) * i) / rows, q = a0 + ((a1 - a0) * (i + 1)) / rows;
      const n = Math.max(6, Math.round((2 * Math.PI * R * Math.sin(rad((p + q) / 2))) / BALL.tile));
      const shift = chance() * 360;
      for (let k = 0; k < n; k++) {
        const t0 = shift + (360 * k) / n, t1 = shift + (360 * (k + 1)) / n;
        const pts = [onBall(p, t0), onBall(p, t1), onBall(q, t1), onBall(q, t0)];
        const nrm = unit(plus(...pts));
        const mat = SHELL + chance() * 0.4;
        const uv = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (const j of [0, 1, 2, 0, 2, 3]) tris.push(...pts[j], ...nrm, mat, uv[j][0], uv[j][1]);
      }
    }
  };
  const deg = (x: number): number => (x * 180) / Math.PI;
  const beltEdge = deg(Math.acos((BALL.belt.half + 0.04) / R));
  tiles(deg(Math.asin(BALL.eye / R)), beltEdge);
  tiles(180 - beltEdge, 180 - deg(Math.asin(BALL.cap.r / R)));

  // ---- the belt: a band of carbon round the middle, a little proud of the tiles, with a bolted rail along
  // each edge. Everything that has to look out or push is set into it.
  {
    const h = BALL.belt.half, rs = Math.sqrt(R * R - (h + 0.04) * (h + 0.04)) - 0.01;
    lathe([-h - 0.04, 0, 0], [1, 0, 0], [[0, rs], [0.04, BALL.belt.r], [2 * h + 0.04, BALL.belt.r], [2 * h + 0.08, rs]], EDGE, 96, EDGE, 'none');
    for (const k of [1, -1]) lathe([k * (h - 0.05), 0, 0], [1, 0, 0], [[0, BALL.belt.r + 0.012], [0.05 * k, BALL.belt.r + 0.012]], RAIL, 96, RAIL, 'none');
  }

  // ---- the window at the very bottom, looking straight down at the disk. The thermal imager and the
  // photometer look out through it: a dark window in a ring.
  {
    const c: V3 = [Math.sqrt(R * R - BALL.eye * BALL.eye) - 0.02, 0, 0];
    lathe(c, [1, 0, 0], [[0, BALL.eye + 0.02], [0.05, BALL.eye + 0.02], [0.05, 0.24], [0.01, 0.22]], METAL, 32, METAL, 'none');
    const dome: [number, number][] = [];
    for (let i = 0; i <= 8; i++) dome.push([0.01 + 0.06 * Math.cos((Math.PI / 2) * (i / 8)), 0.22 * Math.sin((Math.PI / 2) * (i / 8))]);
    lathe(c, [1, 0, 0], dome.reverse(), LENS, 32, LENS, 'none');
  }

  // ---- the two cameras' windows, in the belt, towards the hole. Each is set back in a frame, under a brow
  // on the side the heat comes from.
  for (const w of [WINDOWS.nac, WINDOWS.wfi]) {
    const g = belt(w.turn);
    const c = plus(g.mid, scaled(g.out, 0.01));
    lathe(c, g.out, [[0, w.r * 1.26], [0.06, w.r * 1.26], [0.06, w.r * 1.08], [0.02, w.r]], METAL, 40, METAL, 'none');
    lathe(plus(c, scaled(g.out, 0.02)), g.out, [[0, w.r], [0.001, 0]], WINDOW, 40, WINDOW, 'none');
    box(plus(c, [w.r * 1.3, 0, 0]), scaled(g.along, w.r * 1.25), scaled(g.out, 0.1 + w.r * 0.25), [0.014, 0, 0], BLACK);
  }

  // ---- the cap: a flat cut across the top of the ball, with the table sunk a hand inside it. The table is the
  // craft's cold face: a ring of radiator in six panels, the antenna at its middle, a service hatch, two star
  // trackers, and the mast.
  {
    const rc = BALL.cap.r, rt = TABLE_AT.r;
    lathe([CAP_F, 0, 0], UP, [[-0.05, rc + 0.03], [0.03, rc + 0.03], [0.03, rt]], RAIL, 96, RAIL, 'none');
    lathe([CAP_F, 0, 0], UP, [[0.03, rt], [-BALL.cap.sink, rt]], FOIL, 96, FOIL, 'none');
    const t = ring(TABLE, rt, 72).reverse();
    sheetFace(t, t.map((q): [number, number] => [q[1], q[2]]), RADIATOR);
    // The antenna: a six-sided field of small copper squares, a finger proud of the radiator.
    const a = ring(TABLE - 0.012, 0.6, 6, 30);
    sheetFace(a.slice().reverse(), a.slice().reverse().map((q): [number, number] => [q[1], q[2]]), ANTENNA);
    wall(a, ring(TABLE, 0.6, 6, 30), METAL);
    // Six seams, from the antenna's corners to the table's edge.
    for (let i = 0; i < 6; i++) {
      const th = rad(30 + 60 * i), c = Math.cos(th), sn = Math.sin(th);
      box([TABLE, 0.9 * c, 0.9 * sn], [0, 0.29 * c, 0.29 * sn], [0, -0.02 * sn, 0.02 * c], [-0.012, 0, 0], RAIL);
    }
    for (const k of [1, -1]) {
      const foot = onTable(0.25, 0.85 * k);
      box(foot, [0, 0.12, 0], [0, 0, 0.12], [-0.08, 0, 0], METAL);
      const aim = unit([-1, 0.15, 0.25 * k]);
      lathe(plus(foot, [-0.06, 0, 0]), aim, [[0, 0.09], [0.26, 0.09]], METAL, 20, DARK, 'none');
      lathe(plus(foot, [-0.06, 0, 0]), aim, [[0.26, 0.09], [0.26, 0.08], [0.08, 0.08]], DARK, 20, LENS, 'both');
      decal(k === 1 ? 'asta' : 'astb', onTable(0.52, 0.85 * k, 0.004), [0, 0, 0.1], [0, 0.035, 0]);
    }
    decal('hatch', onTable(0.88, -0.15, 0.004), [0, 0, 0.15], [0, 0.15, 0]);
    decal('nostep', onTable(-0.2, -0.88, 0.004), [0, 0, 0.2], [0, 0.055, 0]);
    decal('lift', onTable(-0.3, 0.95, 0.004), [0, 0, 0.1], [0, 0.07, 0]);
  }
  // The mast: a fixed spar at the back of the table, tapering. The magnetometer rides on an arm off it, in the
  // shade; the strobe is at its head; and two whiskers of bare refractory wire reach up and out from it, the
  // only things on the craft that stand in the light on purpose.
  {
    const foot = onTable(MAST.l, 0);
    lathe(foot, UP, [[0, 0.16], [0.06, 0.16], [0.06, 0.1], [0.3, 0.06], [MAST.length, 0.035]], METAL, 20);
    const armAt = MAST.length * 0.7;
    pipe([onTable(MAST.l, 0, armAt), onTable(MAST.l, 0.55, armAt)], 0.014, METAL, 6);
    sphere(onTable(MAST.l, 0.64, armAt), 0.09, METAL, 14);
    lathe(onTable(MAST.l, 0, MAST.length), UP, [[0, 0.035], [0.03, 0.05], [0.07, 0.05]], METAL, 10);
    sphere(onTable(MAST.l, 0, MAST.length + 0.1), 0.05, STROBE, 12);
    for (const k of [1, -1]) {
      const tip = onTable(MAST.l - 0.6, 1.5 * k, MAST.length + 1.1);
      line(onTable(MAST.l, 0, MAST.length - 0.1), tip, 1.5);
      sphere(tip, 0.03, METAL, 8);
    }
  }

  // ---- two ion engines in the belt, on the line of the orbit: the only way an orbit is trimmed. There the
  // push goes through the ball's middle and turns nothing. Each sits in a barrel let into the belt, with only
  // the lip of its bell standing out: dark refractory, a glow within.
  const engine = (at: V3, dir: V3, s: number): void => {
    const hint: V3 = [1, 0, 0];
    const sec = (rows: [number, number][]): [number, number, number][] => rows.map(([d, r]): [number, number, number] => [d * s, 0, r * s]);
    const outer = loft(at, dir, hint, sec([[0.04, 0.16], [0.2, 0.16], [0.27, 0.172], [0.4, 0.23], [0.57, 0.295], [0.68, 0.32]]), BELL);
    const inner = loft(at, dir, hint, sec([[0.24, 0.105], [0.29, 0.135], [0.4, 0.21], [0.57, 0.275], [0.68, 0.3]]), BELL);
    const lipO = outer[outer.length - 1], lipI = inner[inner.length - 1];
    for (let k = 0; k < lipO.length; k++) {
      const q = (k + 1) % lipO.length;
      for (const pt of [lipO[k], lipI[k], lipI[q], lipO[k], lipI[q], lipO[q]]) corner(pt, dir, METAL);
    }
    lathe(plus(at, scaled(dir, 0.24 * s)), dir, [[0, 0.105 * s], [0.001, 0.0]], GLOW, 20, GLOW, 'none');
    lathe(plus(at, scaled(dir, 0.242 * s)), dir, [[0, 0.036 * s], [0.001, 0.0]], BEAM, 12, BEAM, 'none');
    loft(at, dir, hint, sec([[0.48, 0.27], [0.51, 0.281]]), METAL);
  };
  for (const e of ENGINES) {
    const dir: V3 = [0, 0, e.way];
    const at: V3 = [0, 0, e.u * e.way];
    // The bell's throat is clear of the belt, so nothing of the body shows inside it.
    lathe(plus(at, scaled(dir, -0.1)), dir, [[0, 0.23], [0.38, 0.23]], EDGE, 28, EDGE, 'none');
    lathe(plus(at, scaled(dir, 0.28)), dir, [[0, 0.25], [0.05, 0.25], [0.05, 0.165]], RAIL, 28, RAIL, 'start');
    engine(at, dir, 0.6);
  }

  // ---- small jets, in two rings. Six clusters stand on the edge of the cap, on the cold side, as
  // BepiColombo's stand on its radiator; four more are let into the belt, where the craft is widest and a jet
  // turns it most. A push on one ring against a push on the other turns the craft without moving it. Every
  // nozzle is canted outwards, so that no plume crosses the radiator, the antenna or a window.
  const nozzle: [number, number][] = [[0, 0.018], [0.02, 0.018], [0.075, 0.042]];
  for (const turn of JETS.cap) {
    const c = Math.cos(rad(turn)), sn = Math.sin(rad(turn));
    const out: V3 = [0, c, sn], round: V3 = [0, -sn, c];
    const base: V3 = [CAP_F - 0.02, BALL.cap.r * c, BALL.cap.r * sn];
    box(base, scaled(out, 0.07), scaled(round, 0.1), [-0.11, 0, 0], PAINT, RAIL);
    // Its feed line, down the inside of the cap's edge to the table.
    pipe([plus(base, [-0.05, 0, 0], scaled(out, -0.07)), plus(base, [-0.05, 0, 0], scaled(out, -0.15)), [TABLE - 0.02, (BALL.cap.r - 0.15) * c, (BALL.cap.r - 0.15) * sn]], 0.012, COPPER, 6);
    const mid = plus(base, [-0.06, 0, 0]);
    lathe(plus(base, [-0.11, 0, 0], scaled(out, 0.02)), plus([-1, 0, 0], scaled(out, 0.35)), nozzle, BELL, 12, BLACK, 'start');
    for (const k of [1, -1]) lathe(plus(mid, scaled(round, 0.1 * k)), plus(scaled(round, 0.77 * k), scaled(out, 0.5), [-0.4, 0, 0]), nozzle, BELL, 12, BLACK, 'start');
  }
  for (const turn of JETS.belt) {
    const g = belt(turn);
    const base = plus(scaled(g.out, BALL.belt.r - 0.05), [-0.05, 0, 0]);
    box(base, scaled(g.out, 0.08), scaled(g.along, 0.11), [-0.2, 0, 0], BLACK, RAIL);
    const mid = plus(base, [-0.1, 0, 0], scaled(g.out, 0.03));
    for (const k of [1, -1]) lathe(plus(mid, scaled(g.along, 0.11 * k)), plus(scaled(g.along, 0.9 * k), scaled(g.out, 0.42)), nozzle, BELL, 12, BLACK, 'start');
  }

  // ---- markings, on the belt: the craft's name and number on the side away from the hole, the maker's mark
  // and a stencil either side of them, and a caution by each engine.
  {
    const at = (turn: number, up: number): V3 => plus(belt(turn).mid, scaled(UP, up));
    const g = belt(180);
    decal('name', at(180, 0.16), scaled(g.along, 0.3), scaled(UP, 0.05));
    decal('slv1', at(180, -0.02), scaled(g.along, 0.26), scaled(UP, 0.065), DECAL_1);
    decal('slv2', at(180, -0.02), scaled(g.along, 0.26), scaled(UP, 0.065), DECAL_2);
    decal('reg', at(180, -0.2), scaled(g.along, 0.27), scaled(UP, 0.018));
    decal('mark', at(162, 0), scaled(belt(162).along, 0.11), scaled(UP, 0.11));
    decal('red1', at(198, 0), scaled(belt(198).along, 0.16), scaled(UP, 0.045));
    for (const t of [72, 108, 252, 288]) decal('caution', at(t, 0), scaled(belt(t).along, 0.2), scaled(UP, 0.03));
  }
  return { tris: new Float32Array(tris), decals: new Float32Array(decals), lines: new Float32Array(lines) };
}

/**
 * Every marking the craft carries, drawn once on one sheet: its name and number, the maker's mark, warning bands,
 * and the small stencils that tell a hand where not to stand and what a part is called.
 */
function markings(second: string): { sheet: HTMLCanvasElement; marks: Record<string, Rect> } {
  const size = 1024, tall = 1536;
  const sheet = document.createElement('canvas');
  sheet.width = size;
  sheet.height = tall;
  const ctx = sheet.getContext('2d')!;
  const marks: Record<string, Rect> = {};
  const WHITE = 'rgb(238,234,226)', BLACK = 'rgb(22,22,24)', RED = 'rgb(196,52,36)', YELLOW = 'rgb(232,178,40)';
  const FACE = '"Helvetica Neue", "Arial Narrow", Arial, sans-serif';
  const place = (name: string, x: number, y: number, w: number, h: number, draw: () => void): void => {
    marks[name] = [x / size, y / tall, w / size, h / tall];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x, y);
    draw();
    ctx.restore();
  };
  /** Stencil lettering, spaced out, fitted to a box. */
  const text = (str: string, w: number, h: number, colour: string, weight = 700, spacing = 0.12): void => {
    let px = h * 0.9;
    ctx.font = `${weight} ${px}px ${FACE}`;
    const width = (): number => ctx.measureText(str).width + px * spacing * (str.length - 1);
    if (width() > w) { px *= w / width(); ctx.font = `${weight} ${px}px ${FACE}`; }
    ctx.fillStyle = colour;
    ctx.textBaseline = 'middle';
    let x = (w - width()) / 2;
    for (const ch of str) {
      ctx.fillText(ch, x, h / 2 + px * 0.04);
      x += ctx.measureText(ch).width + px * spacing;
    }
  };
  const boxed = (str: string, w: number, h: number, colour: string, ground?: string): void => {
    if (ground) { ctx.fillStyle = ground; ctx.fillRect(0, 0, w, h); }
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(3, h * 0.07);
    ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth);
    ctx.save();
    ctx.translate(w * 0.08, h * 0.2);
    text(str, w * 0.84, h * 0.6, colour);
    ctx.restore();
  };

  place('name', 0, 0, 640, 108, () => text('KESTREL', 640, 108, WHITE, 600, 0.36));
  place('slv1', 0, 116, 420, 96, () => text('SLV-01', 420, 96, WHITE, 800, 0.1));
  place('slv2', 0, 220, 420, 96, () => text(second, 420, 96, WHITE, 800, 0.1));
  // The maker's mark: a ringed world, as in the title bar.
  place('mark', 660, 0, 220, 220, () => {
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(110, 110, 50, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(110, 110, 98, 30, -0.42, 0.62, Math.PI * 2 - 0.62 + Math.PI - 2.2); ctx.stroke();
  });
  // A warning band: black and yellow, slanted.
  place('stripe', 0, 330, 1024, 50, () => {
    ctx.fillStyle = YELLOW; ctx.fillRect(0, 0, 1024, 50);
    ctx.fillStyle = BLACK;
    for (let x = -50; x < 1024; x += 64) { ctx.beginPath(); ctx.moveTo(x, 50); ctx.lineTo(x + 32, 50); ctx.lineTo(x + 82, 0); ctx.lineTo(x + 50, 0); ctx.fill(); }
  });
  place('nostep', 0, 392, 300, 80, () => boxed('NO STEP', 300, 80, RED, WHITE));
  place('radl', 316, 392, 300, 96, () => text('RAD-L', 300, 96, BLACK, 800));
  place('radr', 632, 392, 300, 96, () => text('RAD-R', 300, 96, BLACK, 800));
  place('asta', 0, 496, 200, 70, () => boxed('AST-A', 200, 70, WHITE));
  place('astb', 216, 496, 200, 70, () => boxed('AST-B', 200, 70, WHITE));
  place('nac', 432, 496, 400, 100, () => text('NAC 500', 400, 100, BLACK, 800));
  // Keep clear of the engines: a broken red ring.
  place('ring', 0, 600, 240, 240, () => {
    ctx.strokeStyle = RED;
    ctx.lineWidth = 12;
    ctx.setLineDash([34, 16]);
    ctx.beginPath(); ctx.arc(120, 120, 108, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  });
  // A lifting point: a triangle and a word.
  place('lift', 256, 600, 170, 120, () => {
    ctx.fillStyle = YELLOW;
    ctx.beginPath(); ctx.moveTo(85, 6); ctx.lineTo(150, 78); ctx.lineTo(20, 78); ctx.fill();
    ctx.save(); ctx.translate(0, 84); text('LIFT', 170, 34, WHITE); ctx.restore();
  });
  place('caution', 256, 730, 560, 82, () => boxed('CAUTION  ION EXHAUST', 560, 82, YELLOW));
  for (let i = 1; i <= 6; i++) place(`c${i}`, 440 + 80 * (i - 1), 600, 72, 58, () => text(`C${i}`, 72, 58, WHITE, 800, 0.05));
  for (let i = 1; i <= 4; i++) place(`e${i}`, 440 + 110 * (i - 1), 664, 100, 58, () => text(`ION ${i}`, 100, 58, WHITE, 800, 0.05));
  // The small print: who built it and when, and a strip of bars for a machine to read.
  place('reg', 0, 850, 800, 60, () => {
    text('DEEPSPACELIVE  ·  KST-2026  ·  14 M SHIELD', 610, 60, WHITE, 500, 0.14);
    ctx.fillStyle = WHITE;
    let x = 630;
    for (const wd of [6, 2, 4, 2, 8, 2, 2, 6, 4, 2, 6, 2, 2, 4, 8, 2, 4]) { ctx.fillRect(x, 8, wd, 44); x += wd + 4; }
  });
  // A riveted cover plate: off-white paint, a little stained, a fastener every hand's breadth round its edge.
  const plate = (w: number, h: number): void => {
    ctx.fillStyle = 'rgb(206,202,194)';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(90,80,66,${0.03 + 0.05 * Math.random()})`;
      ctx.fillRect(Math.random() * w, 0, 6 + Math.random() * 40, h);
    }
    ctx.strokeStyle = 'rgba(40,38,36,0.9)';
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
    const rivet = (x: number, y: number): void => {
      ctx.fillStyle = 'rgba(40,38,36,0.85)';
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(250,246,238,0.9)';
      ctx.beginPath(); ctx.arc(x - 1.5, y - 1.5, 2.2, 0, Math.PI * 2); ctx.fill();
    };
    const nx = Math.round((w - 36) / 40), ny = Math.round((h - 36) / 40);
    for (let i = 0; i <= nx; i++) { rivet(18 + ((w - 36) * i) / nx, 18); rivet(18 + ((w - 36) * i) / nx, h - 18); }
    for (let j = 1; j < ny; j++) { rivet(18, 18 + ((h - 36) * j) / ny); rivet(w - 18, 18 + ((h - 36) * j) / ny); }
  };
  place('panel', 0, 930, 400, 300, () => plate(400, 300));
  place('strip', 0, 1240, 720, 110, () => plate(720, 110));
  // An access hatch: a yellow outline with a latch at each corner.
  place('hatch', 420, 930, 300, 300, () => {
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.roundRect(14, 14, 272, 272, 26); ctx.stroke();
    ctx.fillStyle = 'rgb(120,118,114)';
    for (const [x, y] of [[4, 4], [262, 4], [4, 262], [262, 262]]) ctx.fillRect(x, y, 34, 34);
    ctx.save(); ctx.translate(40, 236); text('ACCESS', 220, 30, YELLOW, 700); ctx.restore();
  });
  // Red stencils, barred above and below.
  const red = (str: string): void => {
    ctx.fillStyle = RED;
    ctx.fillRect(0, 0, 280, 10);
    ctx.fillRect(0, 80, 280, 10);
    ctx.save(); ctx.translate(0, 14); text(str, 280, 62, RED, 800, 0.08); ctx.restore();
  };
  place('red1', 740, 930, 280, 90, () => red('KST-01'));
  place('red2', 740, 1030, 280, 90, () => red('KST-02'));
  place('red3', 740, 1130, 280, 90, () => red('S-BAND'));
  place('red4', 740, 1240, 280, 90, () => red('SERVICE'));
  // A row of vent slots.
  place('vent', 0, 1360, 300, 120, () => {
    ctx.fillStyle = 'rgba(14,14,16,0.92)';
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.roundRect(10 + i * 48, 10, 30, 100, 12); ctx.fill(); }
  });
  return { sheet, marks };
}

const VERT = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aMat;
layout(location = 3) in vec2 aUv;
uniform mat3 uTurn;     // craft axes to the eye's: right, up, towards the eye
uniform vec3 uLens;     // distance of the eye, 1 / (tan * aspect), 1 / tan
out vec3 vPos;
out vec3 vNormal;
flat out float vMat;
out vec2 vUv;
void main() {
  vUv = aUv;
  vPos = aPos;
  vNormal = aNormal;
  vMat = aMat;
  vec3 e = uTurn * aPos;
  float w = uLens.x - e.z;
  float near = 2.0, far = uLens.x + 40.0;
  gl_Position = vec4(e.x * uLens.y, e.y * uLens.z, (w * (far + near) - 2.0 * far * near) / (far - near), w);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNormal;
flat in float vMat;
in vec2 vUv;
uniform sampler2D uMarks;    // the sheet of markings
uniform float uCraft;        // 1 or 2: which craft this is
uniform float uTime;         // seconds, for the films' slow breathing
uniform vec3 uEyePos;   // where the eye is, in the craft's axes
uniform float uLine;    // > 0: a thin part, drawn in this shade
uniform float uStar;    // > 0: the light is a star, a point on the cameras' line of sight; this is its glint's half-width
// In the ring (x > 0): the craft's distance from the ring's axis, Mm; the ring's radius squared less that squared,
// Mm² (below zero outside the ring, where no floor shows); the floor's half-width, and where across it the craft is.
uniform vec4 uRing;
// In the ring: the star's light on the craft (0 in a shade's shadow, 1 in full day); where the craft stands
// against the shades' pattern, radians; and the faint light from all round (the lit arch by night, starlight
// outside), all in the picture's units.
uniform vec3 uRingLight;
// How much the picture has opened up for the dark: the light the craft is lit by is scaled up by it here, before
// it is stored, since in the ring's shadow it is far too faint for the half floats it is stored in. The craft's own
// lamps and engines are not: they are drawn as they are at the hole, or opened up that far they would blind.
uniform float uOpen;
out vec4 o;

const float BALL_R = ${BALL.r.toFixed(3)};
const float TABLE_F = ${TABLE_AT.f.toFixed(3)};
const float TABLE_R = ${TABLE_AT.r.toFixed(3)};
// The way to the hole and the way up, as the craft sees them (it leans towards the hole).
const vec3 AHEAD = vec3(${Math.sin(TILT).toFixed(4)}, ${Math.cos(TILT).toFixed(4)}, 0.0);
const vec3 UP = vec3(${(-Math.cos(TILT)).toFixed(4)}, ${Math.sin(TILT).toFixed(4)}, 0.0);
// A direction given as (ahead, to the right, up), in the craft's axes; and the other way about.
vec3 craftDir(vec3 w) { return w.x * AHEAD + w.y * vec3(0.0, 0.0, 1.0) + w.z * UP; }
vec3 worldDir(vec3 d) { return vec3(dot(d, AHEAD), d.z, dot(d, UP)); }

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 noise3(vec3 p) { return vec3(noise(p + 11.0), noise(p + 37.0), noise(p + 71.0)) - 0.5; }
// Where the lines of a grid of the given pitch fall, as 1 on a line. A line finer than a pixel is drawn fainter, not wider.
float grid(vec2 p, float pitch, float width) {
  vec2 d = abs(fract(p / pitch + 0.5) - 0.5) * pitch;
  float soft = max(fwidth(p.x), fwidth(p.y)) * 1.5;
  return (1.0 - smoothstep(width, width + soft, min(d.x, d.y))) * min(1.0, 2.0 * width / (width + soft));
}

// How much of a pattern to keep, given its wavelength and how much surface one pixel covers: all of it while a
// wave spans four pixels, none once it is down to one. A pattern finer than the pixels cannot be drawn, only
// mis-drawn as stripes and shimmer; what belongs there is its average.
float keep(float wavelength, float px) { return clamp(wavelength / (3.0 * px) - 0.33, 0.0, 1.0); }

// How much of the light from one direction reaches a point: none, if the craft's own body is in the way.
// 'open': the point is down on the table, inside the cap's edge, and sees only the sky above that edge.
float reach(vec3 from, vec3 dir, bool open) {
  if (open) return smoothstep(0.05, 0.2, -dir.x);
  float b = dot(from, dir), c = dot(from, from) - BALL_R * BALL_R;
  if (c <= 0.0) return b > 0.0 ? 1.0 : 0.0;
  return b < 0.0 && b * b > c ? 0.0 : 1.0;
}

// What the craft sees in a direction: the disk's floor below, hotter and brighter ahead; the hole's arc over the
// horizon in front; black above. 'blur' widens everything, as a rough surface would.
// The star's light, blue-white: what a surface squarely under it gathers, in the picture's units once the
// picture is exposed for the craft and not for the star.
const vec3 STARLIGHT = vec3(0.62, 0.76, 1.0) * 3.0;

// --- In the ring. The craft is exposed as the floor is: the star's light is what a white floor under it sends
// back, so a white part of the craft in sunlight is as bright as a cloud top.
const vec3 SUNLIGHT = vec3(1.0);
// The floor, seen from tens of thousands of kilometres: cloud over sea and land, and the air's blue over both.
const vec3 CLOUD = vec3(0.70, 0.74, 0.82);
const vec3 UNDER_CLOUD = vec3(0.11, 0.17, 0.25);
// How much of the star gets past the shades at angle 'phi' round the ring, colour by colour: as ring.frag.glsl's
// daylight(), without the star's own width, which is too small to tell from out here.
vec3 dayAt(float phi) {
  const float PITCH = 6.2831853 / ${SHADES.count.toFixed(1)};
  float along = fract(phi / PITCH);
  float edge = (along < 0.5 ? -min(along, 0.5 - along) : min(along - 0.5, 1.0 - along)) * PITCH;
  float through = smoothstep(-${FEATHER.toFixed(4)} * PITCH, 0.0, edge);
  return pow(vec3(through), vec3(0.5, 1.6, 4.0));
}
// What the craft sees in the ring: the floor below out to the rims, daylit where no shade stands over it and
// mottled with weather; the arch it curves up into, a thin band across the black that passes behind the star;
// the star; and the faint light from all round.
// The faint light from all round, coloured: by night the arch's, bluish; outside, the ring's back, lit mostly by
// the blue flames of its engines.
vec3 around() {
  return uRingLight.z * (uRing.y > 0.0 ? vec3(0.79, 1.0, 1.29) : vec3(0.55, 0.75, 1.0));
}
vec3 ringSky(vec3 dCraft, float blur) {
  vec3 col = around() * 0.5;
  float wide = uStar + 0.9 * blur;
  float disc = smoothstep(cos(wide * 1.15), cos(wide * 0.85), dot(dCraft, AHEAD));
  col += SUNLIGHT * uRingLight.x * 0.12 * disc / (wide * wide);
  if (uRing.y <= 0.0) return col;
  // Where the line of sight meets the ring: 'c' is how much it heads out from the star, towards the floor under
  // the craft; past the horizon it heads across the ring to the far side, which is the arch.
  float c = -dot(dCraft, AHEAD);
  float across = dot(dCraft, UP);
  float along = dCraft.z;
  float r = uRing.x, k = uRing.y;
  float t = k / max(r * c + sqrt(r * r * c * c + (c * c + along * along) * k), 1e-4);
  // Across the floor, from its middle line, where the line of sight lands; and how wide the floor is to the eye
  // there, so that far off, where it is a hairline, a rough surface spreads it wider and dimmer.
  float y = uRing.w - t * across;
  float half_ = uRing.z / t;
  float shown = max(half_, 0.004 + 0.45 * blur);
  float onFloor = smoothstep(shown * 1.15, shown * 0.85, abs(y) / t) * min(1.0, half_ / shown);
  // Day or night there: the shades' pattern, as far round the ring as the line of sight has gone.
  vec3 day = dayAt(uRingLight.y + atan(t * along, r + t * c));
  // Weather near enough to see: storms and clear sky some hundreds of kilometres across. Further off it is a mean.
  float near = (1.0 - blur) * smoothstep(1500.0, 60.0, t);
  vec2 at = vec2(t * along, y);
  float cloud = mix(0.5, smoothstep(0.3, 0.7, noise(vec3(at * 0.012, 1.7)) * 0.65 + noise(vec3(at * 0.05, 4.1)) * 0.35), near);
  // (By night the floor is still lit faintly, by the lit stretches of the arch.)
  return col + mix(UNDER_CLOUD, CLOUD, cloud) * (day + around()) * onFloor;
}

vec3 sky(vec3 dCraft, float blur) {
  if (uRing.x > 0.0) return ringSky(dCraft, blur);
  if (uStar > 0.0) {
    // One point and nothing else. A surface spreads it by its own roughness, and what it spreads is as much dimmer.
    float wide = uStar + 0.9 * blur;
    float disc = smoothstep(cos(wide * 1.15), cos(wide * 0.85), dot(dCraft, AHEAD));
    return STARLIGHT * 0.043 * disc / (wide * wide);
  }
  vec3 d = worldDir(dCraft);
  float floorLight = smoothstep(0.06 + 0.5 * blur, -0.10 - 0.5 * blur, d.z);
  float ahead = smoothstep(-0.7, 0.95, d.x);
  vec3 gas = mix(vec3(1.0, 0.60, 0.30) * 0.14, vec3(1.0, 0.80, 0.56) * 1.25, ahead * ahead);
  // Streaks in the floor, so a mirror shows something to mirror.
  gas *= 0.8 + 0.4 * noise(vec3(d.xy * 9.0 / max(0.15, -d.z), 3.0)) * (1.0 - blur);
  float arc = smoothstep(0.80 - 0.3 * blur, 0.97, d.x) * smoothstep(0.50 + 0.4 * blur, 0.10, abs(d.z - 0.16));
  return gas * floorLight + vec3(1.0, 0.86, 0.66) * 1.5 * arc;
}

// How bright a highlight a surface of given roughness throws back from a small bright source (GGX).
float highlight(vec3 n, vec3 h, float rough) {
  float a = max(rough * rough, 0.0025);
  float d = max(dot(n, h), 0.0);
  float k = d * d * (a * a - 1.0) + 1.0;
  return a * a / (3.14159 * k * k);
}

// The hottest gas, hard by the hole: a small, very bright patch ahead and below. It is what throws glints.
const vec3 HOT = vec3(0.875, 0.0, -0.485);

// The directions the light is gathered from, and how much of the disk each stands for.
const vec3 FROM[12] = vec3[12](
  vec3(0.75, 0.0, -0.66), vec3(0.58, 0.48, -0.66), vec3(0.58, -0.48, -0.66),
  vec3(0.93, 0.33, -0.16), vec3(0.93, -0.33, -0.16), vec3(0.95, 0.0, 0.31),
  vec3(0.15, 0.62, -0.77), vec3(0.15, -0.62, -0.77), vec3(0.18, 0.0, -0.98),
  vec3(-0.45, 0.45, -0.77), vec3(-0.45, -0.45, -0.77), vec3(0.25, 0.0, -0.4));
const float SHARE[12] = float[12](1.5, 1.1, 1.1, 0.9, 0.9, 0.7, 0.7, 0.7, 0.9, 0.5, 0.5, 0.0);
// In the ring the floor is the other way, away from the star: straight down at it, and in two rings round that.
const vec3 RING_FROM[9] = vec3[9](
  vec3(-1.0, 0.0, 0.0),
  vec3(-0.707, 0.707, 0.0), vec3(-0.707, -0.707, 0.0), vec3(-0.707, 0.0, 0.707), vec3(-0.707, 0.0, -0.707),
  vec3(-0.26, 0.68, 0.68), vec3(-0.26, -0.68, 0.68), vec3(-0.26, 0.68, -0.68), vec3(-0.26, -0.68, -0.68));
const float RING_SHARE[9] = float[9](1.0, 1.0, 1.0, 1.0, 1.0, 1.2, 1.2, 1.2, 1.2);

void main() {
  const vec3 WARM = vec3(1.0, 0.72, 0.44);
  if (uLine > 0.0) {
    // Wires and rails: too thin to shade. They catch the light where the sheet does not stand in its way.
    float lit = 0.25 + 0.75 * reach(vPos, craftDir(FROM[0]), true);
    if (uRing.x > 0.0) {
      vec3 l = SUNLIGHT * uRingLight.x * reach(vPos, AHEAD, false) + 0.5 * ringSky(-AHEAD, 0.9) + around();
      o = vec4(l * 0.3 * uLine * uOpen, 1.0);
      return;
    }
    if (uStar > 0.0) { o = vec4(STARLIGHT * 0.3 * uLine * reach(vPos, AHEAD, false), 1.0); return; }
    o = vec4(WARM * vec3(0.55, 0.52, 0.5) * uLine * lit * 0.5, 1.0);
    return;
  }
  int mat = int(vMat + 0.5);
  vec3 g = normalize(vNormal);       // the surface as built
  vec3 n = g;                         // and as its texture tilts it
  vec3 p = vPos;
  vec3 eye = normalize(uEyePos - p);
  // How much surface this pixel covers: far more when the surface is seen edge-on.
  float span = length(fwidth(p));
  vec3 paint = vec3(0.5);             // what it scatters
  vec3 mirror = vec3(0.04);           // what it reflects head-on
  float rough = 0.5;
  vec3 glow = vec3(0.0);
  float shade = 1.0;                  // dirt and seams: darkens everything
  float cover = 1.0;                  // a marking covers only where it is printed

  if (mat == 0) {
    // Insulation blanket: gold film, crinkled all over, stitched down in squares that pillow between the stitches.
    float t = dot(p.yz, vec2(-g.z, g.y));                     // across the face it lies on
    vec2 q = abs(g.x) > 0.5 ? p.yz : vec2(p.x, t);
    vec2 cell = q / 0.62;
    vec2 w = fract(cell + 0.5) - 0.5;
    vec3 across = abs(g.x) > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 along = normalize(cross(g, across));
    // Pillowing: the film stands highest in the middle of a square.
    n += 0.5 * (across * sin(6.2832 * w.x) + along * sin(6.2832 * w.y)) * 0.35 * keep(0.62, span);
    n += 0.10 * noise3(p * 9.0) * keep(0.11, span) + 0.16 * noise3(p * 34.0) * keep(0.03, span) + 0.10 * noise3(p * 95.0) * keep(0.0105, span);
    n = normalize(n);
    float seam = grid(q, 0.62, 0.010);
    float button = 1.0 - smoothstep(0.018, 0.03, length(fract(cell) - 0.5) * 0.62);
    paint = vec3(0.10, 0.065, 0.02);
    mirror = vec3(0.95, 0.66, 0.26);
    rough = 0.52;
    shade = 1.0 - 0.6 * seam - 0.5 * button;
    shade *= 0.9 + 0.1 * noise(p * 2.3);
  } else if (mat == 25) {
    // One mirror tile of the ball: flat, pale gold, a dark joint round it. No two lie quite true, so each shows
    // its own piece of the disk. From far off the tiles are finer than the pixels, and the ball is just round.
    float chance = (vMat - 25.0) / 0.4;
    vec2 c = vUv, fw = fwidth(vUv) * 1.5;
    float seam = max(smoothstep(0.96 - fw.x, 0.96, abs(c.x)), smoothstep(0.96 - fw.y, 0.96, abs(c.y))) * keep(0.31, span);
    vec3 roundN = normalize(p);
    vec3 e1 = normalize(cross(roundN, vec3(1.0, 0.0, 0.0))), e2 = cross(roundN, e1);
    float flat_ = keep(0.31, span);
    n = normalize(mix(roundN, g, flat_) + (e1 * cos(chance * 44.0) + e2 * sin(chance * 44.0)) * 0.012 * flat_);
    paint = vec3(0.02, 0.015, 0.008);
    mirror = vec3(0.96, 0.80, 0.52) * (0.9 + 0.2 * (chance - 0.5));
    rough = 0.07 + 0.05 * chance;
    shade = 1.0 - 0.7 * seam;
  } else if (mat == 2) {
    // The antenna: amber film on a stiff back, carrying a field of small copper squares, each with its feed line.
    vec2 c = vUv;
    float px = max(length(dFdx(c)), length(dFdy(c)));
    vec2 gcell = abs(fract(c / 0.2 + 0.5) - 0.5);
    float soft = px * 6.0;
    float pad = 1.0 - smoothstep(0.27, 0.27 + soft, max(gcell.x, gcell.y));
    float feed = (1.0 - smoothstep(0.02, 0.02 + soft, gcell.x)) * step(0.27, gcell.y);
    float copper = max(pad, feed * 0.8) * keep(0.2, span * 0.6);
    paint = mix(vec3(0.11, 0.065, 0.022), vec3(0.03, 0.018, 0.008), copper);
    mirror = mix(vec3(0.06), vec3(0.85, 0.50, 0.30), copper);
    rough = mix(0.22, 0.34, copper);
    n = normalize(n + 0.05 * noise3(p * 4.0));
  } else if (mat == 24) {
    // The ribs: carbon, nearly black, with a dull sheen along their length.
    paint = vec3(0.012);
    mirror = vec3(0.045) * (0.8 + 0.4 * noise(p * 8.0));
    rough = 0.42;
  } else if (mat == 3 || mat == 15 || mat == 16) {
    // Bare machined metal, brushed along the craft, a little stained.
    n = normalize(n + 0.05 * keep(0.011, span) * noise3(vec3(p.x * 3.0, p.yz * 90.0)));
    paint = vec3(0.05);
    // Titanium, left dull: nothing on the craft should shine back at its own cameras.
    mirror = vec3(0.36, 0.36, 0.38) * (0.85 + 0.3 * noise(p * 5.0));
    rough = 0.46;
    float across = dot(p.yz, vec2(-g.z, g.y));
    if (mat != 3) {
      // Rows of small round fastener heads, each catching the light on one side.
      vec2 st = mat == 15 ? vec2(p.x, across) : vec2(across, p.x);
      vec2 cellp = vec2(fract(st.x / 0.14) - 0.5, fract(st.y / 0.04) - 0.5) * vec2(0.14, 0.04);
      float px = max(fwidth(st.x), fwidth(st.y));
      float head = (1.0 - smoothstep(0.007, 0.007 + px, length(cellp))) * min(1.0, 0.014 / (0.007 + px));
      shade = 1.0 - 0.45 * head;
      n = normalize(n + vec3(cellp.x, 0.0, cellp.y).xzy * 40.0 * head * (mat == 15 ? 1.0 : 0.0));
    }
  } else if (mat == 4) {
    // Radiator: white paint over slats, each tilted like a louvre.
    // Seen from far off or edge-on the slats are finer than the pixels: then the panel is just their average.
    // (The slats run across the wing, whichever way the wing points: measured out from the craft's axis.)
    float s = fract(length(p.yz) / 0.075);
    float slats = keep(0.075, span);
    n = normalize(n + vec3(0.0, normalize(p.yz)) * 0.55 * (s - 0.5) * slats);
    paint = vec3(0.62, 0.63, 0.64);
    shade = mix(0.86, 0.55 + 0.45 * smoothstep(0.0, 0.25, s) * (1.0 - smoothstep(0.92, 1.0, s)), slats);
    rough = 0.6;
  } else if (mat == 5) {
    paint = vec3(0.004);
    mirror = vec3(0.02);
    rough = 0.8;
  } else if (mat == 6) {
    // Coated glass: black, and violet where it turns away. Through it, faintly, the steps of the barrel behind
    // and the dark of the stop at the middle.
    float rr = length(p.yz);
    float deep = g.x > 0.3 && rr < 0.95 ? 1.0 : 0.0;
    paint = vec3(0.002) + deep * vec3(0.012, 0.011, 0.014) * (smoothstep(0.03, 0.0, abs(rr - 0.60)) + smoothstep(0.03, 0.0, abs(rr - 0.78)) + 0.6 * smoothstep(0.02, 0.0, abs(rr - 0.34)));
    mirror = mix(vec3(0.03, 0.028, 0.055), vec3(0.45, 0.25, 0.75), pow(1.0 - max(dot(n, eye), 0.0), 3.0));
    rough = 0.02;
  } else if (mat == 20) {
    // Black-anodised metal: nearly nothing comes back from it but a dull sheen, and the marks of the lathe.
    float rr = length(p.yz);
    paint = vec3(0.004);
    mirror = vec3(0.028) * (0.8 + 0.4 * noise(vec3(rr * 160.0, p.x * 3.0, 1.0)) * keep(0.012, span));
    rough = 0.38;
    if (g.x > 0.9 && rr > 1.19) {
      // The bulkhead's bolt circle.
      float a = atan(p.z, p.y);
      vec2 d = vec2((fract(a / 0.5236) - 0.5) * 0.5236 * 1.255, rr - 1.255);
      float head = (1.0 - smoothstep(0.016, 0.022, length(d))) * keep(0.04, span);
      mirror += vec3(0.25) * head;
    }
  } else if (mat == 7) {
    paint = vec3(0.004);
    mirror = vec3(0.02);
    // An ion engine's throat: xenon's blue, faint across the grid and fierce at its middle, where the beam is
    // densest: looked at straight down the bell, it is bright enough to flare the lens.
    glow = vec3(0.25, 0.55, 1.0) * 2.0;
  } else if (mat == 10) {
    // A telescope mirror: as near a perfect mirror as can be made.
    paint = vec3(0.0);
    mirror = vec3(0.93, 0.93, 0.95);
    rough = 0.01;
  } else if (mat == 11) {
    // White paint, gone a little cream, with the scuffs of handling.
    paint = vec3(0.56, 0.55, 0.53) * (0.9 + 0.15 * noise(p * 6.0));
    mirror = vec3(0.04);
    rough = 0.45;
  } else if (mat == 23) {
    // The middle of an ion engine's beam: fierce enough, looked at straight down the bell, to flare the lens.
    paint = vec3(0.0);
    mirror = vec3(0.0);
    glow = vec3(0.25, 0.55, 1.0) * 60.0;
  } else if (mat == 22) {
    // A heat-rejecting window: gold, a mirror to almost everything.
    paint = vec3(0.0);
    mirror = vec3(0.98, 0.76, 0.36);
    rough = 0.03;
  } else if (mat == 17) {
    // Copper pipe: bright where it is new, browner where it has been hot.
    paint = vec3(0.02, 0.01, 0.006);
    mirror = mix(vec3(0.96, 0.58, 0.40), vec3(0.55, 0.30, 0.20), smoothstep(0.35, 0.75, noise(p * 9.0)));
    rough = 0.2;
    n = normalize(n + 0.03 * keep(0.02, span) * noise3(p * 50.0));
  } else if (mat == 18) {
    // Tiles: white ceramic with a glaze, laid in a grid with dark joints, no two quite the same white.
    float t = dot(p.yz, vec2(-g.z, g.y));
    vec2 q = abs(g.x) > 0.5 ? p.yz : vec2(p.x, t);
    vec2 tile = floor(q / 0.21);
    float joint = grid(q, 0.21, 0.004);
    paint = vec3(0.60, 0.59, 0.57) * (0.86 + 0.14 * hash(tile)) * (0.92 + 0.08 * noise(p * 14.0));
    // Each tile's edge is rounded over: the surface turns away a little as it nears a joint.
    vec2 edge = (fract(q / 0.21) - 0.5) * 2.0;
    vec2 turnAway = sign(edge) * smoothstep(0.8, 1.0, abs(edge)) * 0.5 * keep(0.04, span);
    vec3 acrossT = abs(g.x) > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    n = normalize(n + acrossT * turnAway.x + normalize(cross(g, acrossT)) * turnAway.y);
    mirror = vec3(0.05);
    rough = 0.16 + 0.1 * hash(tile + 5.0);
    shade = 1.0 - 0.8 * joint;
    n = normalize(n + 0.02 * keep(0.21, span) * (vec3(hash(tile + 1.0), hash(tile + 2.0), hash(tile + 3.0)) - 0.5));
  } else if (mat == 19) {
    // The strobe: a clear dome, and two flashes a twentieth of a second long, a fifth of a second apart, every
    // two and a half seconds. Bright enough that the lens flares on it, as it does on the hole's ring.
    paint = vec3(0.02);
    mirror = vec3(0.05);
    rough = 0.1;
    float t = mod(uTime, 2.5);
    glow = vec3(1.0, 0.96, 0.9) * 260.0 * (step(t, 0.05) + step(0.2, t) * step(t, 0.25));
  } else if (mat >= 12 && mat <= 14) {
    // A marking: stencilled paint, a little worn.
    if ((mat == 13 && uCraft > 1.5) || (mat == 14 && uCraft < 1.5)) discard;
    vec4 ink = texture(uMarks, vUv);
    cover = ink.a * (0.82 + 0.18 * smoothstep(0.25, 0.6, noise(p * 22.0)));
    if (cover < 0.02) discard;
    paint = pow(ink.rgb, vec3(2.2)) * 0.8;
    mirror = vec3(0.035);
    rough = 0.5;
  } else {
    // An engine bell: dark metal, turned blue-brown by heat towards its lip.
    float heat = smoothstep(0.35, 0.75, noise(p * 5.0));
    paint = vec3(0.02);
    mirror = mix(vec3(0.42, 0.40, 0.40), vec3(0.34, 0.26, 0.30), heat) * (0.8 + 0.4 * noise(p * 30.0));
    rough = 0.3;
    n = normalize(n + 0.04 * keep(0.017, span) * noise3(p * 60.0));
  }

  // Down on the table, inside the cap's edge?
  bool inWell = p.x < TABLE_F + 0.19 && length(p.yz) < TABLE_R;
  vec3 from = p + g * 0.03;
  // What is scattered: the light from every direction that can reach this point.
  vec3 lit = vec3(0.0);
  float open = 0.0;
  vec3 sunWay = AHEAD;
  if (uRing.x > 0.0) {
    // In the ring the star is not the only light. The floor under the craft fills most of the sky on the side
    // away from it, and sends back a third or more of the daylight that falls on it: the side of the craft that
    // looks down at the floor is lit by it, blue and white, as the Moon's night side is by the Earth.
    for (int i = 0; i < 9; i++) {
      vec3 way = craftDir(RING_FROM[i]);
      float see = reach(from, way, inWell);
      lit += ringSky(way, 0.6) * RING_SHARE[i] * max(dot(n, way), 0.0) * see;
      open += RING_SHARE[i] * see;
    }
    // (Scaled so that a part facing straight down, with nothing in its way, gathers the floor's own brightness.)
    lit /= 5.076;
    open *= 9.5 / 9.8;
    float see = inWell ? 0.0 : reach(from, sunWay, false);
    lit += SUNLIGHT * uRingLight.x * max(dot(n, sunWay), 0.0) * see + around() * (0.4 + 0.6 * open / 9.5);
  } else {
    for (int i = 0; i < 11; i++) {
      vec3 way = craftDir(FROM[i]);
      float see = reach(from, way, inWell);
      lit += sky(way, 0.6) * SHARE[i] * max(dot(n, way), 0.0) * see;
      open += SHARE[i] * see;
    }
    lit *= 0.42;
    // Under a star there is one direction to gather from, and no second light to soften what it leaves dark.
    if (uStar > 0.0) {
      float see = inWell ? 0.0 : reach(from, sunWay, false);
      lit = STARLIGHT * max(dot(n, sunWay), 0.0) * see;
      open = 9.5;
    }
  }

  // What is mirrored: the disk, where the mirror's line of sight is clear. A rough surface mirrors a blur of it.
  vec3 r = reflect(-eye, n);
  // Where the craft itself is in the way, the mirror shows the craft: dimmer than the disk, not black.
  // (On the mirror the craft's own outline is traced along the plate's lie, not each tile's tilt: a clean edge.)
  vec3 rBlock = mat == 21 ? reflect(-eye, g) : r;
  float clear = mix(0.3, 1.0, reach(from, rBlock, inWell)) * smoothstep(-0.25, 0.1, dot(r, g));
  float glance = pow(1.0 - max(dot(n, eye), 0.0), 5.0);
  vec3 fres = mirror + (1.0 - mirror) * glance * (1.0 - rough);
  vec3 shine = sky(r, rough) * fres * clear;
  // A rough mirror also catches a little of everything in front of it.
  shine += mirror * rough * lit * 0.5;
  if (mat == 6 && g.x > 0.3) {
    // A lens is several pieces of glass: the next surface in curves the other way and wears a different coating,
    // so the same disk shows again in it, smaller, upside down and green.
    vec3 back = normalize(vec3(n.x, -n.yz * 0.7));
    vec3 r2 = reflect(-eye, back);
    shine += sky(r2, 0.03) * mix(vec3(0.006, 0.022, 0.012), vec3(0.03, 0.012, 0.035), smoothstep(0.2, 0.9, length(p.yz))) * reach(from, r2, inWell);
  }
  // And the glint of the hottest gas: small, hard, and far brighter than anything else on the craft.
  vec3 hotWay = uStar > 0.0 ? sunWay : craftDir(HOT);
  float hot = (uStar > 0.0 && inWell ? 0.0 : reach(from, hotWay, inWell)) * max(dot(n, hotWay), 0.0);
  vec3 hotLight = uRing.x > 0.0 ? SUNLIGHT * uRingLight.x * 2.0 : uStar > 0.0 ? STARLIGHT : vec3(1.0, 0.84, 0.62);
  shine += hotLight * fres * hot * highlight(n, normalize(hotWay + eye), rough) * 0.5;

  vec3 col = (paint * lit + shine) * shade * uOpen + glow;
  // Corners gather less: a touch darker wherever most of the disk is hidden.
  col *= 0.75 + 0.25 * open / 9.5;
  // Light, not yet a picture: the lens and the film come after.
  o = vec4(col * cover, cover);
}`;

// Laying the craft into the picture: the picture shows through wherever the craft is not.
const LAY_VERT = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;
const LAY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uCraft;
uniform float uGain;
uniform mat3 uTurn;     // craft axes to the eye's: right, up, towards the eye
uniform vec3 uLens;     // distance of the eye, 1 / (tan * aspect), 1 / tan
uniform vec2 uTrack;    // the line of the craft's orbit: how bright to draw it (0 leaves it out), and radians per pixel
out vec4 o;

// The craft's orbit, drawn in: not a thing that is there, but the line the craft is following. An orbit is so
// much wider than anything in this view that, as far as it can be followed, it is a straight line through the
// craft along the axis its engines lie on. It fades out with distance, and it is hidden only where the ball
// really stands in front of it: it goes in at one side and comes out at the other.
// (The rest of the circle is not drawn. From a seat on the circle it lies edge-on across the sky, and the
// straight part runs into it at a corner, which reads as a mistake.)
float orbitLine() {
  vec2 at = vUv * 2.0 - 1.0;
  vec3 rd = normalize(vec3(at.x / uLens.y, at.y / uLens.z, -1.0));
  vec3 craft = vec3(0.0, 0.0, -uLens.x);
  vec3 track = uTurn * vec3(0.0, 0.0, 1.0);
  float b = dot(rd, track);
  float along = (dot(craft, rd) * b - dot(craft, track)) / max(1.0 - b * b, 1e-5);
  float ahead = dot(craft + along * track, rd);
  if (ahead <= 0.0) return 0.0;
  // Where this pixel's ray meets the ball, if it does: the line shows only if it is nearer than that.
  float mid = dot(craft, rd);
  float inside = mid * mid - dot(craft, craft) + ${(BALL.belt.r + 0.02).toFixed(2)} * ${(BALL.belt.r + 0.02).toFixed(2)};
  if (inside > 0.0 && mid - sqrt(inside) < ahead) return 0.0;
  float miss = length(craft + along * track - ahead * rd) / ahead / uTrack.y;
  return smoothstep(1.3, 0.3, miss) * exp(-abs(along) / 220.0);
}

void main() {
  vec4 c = texture(uCraft, vUv);
  vec3 col = texture(uScene, vUv).rgb * (1.0 - c.a) + c.rgb * uGain;
  if (uTrack.x > 0.0) col += vec3(0.93, 0.66, 0.42) * uTrack.x * orbitLine();
  o = vec4(col, 1.0);
}`;

export interface CraftPose {
  /** The craft's axes written in the eye's (right, up, towards the eye), column by column. */
  turn: Float32Array;
  /** Where the eye is, in the craft's axes, and how far off, in metres. */
  eye: [number, number, number];
  metres: number;
  /** The picture's own lens: tan of half its height. */
  tanFov: number;
  /** Which craft it is: 1 or 2. */
  craft: number;
  /** Seconds on the wall clock: the films move a little. */
  time: number;
  /**
   * Set where the only light is a star: a point on the cameras' line of sight, and a black
   * sky all round. The half-width of its glint in the craft's smoothest mirror, in radians. Left out, the light is the disk's.
   */
  star?: number;
  /** How bright to draw the line of the craft's orbit through it. Left out, no line is drawn. */
  track?: number;
  /**
   * Set in the ring, where the star is not the only light: the floor, the arch and the star as the craft sees them
   * (see `uRing` and `uRingLight` in the shader). Distances in megametres.
   */
  ring?: { rho: number; k: number; halfWidth: number; axial: number; sun: number; shade: number; ambient: number };
  /** How far the picture has opened up for the dark (the gain is that much higher): the craft's own lamps are not. */
  open?: number;
}

export interface CraftLayer {
  /**
   * Draws the craft and lays it over `scene`, writing the result to `out`. The craft goes in as light, in the
   * picture's own units, before the lens and the film: so the picture's bloom spills over its edges, its
   * streaks cross it, and its grain, fringes and film curve fall on both alike. `gain` scales the craft's
   * light to the picture's exposure.
   */
  lay(pose: CraftPose, scene: { tex: WebGLTexture; w: number; h: number }, out: { fbo: WebGLFramebuffer; w: number; h: number }, gain: number): void;
  dispose(): void;
}

/**
 * The solid craft, drawn inside the picture's own WebGL context. `format` is the picture's HDR format; `second`
 * is the number the second craft wears, for a system whose craft is not SLV-2.
 */
export function createCraftLayer(gl: WebGL2RenderingContext, format: number, second = 'SLV-02'): CraftLayer {
  const made: { programs: WebGLProgram[]; buffers: WebGLBuffer[]; textures: WebGLTexture[]; arrays: WebGLVertexArrayObject[] } = { programs: [], buffers: [], textures: [], arrays: [] };
  const compile = (type: number, src: string): WebGLShader => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'craft shader failed');
    return sh;
  };
  const link = (vert: string, frag: string): WebGLProgram => {
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'craft program failed');
    made.programs.push(p);
    return p;
  };
  const prog = link(VERT, FRAG);
  const layProg = link(LAY_VERT, LAY_FRAG);
  const loc = (p: WebGLProgram, name: string): WebGLUniformLocation | null => gl.getUniformLocation(p, name);
  const uTurn = loc(prog, 'uTurn'), uLens = loc(prog, 'uLens'), uEyePos = loc(prog, 'uEyePos'), uLine = loc(prog, 'uLine'), uCraft = loc(prog, 'uCraft');

  const buffer = (data: Float32Array): void => {
    const b = gl.createBuffer()!;
    made.buffers.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  };
  const array = (): WebGLVertexArrayObject => {
    const v = gl.createVertexArray()!;
    made.arrays.push(v);
    gl.bindVertexArray(v);
    return v;
  };
  const texture = (source: TexImageSource, smooth: boolean): WebGLTexture => {
    const t = gl.createTexture()!;
    made.textures.push(t);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (smooth) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };

  const { sheet, marks } = markings(second);
  const mesh = build(marks);
  const layout = (): void => {
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 36, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 36, 28);
  };
  const solid = array();
  buffer(mesh.tris);
  layout();
  const stuck = array();
  buffer(mesh.decals);
  layout();
  const thin = array();
  buffer(mesh.lines);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 16, 12);
  const empty = array();
  gl.bindVertexArray(null);

  const marksTex = texture(sheet, true);

  // Where the craft is drawn: smoothed four times over, then resolved to a texture the picture can read.
  let stage: { w: number; h: number; msaa: WebGLFramebuffer; colour: WebGLRenderbuffer; depth: WebGLRenderbuffer; flat: WebGLFramebuffer; tex: WebGLTexture } | null = null;
  const dropStage = (): void => {
    if (!stage) return;
    gl.deleteFramebuffer(stage.msaa);
    gl.deleteFramebuffer(stage.flat);
    gl.deleteRenderbuffer(stage.colour);
    gl.deleteRenderbuffer(stage.depth);
    gl.deleteTexture(stage.tex);
    stage = null;
  };
  const setStage = (w: number, h: number): void => {
    dropStage();
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
    const colour = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, colour);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    const msaa = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const flat = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, flat);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    stage = { w, h, msaa, colour, depth, flat, tex };
  };

  return {
    lay: (pose, scene, out, gain) => {
      const { w, h } = scene;
      if (!stage || stage.w !== w || stage.h !== h) setStage(w, h);
      const st = stage!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, st.msaa);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(prog);
      for (const [unit, tex, name] of [[2, marksTex, 'uMarks']] as const) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(loc(prog, name), unit);
      }
      gl.uniformMatrix3fv(uTurn, false, pose.turn);
      gl.uniform3f(uLens, pose.metres, 1 / (pose.tanFov * (w / h)), 1 / pose.tanFov);
      gl.uniform3f(uEyePos, pose.eye[0], pose.eye[1], pose.eye[2]);
      gl.uniform1f(uCraft, pose.craft);
      gl.uniform1f(loc(prog, 'uTime'), pose.time);
      gl.uniform1f(loc(prog, 'uStar'), pose.star ?? 0);
      const ring = pose.ring;
      gl.uniform4f(loc(prog, 'uRing'), ring ? ring.rho : 0, ring?.k ?? 0, ring?.halfWidth ?? 0, ring?.axial ?? 0);
      gl.uniform3f(loc(prog, 'uRingLight'), ring?.sun ?? 0, ring?.shade ?? 0, ring?.ambient ?? 0);
      gl.uniform1f(loc(prog, 'uOpen'), pose.open ?? 1);
      gl.uniform1f(uLine, 0);
      gl.bindVertexArray(solid);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.tris.length / 9);
      // Markings go on over what they are painted on.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.bindVertexArray(stuck);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.decals.length / 9);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.uniform1f(uLine, 1);
      gl.bindVertexArray(thin);
      gl.drawArrays(gl.LINES, 0, mesh.lines.length / 4);
      gl.disable(gl.DEPTH_TEST);

      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, st.msaa);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, st.flat);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
      gl.viewport(0, 0, out.w, out.h);
      gl.useProgram(layProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.uniform1i(loc(layProg, 'uScene'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, st.tex);
      gl.uniform1i(loc(layProg, 'uCraft'), 1);
      gl.uniform1f(loc(layProg, 'uGain'), gain);
      gl.uniformMatrix3fv(loc(layProg, 'uTurn'), false, pose.turn);
      gl.uniform3f(loc(layProg, 'uLens'), pose.metres, 1 / (pose.tanFov * (w / h)), 1 / pose.tanFov);
      gl.uniform2f(loc(layProg, 'uTrack'), pose.track ?? 0, (2 * pose.tanFov) / h);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
    dispose: () => {
      dropStage();
      made.programs.forEach((p) => gl.deleteProgram(p));
      made.buffers.forEach((b) => gl.deleteBuffer(b));
      made.textures.forEach((t) => gl.deleteTexture(t));
      made.arrays.forEach((v) => gl.deleteVertexArray(v));
    },
  };
}
