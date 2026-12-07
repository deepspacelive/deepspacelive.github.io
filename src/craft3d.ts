/**
 * The observer craft, Kestrel: its shape, and a line drawing of it that can be turned by dragging.
 *
 * The shape, and why. The heat is the disk: a glowing floor under the craft that fills everything below the
 * horizon, with the hole's bright arc standing up to twenty-five degrees above the horizon ahead. The only
 * cold there is, is the sky overhead. No screen held out on one side keeps a craft cold above such a floor:
 * the craft has to be closed against everything below it and open to the sky. So it is one rigid body, cut
 * like a gem. Below its widest line it is all mirror, flat plates of refractory that send the light back;
 * above, a flat table looks at the black sky and sheds the craft's heat into it. Nothing unfolds: it flies
 * exactly as it was carried.
 *
 * Coordinates are the craft's own, in metres: f towards the heat, l towards the hole, u to the craft's right,
 * the way it travels. The craft's axis leans fifteen degrees towards the hole, so that its widest line, the
 * girdle, rises fifteen degrees ahead and falls fifteen astern: the hot arc ahead and the last of the disk
 * astern then both stand no more than ten degrees above it.
 */

export type V3 = [number, number, number]; // f, l, u
type P2 = [number, number];

export const TILT = (15 * Math.PI) / 180;
/** The line of sight to the hole, in the craft's axes: fifteen degrees below the girdle's plane, on the l side. */
export const SIGHT: V3 = [Math.sin(TILT), Math.cos(TILT), 0];

/**
 * The cut. Every ring is six-cornered, with a flat side squarely towards the hole.
 * - `girdle`: the widest line, a band of upright faces. Corner radius, and half the band's height.
 * - `mid` and `culet`: the two rings below it. The mirror runs down from the girdle in two tiers of facets
 *   to a small flat at the bottom, so that light from below strikes every plate at a slant and is thrown
 *   outwards, not straight back.
 * - `crown`: the ring above. Six facets slope in from the girdle to it.
 * - `table`: the flat top, sunk a hand below the crown's edge, in its shade.
 */
export const GEM = {
  girdle: { r: 2.6, half: 0.4 },
  mid: { r: 1.7, f: 1.5 },
  culet: { r: 0.45, f: 2.6 },
  crown: { r: 1.75, h: 1.15 },
  table: { r: 1.7, h: 0.95 },
};

const rad = (deg: number): number => (deg * Math.PI) / 180;
const ringAt = (r: number, f: number): V3[] => [0, 1, 2, 3, 4, 5].map((i): V3 => [f, r * Math.cos(rad(30 + 60 * i)), r * Math.sin(rad(30 + 60 * i))]);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

export type FacetKind = 'culet' | 'pavilion' | 'girdle' | 'crown' | 'rim' | 'table';
/** One flat face of the craft: its corners (anticlockwise seen from outside), which way it faces, and which side it is on. */
export interface Facet {
  kind: FacetKind;
  /** Sixths of a turn round from the side towards the hole (-1 for the two flats on the axis). */
  side: number;
  /** For the pavilion: 0 is the tier next to the girdle, 1 the tier next to the culet. */
  tier: number;
  pts: V3[];
  n: V3;
}

/** Every face of the craft. */
export function gem(): Facet[] {
  const g = GEM;
  const culet = ringAt(g.culet.r, g.culet.f), mid = ringAt(g.mid.r, g.mid.f);
  const low = ringAt(g.girdle.r, g.girdle.half), high = ringAt(g.girdle.r, -g.girdle.half);
  const crown = ringAt(g.crown.r, -g.crown.h), table = ringAt(g.table.r, -g.table.h);
  const out: Facet[] = [];
  const add = (kind: FacetKind, side: number, tier: number, pts: V3[], towards: V3): void => {
    let n = unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    if (n[0] * towards[0] + n[1] * towards[1] + n[2] * towards[2] < 0) {
      pts = pts.slice().reverse();
      n = [-n[0], -n[1], -n[2]];
    }
    out.push({ kind, side, tier, pts, n });
  };
  for (let i = 0; i < 6; i++) {
    // The face towards 60 i degrees lies between the corners either side of it.
    const a = (i + 5) % 6, b = i;
    const away: V3 = [0, Math.cos(rad(60 * i)), Math.sin(rad(60 * i))];
    add('pavilion', i, 1, [culet[a], culet[b], mid[b], mid[a]], away);
    add('pavilion', i, 0, [mid[a], mid[b], low[b], low[a]], away);
    add('girdle', i, 0, [low[a], low[b], high[b], high[a]], away);
    add('crown', i, 0, [high[a], high[b], crown[b], crown[a]], away);
    // The inside of the crown's edge, down to the table: it faces the axis.
    add('rim', i, 0, [crown[a], crown[b], table[b], table[a]], [-0.2, -away[1], -away[2]]);
  }
  add('culet', -1, 0, culet, [1, 0, 0]);
  add('table', -1, 0, table, [-1, 0, 0]);
  return out;
}

/** From the axis to the middle of a girdle face. */
export const FLAT = GEM.girdle.r * Math.cos(rad(30));
/**
 * The two cameras look out through the girdle face towards the hole. The narrow-angle camera is a half-metre
 * telescope inside the craft, behind a gold window that throws the heat back and passes the narrow band the
 * picture is made in. The wide camera is a port a hand across: this close, a lens any bigger would only be a
 * way of letting heat in. Where each window is on that face (along u, and along f), and its radius.
 */
export const WINDOWS = { nac: { u: 0.42, f: -0.02, r: 0.3 }, wfi: { u: -0.5, f: -0.02, r: 0.07 } };
/**
 * Two ion engines, one set into each of the girdle's two corners that lie along the orbit: one pushes each
 * way, which is the only way an orbit is trimmed. Low in the girdle the push goes through the craft's middle,
 * so firing turns nothing; a few degrees of swivel take up the rest. How far out along u the back of each
 * bell is, how far below the girdle's middle, and which way it fires.
 */
export const ENGINES: { u: number; f: number; way: number }[] = [{ u: 2.46, f: 0.08, way: 1 }, { u: 2.46, f: 0.08, way: -1 }];
/**
 * Small jets, in two rings. Six clusters stand at the corners of the crown's edge, on the cold side; four more
 * are let into the girdle's corners that the engines do not have, where the craft is widest. A push on one
 * ring against a push on the other turns the craft without moving it. The crown ring, the angle of its first
 * corner, and the angles of the girdle's four.
 */
export const JETS = { r: GEM.crown.r, h: GEM.crown.h, turn: 30, girdle: [30, 150, 210, 330] };
/** The mast: a fixed spar at the back of the table. Where it stands, and how long it is. */
export const MAST = { l: -1.05, length: 1.6 };

/** The craft's line drawing. `still`: a fixed drawing, for the card; otherwise it turns by dragging. */
export function createCraftView(still = false): { canvas: HTMLCanvasElement } {
  const canvas = document.createElement('canvas');
  canvas.className = 'craft3d';
  const ctx = canvas.getContext('2d')!;
  const HOME = { yaw: rad(38), pitch: rad(24) };
  let yaw = HOME.yaw, pitch = HOME.pitch;
  let size = 0, scale = 1, line = 1, zoom = 1, panX = 0, panY = 0;

  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--hud-accent').trim() || '#d9b48a';
  const ink = (alpha: number): string => `rgba(236, 231, 222, ${alpha})`;
  const LINE = ink(0.62), FAINT = ink(0.3);

  // The craft is drawn the way it flies: its table up the page, and the side towards the hole coming out
  // towards the reader. Rotation, then a straight-on projection: z grows toward the viewer.
  let cy = 1, sy = 0, cp = 1, sp = 0;
  const turn = (v: V3): V3 => {
    const fwd = v[1], left = -v[2], up = -v[0];
    const x = left * cy - fwd * sy;
    const z = left * sy + fwd * cy;
    return [x, up * cp - z * sp, up * sp + z * cp];
  };
  const CENTRE: V3 = [0.2, 0, 0];
  const px = (v: V3): P2 => {
    const t = turn(v), c = turn(CENTRE);
    return [size / 2 + panX + (t[0] - c[0]) * scale, size / 2 + panY - (t[1] - c[1]) * scale];
  };
  const depth = (v: V3): number => turn(v)[2];
  const faces = (n: V3): boolean => turn(n)[2] > 0;

  const path = (pts: V3[], close: boolean): void => {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = px(p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    if (close) ctx.closePath();
  };
  const stroke = (pts: V3[], style = LINE, width = 1.3, close = false): void => {
    path(pts, close);
    ctx.strokeStyle = style;
    ctx.lineWidth = width * line;
    ctx.stroke();
  };
  /** Paints a face dark enough to hide what is behind it, then tints it. */
  const fill = (pts: V3[], cover: number, tint: number): void => {
    path(pts, true);
    ctx.fillStyle = `rgba(13, 14, 16, ${cover})`;
    ctx.fill();
    ctx.fillStyle = ink(tint);
    ctx.fill();
  };
  const circle = (centre: V3, r: number, style = LINE, solid = false): void => {
    const [x, y] = px(centre);
    ctx.beginPath();
    ctx.arc(x, y, r * scale, 0, Math.PI * 2);
    if (solid) {
      ctx.fillStyle = 'rgba(13, 14, 16, 0.95)';
      ctx.fill();
    }
    ctx.strokeStyle = style;
    ctx.lineWidth = 1.1 * line;
    ctx.stroke();
  };
  /** A round outline lying in a face: drawn as the ellipse it is seen as. */
  const disc = (centre: V3, a: V3, b: V3, r: number, style = LINE, solid = false): void => {
    const pts: V3[] = [];
    for (let k = 0; k < 28; k++) {
      const c = Math.cos((2 * Math.PI * k) / 28) * r, s = Math.sin((2 * Math.PI * k) / 28) * r;
      pts.push([centre[0] + a[0] * c + b[0] * s, centre[1] + a[1] * c + b[1] * s, centre[2] + a[2] * c + b[2] * s]);
    }
    if (solid) {
      path(pts, true);
      ctx.fillStyle = 'rgba(13, 14, 16, 0.95)';
      ctx.fill();
    }
    stroke(pts, style, 1.1, true);
  };
  /** A round bar or bell from a to b: its outline, and its ends. */
  const rod = (a: V3, b: V3, ra: number, rb = ra): void => {
    const [ax, ay] = px(a), [bx, by] = px(b);
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / len, ny = (bx - ax) / len;
    const far = depth(a) < depth(b);
    circle(far ? a : b, far ? ra : rb, LINE, true);
    ctx.beginPath();
    ctx.moveTo(ax + nx * ra * scale, ay + ny * ra * scale);
    ctx.lineTo(bx + nx * rb * scale, by + ny * rb * scale);
    ctx.lineTo(bx - nx * rb * scale, by - ny * rb * scale);
    ctx.lineTo(ax - nx * ra * scale, ay - ny * ra * scale);
    ctx.closePath();
    ctx.fillStyle = 'rgba(13, 14, 16, 0.95)';
    ctx.fill();
    ctx.fillStyle = ink(0.1);
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1 * line;
    ctx.stroke();
    circle(far ? b : a, far ? rb : ra, LINE, true);
  };

  /** A circle about the u axis, as the points of the ellipse it is seen as. */
  const round = (centre: V3, r: number): V3[] => {
    const pts: V3[] = [];
    for (let k = 0; k < 28; k++) pts.push([centre[0] + Math.cos((2 * Math.PI * k) / 28) * r, centre[1] + Math.sin((2 * Math.PI * k) / 28) * r, centre[2]]);
    return pts;
  };
  /** A round part lying along u, from a to b: its true outline, and the end that faces the reader. */
  const tube = (a: V3, b: V3, ra: number, rb: number): void => {
    const ends = [round(a, ra), round(b, rb)];
    const pts = ends.flat().map(px).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const side = (o: P2, p: P2, q: P2): number => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
    const half = (list: P2[]): P2[] => {
      const h: P2[] = [];
      for (const p of list) {
        while (h.length > 1 && side(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
        h.push(p);
      }
      h.pop();
      return h;
    };
    const hull = [...half(pts), ...half(pts.slice().reverse())];
    ctx.beginPath();
    hull.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = 'rgba(13, 14, 16, 0.95)';
    ctx.fill();
    ctx.fillStyle = ink(0.1);
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1 * line;
    ctx.stroke();
    stroke(ends[depth(a) > depth(b) ? 0 : 1], LINE, 1, true);
  };

  const FACETS = gem();
  const TINT: Record<FacetKind, number> = { culet: 0.03, pavilion: 0.05, girdle: 0.11, crown: 0.08, rim: 0.04, table: 0.14 };
  const table = -GEM.table.h;
  /** A place on the table (l, u), a height above it. */
  const onTable = (l: number, u: number, h = 0): V3 => [table - h, l, u];

  /** What stands on the table and the crown, each thing drawn whole. */
  type Part = { z: number; draw: () => void; low: boolean };
  /** `low`: set in the girdle, not standing on top, so it is hidden by the body only when it is behind it. */
  const fittings = (): Part[] => {
    const parts: Part[] = [];
    const add = (centre: V3, draw: () => void, low = false): void => void parts.push({ z: depth(centre), draw, low });
    // The mast, with the magnetometer on an arm, the strobe at its head, and the two whiskers.
    const foot = onTable(MAST.l, 0), head = onTable(MAST.l, 0, MAST.length);
    add(onTable(MAST.l, 0, MAST.length / 2), () => {
      rod(foot, onTable(MAST.l, 0, 0.25), 0.12, 0.06);
      stroke([onTable(MAST.l, 0, 0.25), head], LINE, 1.6);
      stroke([onTable(MAST.l, 0, MAST.length * 0.7), onTable(MAST.l, 0.55, MAST.length * 0.7)], LINE, 1);
      circle(onTable(MAST.l, 0.62, MAST.length * 0.7), 0.08, LINE, true);
      for (const k of [1, -1]) {
        const tip = onTable(MAST.l - 0.6, 1.5 * k, MAST.length + 1.1);
        stroke([onTable(MAST.l, 0, MAST.length - 0.1), tip], accent, 1.5);
        circle(tip, 0.04, accent, true);
      }
      circle(onTable(MAST.l, 0, MAST.length + 0.06), 0.05, accent, true);
    });
    // Two star trackers.
    for (const k of [1, -1]) add(onTable(0.3, 1.1 * k, 0.1), () => rod(onTable(0.3, 1.1 * k), onTable(0.3, 1.1 * k, 0.28), 0.09));
    // The two engines: a barrel breaking out of the girdle's corner, a bolted ring at its mouth, and the bell
    // standing out of it. Looked into, the bell narrows to the grid at its throat.
    for (const e of ENGINES) {
      const way: V3 = [0, 0, e.way];
      const on = (d: number): V3 => [e.f, 0, (e.u + d) * e.way];
      add(on(0.476), () => {
        tube(on(0.14), on(0.33), 0.27, 0.27);
        tube(on(0.33), on(0.39), 0.29, 0.29);
        tube(on(0.39), on(0.476), 0.19, 0.225);
        if (!faces(way)) return;
        // Inside: only what shows through the bell's mouth.
        ctx.save();
        path(round(on(0.476), 0.21), true);
        ctx.clip();
        ctx.fillStyle = 'rgba(13, 14, 16, 0.95)';
        ctx.fill();
        stroke(round(on(0.3), 0.15), FAINT, 0.8, true);
        stroke(round(on(0.17), 0.075), accent, 1.1, true);
        ctx.restore();
      }, true);
    }
    // The six clusters of small jets, on the corners of the crown's edge.
    for (let i = 0; i < 6; i++) {
      const c = Math.cos(rad(JETS.turn + 60 * i)), s = Math.sin(rad(JETS.turn + 60 * i));
      const at: V3 = [-JETS.h - 0.05, JETS.r * c, JETS.r * s];
      add(at, () => circle(at, 0.075, accent, true));
    }
    for (const turn of JETS.girdle) {
      const at: V3 = [-0.18, (GEM.girdle.r + 0.02) * Math.cos(rad(turn)), (GEM.girdle.r + 0.02) * Math.sin(rad(turn))];
      add(at, () => circle(at, 0.075, accent, true), true);
    }
    return parts.sort((p, q) => p.z - q.z);
  };

  /** One face, with what is set into it. */
  const facet = (f: Facet): void => {
    fill(f.pts, 0.95, TINT[f.kind]);
    stroke(f.pts, LINE, f.kind === 'girdle' ? 1.5 : 1.1, true);
    if (f.kind === 'pavilion' || f.kind === 'crown') {
      // The plates the face is made of: one seam down its middle, one across.
      const m = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      stroke([m(f.pts[0], f.pts[1], 0.5), m(f.pts[3], f.pts[2], 0.5)], FAINT, 0.8);
      stroke([m(f.pts[0], f.pts[3], 0.5), m(f.pts[1], f.pts[2], 0.5)], FAINT, 0.8);
    }
    if (f.kind === 'girdle' && f.side === 0) {
      // The two windows, in the face towards the hole.
      disc([WINDOWS.nac.f, FLAT, WINDOWS.nac.u], [1, 0, 0], [0, 0, 1], WINDOWS.nac.r, accent, true);
      disc([WINDOWS.wfi.f, FLAT, WINDOWS.wfi.u], [1, 0, 0], [0, 0, 1], WINDOWS.wfi.r, accent, true);
    }
    if (f.kind === 'culet') disc([GEM.culet.f, 0, 0], [0, 1, 0], [0, 0, 1], 0.2, accent, true);
    if (f.kind === 'table') {
      // The radiator's rings of slats, and the antenna at its middle.
      for (const r of [0.95, 1.2, 1.45]) stroke(ringAt(r, table), FAINT, 0.8, true);
      stroke(ringAt(0.7, table), LINE, 1, true);
      for (const p of ringAt(GEM.table.r, table)) stroke([[table, p[1] * 0.42, p[2] * 0.42], p], FAINT, 0.8);
    }
  };

  const draw = (): void => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const side = Math.round(canvas.clientWidth * ratio);
    if (side === 0) return;
    if (canvas.width !== side || canvas.height !== side) canvas.width = canvas.height = side;
    size = side;
    scale = (side / 2 / 4.1) * zoom;
    line = ratio * 1.25;
    cy = Math.cos(yaw); sy = Math.sin(yaw); cp = Math.cos(pitch); sp = Math.sin(pitch);
    ctx.clearRect(0, 0, side, side);
    ctx.lineJoin = ctx.lineCap = 'round';
    const above = faces([-1, 0, 0]);
    const parts = fittings();
    const mid = depth([-GEM.table.h, 0, 0]);
    // Seen from below, what stands on top is behind the craft. Seen from above: the hollow of the table first,
    // then what stands in it and behind the crown, then the faces towards the reader, then what stands in front.
    const axis = depth([0, 0, 0]);
    const top = parts.filter((p) => !p.low), low = parts.filter((p) => p.low);
    low.filter((p) => p.z <= axis).forEach((p) => p.draw());
    if (!above) top.forEach((p) => p.draw());
    if (above) {
      for (const f of FACETS) if (f.kind === 'table') facet(f);
      for (const f of FACETS) if (f.kind === 'rim' && faces(f.n)) facet(f);
      top.filter((p) => p.z <= mid).forEach((p) => p.draw());
    }
    for (const f of FACETS) if (f.kind !== 'table' && f.kind !== 'rim' && faces(f.n)) facet(f);
    if (above) top.filter((p) => p.z > mid).forEach((p) => p.draw());
    low.filter((p) => p.z > axis).forEach((p) => p.draw());
  };

  new ResizeObserver(draw).observe(canvas);
  if (still) return { canvas };

  // Drag to turn. The pointer is captured so a drag can leave the drawing.
  let last: P2 | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    last = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('turning');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!last) return;
    yaw += (e.clientX - last[0]) * 0.01;
    pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + (e.clientY - last[1]) * 0.01));
    last = [e.clientX, e.clientY];
    draw();
  });
  const release = (): void => {
    last = null;
    canvas.classList.remove('turning');
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  // The wheel zooms about the point under the cursor, so a part can be brought close.
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const next = Math.max(1, Math.min(5, zoom * Math.exp(-e.deltaY * 0.0015)));
    const box = canvas.getBoundingClientRect();
    const ratio = canvas.width / box.width;
    const mx = (e.clientX - box.left) * ratio - canvas.width / 2;
    const my = (e.clientY - box.top) * ratio - canvas.height / 2;
    const k = next / zoom;
    panX = next === 1 ? 0 : mx - (mx - panX) * k;
    panY = next === 1 ? 0 : my - (my - panY) * k;
    zoom = next;
    draw();
  }, { passive: false });
  canvas.addEventListener('dblclick', () => {
    yaw = HOME.yaw;
    pitch = HOME.pitch;
    zoom = 1;
    panX = panY = 0;
    draw();
  });
  return { canvas };
}
