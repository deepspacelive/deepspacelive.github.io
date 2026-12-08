/**
 * The observer craft, Kestrel: its shape, and a line drawing of it that can be turned by dragging.
 *
 * The shape, and why. The heat is the disk: a glowing floor under the craft that fills everything below the
 * horizon, with the hole's bright arc standing up to twenty-five degrees above the horizon ahead. The only
 * cold there is, is the sky overhead. No screen held out on one side keeps a craft cold above such a floor:
 * the craft has to be closed against everything below it and open to the sky. So it is a ball: the least
 * skin round the most room, with no edge for the heat to find and no wrong way up. It is covered in small flat
 * mirror tiles, which send the light back; a belt round its middle carries everything that has to look out or
 * push; and a flat cap sunk into its top looks at the black sky and sheds the craft's heat into it. Nothing
 * unfolds: it flies exactly as it was carried.
 *
 * Coordinates are the craft's own, in metres: f towards the heat, l towards the hole, u to the craft's right,
 * along the line it travels. The craft's axis leans fifteen degrees towards the hole, so that its belt rises fifteen
 * degrees ahead and falls fifteen astern, and the cap in its top is turned a little further from the arc.
 */

export type V3 = [number, number, number]; // f, l, u
type P2 = [number, number];

export const TILT = (15 * Math.PI) / 180;
/** The line of sight to the hole, in the craft's axes: fifteen degrees below the belt's plane, on the l side. */
export const SIGHT: V3 = [Math.sin(TILT), Math.cos(TILT), 0];

/**
 * The ball. `r`: its radius. `belt`: the band round its middle, a little proud of the tiles: its radius and
 * half its height. `cap`: the flat cut across its top (the radius of the cut) and how far the table is sunk
 * below the cut's edge. `eye`: the radius of the window at the very bottom. `tile`: the size of a mirror tile.
 */
export const BALL = { r: 2.0, belt: { r: 2.05, half: 0.34 }, cap: { r: 1.25, sink: 0.12 }, eye: 0.3, tile: 0.31 };
/** Where the cut across the top is, and the table sunk inside it: its height and its radius. */
export const CAP_F = -Math.sqrt(BALL.r * BALL.r - BALL.cap.r * BALL.cap.r);
export const TABLE = { f: CAP_F + BALL.cap.sink, r: BALL.cap.r - 0.05 };

const rad = (deg: number): number => (deg * Math.PI) / 180;
/** A place on the belt: `turn` degrees round from the side towards the hole, `f` below its middle, `proud` out from it. */
export const onBelt = (turn: number, f = 0, proud = 0): V3 => [f, (BALL.belt.r + proud) * Math.cos(rad(turn)), (BALL.belt.r + proud) * Math.sin(rad(turn))];

/**
 * The two cameras look out through the belt, towards the hole. The narrow-angle camera is a half-metre
 * telescope inside the craft, behind a gold window that throws the heat back and passes the narrow band the
 * picture is made in. The wide camera is a port a hand across: this close, a lens any bigger would only be a
 * way of letting heat in. How far round the belt each is, and its radius.
 */
export const WINDOWS = { nac: { turn: 12, r: 0.25 }, wfi: { turn: -13, r: 0.07 } };
/**
 * Two ion engines in the belt, on the line of the orbit: one pushes each way, which is the only way an orbit
 * is trimmed. On the belt the push goes through the ball's middle, so firing turns nothing; a few degrees of
 * swivel take up the rest. How far out along u the back of each bell is, and which way it fires.
 */
export const ENGINES: { u: number; way: number }[] = [{ u: 1.98, way: 1 }, { u: 1.98, way: -1 }];
/**
 * Small jets, in two rings: six clusters on the edge of the cap, on the cold side, and four let into the belt,
 * where the craft is widest. A push on one ring against a push on the other turns the craft without moving it.
 * How far round each cluster is.
 */
export const JETS = { cap: [30, 90, 150, 210, 270, 330], belt: [45, 135, 225, 315] };
/** The mast: a fixed spar at the back of the table. Where it stands, and how long it is. */
export const MAST = { l: -0.8, length: 1.6 };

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
  const LINE = ink(0.62), FAINT = ink(0.26);
  const DARK = 'rgba(13, 14, 16, 0.95)';

  // The craft is drawn the way it flies: its cap up the page, and the side towards the hole coming out
  // towards the reader. Rotation, then a straight-on projection: z grows toward the viewer.
  let cy = 1, sy = 0, cp = 1, sp = 0;
  const turn = (v: V3): V3 => {
    const fwd = v[1], left = -v[2], up = -v[0];
    const x = left * cy - fwd * sy;
    const z = left * sy + fwd * cy;
    return [x, up * cp - z * sp, up * sp + z * cp];
  };
  const px = (v: V3): P2 => {
    const t = turn(v);
    return [size / 2 + panX + t[0] * scale, size / 2 + panY - (t[1] - 0.35) * scale];
  };
  const depth = (v: V3): number => turn(v)[2];
  const faces = (n: V3): boolean => turn(n)[2] > 0;
  /** Is this place on the ball's skin, or just off it, on the side towards the reader? */
  const shows = (v: V3): boolean => depth(v) > -0.02;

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
  /** A line drawn on the ball's skin: only the runs of it that are on the reader's side. */
  const onSkin = (pts: V3[], style = FAINT, width = 0.8): void => {
    let run: V3[] = [];
    const flush = (): void => {
      if (run.length > 1) stroke(run, style, width);
      run = [];
    };
    for (const p of pts) {
      if (shows(p)) run.push(p);
      else flush();
    }
    flush();
  };
  const circle = (centre: V3, r: number, style = LINE, solid = false): void => {
    const [x, y] = px(centre);
    ctx.beginPath();
    ctx.arc(x, y, r * scale, 0, Math.PI * 2);
    if (solid) {
      ctx.fillStyle = DARK;
      ctx.fill();
    }
    ctx.strokeStyle = style;
    ctx.lineWidth = 1.1 * line;
    ctx.stroke();
  };
  /** A circle about an axis, as points: `a` and `b` are the two directions across it. */
  const round = (centre: V3, a: V3, b: V3, r: number, n = 72): V3[] => {
    const pts: V3[] = [];
    for (let k = 0; k <= n; k++) {
      const c = Math.cos((2 * Math.PI * k) / n) * r, s = Math.sin((2 * Math.PI * k) / n) * r;
      pts.push([centre[0] + a[0] * c + b[0] * s, centre[1] + a[1] * c + b[1] * s, centre[2] + a[2] * c + b[2] * s]);
    }
    return pts;
  };
  const L: V3 = [0, 1, 0], U: V3 = [0, 0, 1], F: V3 = [1, 0, 0];
  /** A round of the ball at a height: f, and the radius there. */
  const level = (f: number, r = Math.sqrt(Math.max(0, BALL.r * BALL.r - f * f))): V3[] => round([f, 0, 0], L, U, r);
  /** A round outline lying in a surface, drawn as the ellipse it is seen as. */
  const disc = (centre: V3, a: V3, b: V3, r: number, style = LINE, solid = false): void => {
    const pts = round(centre, a, b, r, 28);
    if (solid) {
      path(pts, true);
      ctx.fillStyle = DARK;
      ctx.fill();
    }
    stroke(pts, style, 1.1, true);
  };
  /** A round bar from a to b: its outline, and its ends. */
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
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.fillStyle = ink(0.1);
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1 * line;
    ctx.stroke();
    circle(far ? b : a, far ? rb : ra, LINE, true);
  };
  /** A round part lying along u, from a to b: its true outline, and the end that faces the reader. */
  const tube = (a: V3, b: V3, ra: number, rb: number): void => {
    const ends = [round(a, F, L, ra, 28), round(b, F, L, rb, 28)];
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
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.fillStyle = ink(0.1);
    ctx.fill();
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1 * line;
    ctx.stroke();
    stroke(ends[depth(a) > depth(b) ? 0 : 1], LINE, 1, true);
  };

  /** A place on the table (l, u), a height above it. */
  const onTable = (l: number, u: number, h = 0): V3 => [TABLE.f - h, l, u];

  /** What stands in the cap, each thing drawn whole, the furthest first. */
  const fittings = (): { z: number; draw: () => void }[] => {
    const parts: { z: number; draw: () => void }[] = [];
    const add = (centre: V3, draw: () => void): void => void parts.push({ z: depth(centre), draw });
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
    for (const k of [1, -1]) add(onTable(0.25, 0.85 * k, 0.1), () => rod(onTable(0.25, 0.85 * k), onTable(0.25, 0.85 * k, 0.28), 0.09));
    // The six clusters of small jets, on the cap's edge.
    for (const t of JETS.cap) {
      const at: V3 = [CAP_F - 0.07, BALL.cap.r * Math.cos(rad(t)), BALL.cap.r * Math.sin(rad(t))];
      add(at, () => circle(at, 0.07, accent, true));
    }
    return parts.sort((p, q) => p.z - q.z);
  };

  /** One engine: a barrel in the belt, a bolted ring at its mouth, and the bell standing out of it. */
  const engine = (e: { u: number; way: number }): void => {
    const way: V3 = [0, 0, e.way];
    const on = (d: number): V3 => [0, 0, (e.u + d) * e.way];
    tube(on(0.07), on(0.28), 0.23, 0.23);
    tube(on(0.28), on(0.33), 0.25, 0.25);
    tube(on(0.33), on(0.41), 0.165, 0.19);
    if (!faces(way)) return;
    // Inside: only what shows through the bell's mouth.
    ctx.save();
    path(round(on(0.41), F, L, 0.178, 28), true);
    ctx.clip();
    ctx.fillStyle = DARK;
    ctx.fill();
    stroke(round(on(0.26), F, L, 0.13, 28), FAINT, 0.8, true);
    stroke(round(on(0.15), F, L, 0.065, 28), accent, 1.1, true);
    ctx.restore();
  };

  const draw = (): void => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const side = Math.round(canvas.clientWidth * ratio);
    if (side === 0) return;
    if (canvas.width !== side || canvas.height !== side) canvas.width = canvas.height = side;
    size = side;
    scale = (side / 2 / 3.6) * zoom;
    line = ratio * 1.25;
    cy = Math.cos(yaw); sy = Math.sin(yaw); cp = Math.cos(pitch); sp = Math.sin(pitch);
    ctx.clearRect(0, 0, side, side);
    ctx.lineJoin = ctx.lineCap = 'round';
    const above = faces([-1, 0, 0]);
    const parts = fittings();
    const behind = ENGINES.filter((e) => depth([0, 0, e.u * e.way]) <= 0), before = ENGINES.filter((e) => depth([0, 0, e.u * e.way]) > 0);

    // Behind the ball: an engine on its far side, and, seen from below, everything that stands in the cap.
    behind.forEach(engine);
    if (!above) parts.forEach((p) => p.draw());

    // The ball: always a circle, from wherever it is seen.
    circle([0, 0, 0], BALL.r, LINE, true);
    const [ox, oy] = px([0, 0, 0]);
    ctx.beginPath();
    ctx.arc(ox, oy, BALL.r * scale, 0, Math.PI * 2);
    ctx.fillStyle = ink(0.05);
    ctx.fill();
    // Its tiles, as rounds of the ball and lines down it.
    const h = BALL.belt.half;
    for (const f of [1.75, 1.35, 0.9]) onSkin(level(f));
    for (const f of [-0.9, -1.3]) onSkin(level(f));
    for (let t = 0; t < 360; t += 30) {
      const c = Math.cos(rad(t)), s = Math.sin(rad(t));
      const down: V3[] = [], up: V3[] = [];
      for (let a = 10; a <= 80; a += 5) down.push([BALL.r * Math.cos(rad(a)), BALL.r * Math.sin(rad(a)) * c, BALL.r * Math.sin(rad(a)) * s]);
      for (let a = 100; a <= 141; a += 4.1) up.push([BALL.r * Math.cos(rad(a)), BALL.r * Math.sin(rad(a)) * c, BALL.r * Math.sin(rad(a)) * s]);
      onSkin(down);
      onSkin(up);
    }
    // The belt: its two edges, and what is set into it.
    onSkin(level(h, BALL.belt.r), LINE, 1.4);
    onSkin(level(-h, BALL.belt.r), LINE, 1.4);
    for (const w of [WINDOWS.nac, WINDOWS.wfi]) {
      const out: V3 = [0, Math.cos(rad(w.turn)), Math.sin(rad(w.turn))];
      if (depth(out) > 0.15) disc(onBelt(w.turn), F, [0, -out[2], out[1]], w.r, accent, true);
    }
    for (const t of JETS.belt) {
      const at = onBelt(t, -0.15);
      if (depth(at) > 0.1) circle(at, 0.07, accent, true);
    }
    // The window at the very bottom.
    if (!above) disc([BALL.r, 0, 0], L, U, BALL.eye, accent, true);

    // The cap: a flat cut across the top, the table sunk inside it, and what stands there.
    if (above) {
      const rim = level(CAP_F, BALL.cap.r);
      path(rim, true);
      ctx.fillStyle = DARK;
      ctx.fill();
      ctx.fillStyle = ink(0.12);
      ctx.fill();
      stroke(rim, LINE, 1.4, true);
      stroke(round([TABLE.f, 0, 0], L, U, TABLE.r), FAINT, 0.8, true);
      for (const r of [0.8, 1.0]) stroke(round([TABLE.f, 0, 0], L, U, r), FAINT, 0.8, true);
      const hex: V3[] = [0, 1, 2, 3, 4, 5].map((i): V3 => [TABLE.f, 0.6 * Math.cos(rad(30 + 60 * i)), 0.6 * Math.sin(rad(30 + 60 * i))]);
      stroke(hex, LINE, 1, true);
      for (const q of hex) stroke([q, [TABLE.f, q[1] * 2, q[2] * 2]], FAINT, 0.8);
      parts.forEach((p) => p.draw());
    }
    before.forEach(engine);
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
    yaw -= (e.clientX - last[0]) * 0.01;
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
