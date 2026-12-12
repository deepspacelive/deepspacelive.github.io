import type { CameraState } from './camera';
import { FOV_Y, type Vec3 } from './layout';

// A built thing: a ring round a star like the sun, as wide as the star and turning fast enough that whatever
// stands on its inner face is pressed to it as hard as the Earth would press. Lengths here are in thousands of
// kilometres (megametres), times in seconds. The ring's axis is the picture's y; it turns from +x towards +z.

/** The star: the sun's twin. Radius, surface temperature, and its pull (GM, in megametres cubed per second squared). */
export const SUN = { radius: 695.7, kelvin: 5772, gm: 132.712, watts: 3.828e26 };

/**
 * The ring itself. `radius` is one astronomical unit, to the megametre; `width` is from rim to rim; `wall` is
 * the height of the walls along both rims that keep the air in. `gravity` is what it is spun to give, in
 * metres per second squared.
 */
export const RING = { radius: 150_000, width: 1_600, wall: 1.0, gravity: 9.80665 };
/** How fast its floor goes, in megametres a second: the square root of gravity times radius. */
export const SPIN_SPEED = Math.sqrt((RING.gravity / 1e6) * RING.radius);
/** Radians a second, and seconds for one turn. */
export const SPIN_RATE = SPIN_SPEED / RING.radius;
export const SPIN_SECONDS = (2 * Math.PI) / SPIN_RATE;
/** What a circular orbit at the ring's radius goes at: the ring goes this many times faster, and is held together only by its own strength. */
export const ORBIT_SPEED_THERE = Math.sqrt(SUN.gm / RING.radius);

/**
 * The shades: a ring of dark plates far inside, strung together, each as long as the gap to the next. Their
 * shadows are the ring's nights. `day` is how long one light and one dark take to pass a place on the floor.
 */
export const SHADES = { count: 20, radius: 40_000, width: 1_500, day: 86_400 };
/** How fast the shades go round, radians a second: slower than the floor, by one plate and one gap in a day. */
export const SHADE_RATE = SPIN_RATE - (2 * Math.PI) / (SHADES.count * SHADES.day);
/** Half the width of a shadow's soft edge on the floor, in radians round the ring: the star is a disc, not a point. */
export const PENUMBRA = (SUN.radius / SHADES.radius) * ((RING.radius - SHADES.radius) / RING.radius);

/**
 * What keeps the ring centred on its star: engines along both rims, on the outside, each throwing a flame
 * straight out from the star when the ring has drifted its way. `spacing` is from one to the next along a rim,
 * `flame` how long a flame is, megametres.
 */
export const ENGINES = { spacing: 3_000, flame: 260 };
/** Starlight on the ring's back, against daylight on its floor: all the light it ever gets. And how far a camera in its shadow opens up for it. */
export const STARLIGHT = 2e-8;
export const BACK_OPEN = 5e7;

/**
 * How a craft comes to stand on the ring: a track along the top of each rim wall takes hold of what comes
 * alongside and brings it up to the wall's speed. `gees` is how hard it pulls, in Earth gravities.
 */
export const CATCH = { gees: 10 };
/** Where on the wall the caught craft is set down: a ledge on its inner face, this far over the floor, megametres. Above all but a trace of the air, and near enough to the weather to see its shape. */
export const LEDGE = 0.15;

/** The terrain's broadest features are this long, in megametres: a whole number of them goes round the ring, so that it meets itself. */
export const NOISE_CELLS = 32;
export const OCTAVES = 26;
export const BROADEST = (2 * Math.PI * RING.radius) / (NOISE_CELLS * 2);

/** The craft's stations. Each is a free orbit round the star: nothing here hovers. */
export type RingPost = 'floor' | 'rim' | 'under' | 'wall';
export const RING_POSTS: readonly RingPost[] = ['floor', 'rim', 'under', 'wall'];
export const isRingPost = (s: string): s is RingPost => (RING_POSTS as readonly string[]).includes(s);

interface Orbit {
  /** Radius of the orbit, megametres. */
  a: number;
  /** How far it is tipped to the ring's plane, radians, and where round the ring it crosses that plane going up. */
  tilt: number;
  node: number;
  /** Where on it the craft was at deployment, from the node, radians. */
  start: number;
  /**
   * Where the camera looks: degrees round from spinward and degrees up, held level with the floor (outside the ring,
   * along its back and up from the back's edge; see `ringCamera`). And how long the lens is.
   */
  yaw: number;
  pitch: number;
  zoom: number;
  /** How bright the sky's stars come out: a picture exposed for daylight shows few. */
  sky: number;
}

/**
 * - floor: forty thousand kilometres over the floor, in the ring's own plane but for a tilt of a seventh of a
 *   degree, which carries it from near one rim to near the other and back each year.
 * - rim: higher, on an orbit tipped a ninth of a degree, which carries it from side to side over the floor and back
 *   each year. It stays well inside the rims: from beyond a rim wall, or near one, the floor would come in from a
 *   corner of the picture.
 * - wall: the one that is not in orbit. It stands on top of a rim wall and goes round with the ring.
 * - under: outside the ring, in its plane and its shadow, looking along its back.
 */
const ORBITS: Record<RingPost, Orbit> = {
  floor: { a: RING.radius - 40, tilt: 380 / RING.radius, node: 0.4, start: 0.9, yaw: 180, pitch: -2, zoom: 1.0, sky: 0.006 },
  rim: { a: RING.radius - 1_700, tilt: 300 / RING.radius, node: 2.2, start: 1.35, yaw: 180, pitch: -6, zoom: 1.0, sky: 0.006 },
  // Not in orbit at all: caught by the track along the top of a rim wall, carried round with the ring, and set
  // down on a ledge of the wall's inner face. It looks in across the floor and a little along it. (Its `a`, `tilt`,
  // `node` and `start` are where on the wall it stands.)
  wall: { a: RING.radius - LEDGE, tilt: 0, node: 0, start: 3.0, yaw: 118, pitch: -15, zoom: 1.0, sky: 0.006 },
  // Outside the ring and in its plane, a little over a million kilometres off its back: in its shadow for good.
  under: { a: RING.radius + 1_200, tilt: 260 / RING.radius, node: 1.2, start: 0.5, yaw: 0, pitch: -8, zoom: 0.8, sky: 0.6 },
};
export const postOrbit = (post: RingPost): { radius: number; seconds: number; speed: number; tilt: number } => {
  const o = ORBITS[post];
  if (post === 'wall') return { radius: o.a, seconds: SPIN_SECONDS, speed: SPIN_RATE * o.a, tilt: 0 };
  const rate = Math.sqrt(SUN.gm / o.a ** 3);
  return { radius: o.a, seconds: (2 * Math.PI) / rate, speed: rate * o.a, tilt: o.tilt };
};

export interface RingState {
  post: RingPost;
  /** Where the craft is: megametres from the axis, radians round it, megametres along it from the ring's middle. */
  rho: number;
  theta: number;
  axial: number;
  /** The same in the picture's axes, megametres. */
  pos: Vec3;
  /** The craft's own level frame there, in the picture's axes: spinward, up (towards the axis), and along the axis. */
  frame: [Vec3, Vec3, Vec3];
  /** How high it is over the floor (below zero outside the ring's radius), and rho squared less the ring's radius squared, and less the shades'. */
  height: number;
  k: number;
  kShade: number;
  /** For each octave of the terrain, where along the ring the craft is over, in that octave's cells (wrapped). */
  offsets: Float32Array;
  /** How far round the ring's own floor the craft is over, 0..1 of a turn. */
  longitude: number;
  /** Where the craft stands against the shades' pattern, radians: 0 at the leading edge of a plate. */
  shade: number;
  /** How much of the star's disc shows from the floor under the craft (0 night, 1 day), and the hour there, 0..24. */
  lit: number;
  hour: number;
  /** The craft's velocity, megametres a second, in its level frame; and how fast the floor under it goes by. */
  velocity: Vec3;
  ground: number;
  /** How far round its orbit it has gone, radians. */
  orbit: number;
  /** How much the camera has opened up for the dark: 1 in daylight. */
  open: number;
  /** How far the weather has moved along the ring, megametres. */
  drift: number;
  /** Where the craft stands against the row of engines along the rims: megametres past the last one. */
  engine: number;
}

const wrap = (x: number, m: number): number => ((x % m) + m) % m;

/**
 * The plates are not cut off square: the last part of each, at both ends, is glass that thins towards the edge
 * and stops blue light before red. `FEATHER` is that part's length, as a share of one plate and one gap.
 * (ring.frag.glsl has the same figure.)
 */
export const FEATHER = 0.075;

/** How much of a plate's glass, and of the star's disc, is out of the way at angle `phi` against the shades' pattern (radians): 0 under a plate, 1 under a gap. */
export function through(phi: number): number {
  const pitch = (2 * Math.PI) / SHADES.count;
  const along = wrap(phi, pitch) / pitch; // 0..0.5 under a plate, 0.5..1 under a gap
  // Angle to the nearest edge, counted positive in the light.
  const edge = (along < 0.5 ? -Math.min(along, 0.5 - along) : Math.min(along - 0.5, 1 - along)) * pitch;
  const x = Math.max(0, Math.min(1, (edge + FEATHER * pitch + PENUMBRA) / (FEATHER * pitch + 2 * PENUMBRA)));
  return x * x * (3 - 2 * x);
}
/** How much of the star's light reaches the floor there: its green, which is near what the eye goes by. */
export const daylight = (phi: number): number => through(phi) ** 1.25;

/** Where a craft and the ring stand `seconds` after deployment. */
export function ringState(seconds: number, post: RingPost): RingState {
  const o = ORBITS[post];
  const rate = Math.sqrt(SUN.gm / o.a ** 3);
  const u = o.start + rate * seconds;
  // A tipped circle: in the plane at the node, highest a quarter-turn on.
  const cu = Math.cos(u), su = Math.sin(u), ci = Math.cos(o.tilt), si = Math.sin(o.tilt);
  const inPlane: [number, number] = [cu, su * ci];
  const flat = Math.hypot(inPlane[0], inPlane[1]);
  const fixed = post === 'wall';
  // The one on the wall is not in orbit: it keeps its place on the ring, just inside the top of the wall.
  const rho = fixed ? o.a : o.a * flat;
  const theta = fixed ? wrap(o.start + SPIN_RATE * seconds, 2 * Math.PI) : wrap(o.node + Math.atan2(inPlane[1], inPlane[0]), 2 * Math.PI);
  const axial = fixed ? RING.width / 2 - 0.01 : o.a * su * si;
  const c = Math.cos(theta), s = Math.sin(theta);
  const frame: [Vec3, Vec3, Vec3] = [[-s, 0, c], [-c, 0, -s], [0, 1, 0]];
  // Its velocity: along the orbit, in the level frame.
  const speed = rate * o.a;
  const vFlat: [number, number] = [-su, cu * ci];
  const cn = Math.cos(o.node), sn = Math.sin(o.node);
  const vWorld: Vec3 = [speed * (vFlat[0] * cn - vFlat[1] * sn), speed * cu * si, speed * (vFlat[0] * sn + vFlat[1] * cn)];
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const velocity: Vec3 = fixed ? [SPIN_RATE * rho, 0, 0] : [dot(vWorld, frame[0]), dot(vWorld, frame[1]), dot(vWorld, frame[2])];

  const height = RING.radius - rho;
  const turned = fixed ? o.start : wrap(theta - SPIN_RATE * seconds, 2 * Math.PI);
  const arc = turned * RING.radius;
  const offsets = new Float32Array(OCTAVES);
  for (let i = 0; i < OCTAVES; i++) offsets[i] = wrap((arc / BROADEST) * 2 ** i, NOISE_CELLS);
  const shade = wrap(theta - SHADE_RATE * seconds, (2 * Math.PI) / SHADES.count);
  const lit = daylight(shade);
  // What the camera goes by: mostly the red that lasts longest. It opens up as that fails, but not all the way:
  // dusk is left darker than day.
  const seen = 0.6 * through(shade) ** 0.55 + 0.4 * lit;
  return {
    post,
    rho,
    theta,
    axial,
    pos: [rho * c, axial, rho * s],
    frame,
    height,
    k: -height * (2 * RING.radius - height),
    kShade: rho * rho - SHADES.radius ** 2,
    offsets,
    longitude: turned / (2 * Math.PI),
    shade,
    lit,
    // Midnight is the middle of a plate, noon the middle of a gap.
    hour: wrap((shade / ((2 * Math.PI) / SHADES.count) - 0.25) * 24, 24),
    velocity,
    ground: SPIN_RATE * rho - velocity[0],
    orbit: fixed ? theta : wrap(u, 2 * Math.PI),
    // The weather moves: thirty metres a second, along the ring.
    drift: (seconds % 864000) * 3e-5,
    // Near the floor the picture is of what is under the craft, and the camera opens up when that goes dark.
    engine: wrap(arc, ENGINES.spacing),
    open: post === 'under' ? BACK_OPEN : Math.min(50, Math.max(seen, 1e-4) ** -0.62),
  };
}

const mat = new Float32Array(9);

/**
 * The eye is the craft. Over the floor it holds itself level with the floor under it, the axis the ring turns
 * about overhead, and looks along the ring: the arch rises straight up the middle of the picture. Outside the
 * ring it looks along the ring's back at the back's edge, where it turns away out of sight, and holds the back
 * below it like the ground: it has no floor to be level with.
 */
export function ringCamera(state: RingState, aspect: number, zoom = 1): CameraState {
  const o = ORBITS[state.post];
  const [T, U, A] = state.frame;
  const mix = (a: number, b: number, c: number): Vec3 => [a * T[0] + b * U[0] + c * A[0], a * T[1] + b * U[1] + c * A[1], a * T[2] + b * U[2] + c * A[2]];
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a: Vec3): Vec3 => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const yaw = (o.yaw * Math.PI) / 180;
  // On a tall screen the frame is turned up, to take in more of the arch.
  const pitch = ((o.pitch + (aspect < 1 ? 14 : 0)) * Math.PI) / 180;
  let forward: Vec3;
  let up: Vec3;
  if (state.rho < RING.radius) {
    // Towards the middle of the ring's width, whichever side of it the craft is on (for a camera turned across it).
    const inward = -Math.sign(state.axial || 1);
    forward = norm(mix(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), inward * Math.cos(pitch) * Math.abs(Math.sin(yaw))));
    up = U;
  } else {
    // The way to a point on the middle of the ring's back, `angle` radians round from the craft the way it looks.
    const way = Math.cos(yaw) < 0 ? -1 : 1;
    const toward = (angle: number): Vec3 => {
      const phi = state.theta + way * angle;
      return norm([RING.radius * Math.cos(phi) - state.pos[0], -state.pos[1], RING.radius * Math.sin(phi) - state.pos[2]]);
    };
    const edge = toward(Math.acos(RING.radius / state.rho));
    const near = toward(0.3 * Math.acos(RING.radius / state.rho));
    // Up is away from the near part of the back, square to the line of sight to its edge.
    const d = dot(near, edge);
    up = norm([d * edge[0] - near[0], d * edge[1] - near[1], d * edge[2] - near[2]]);
    forward = norm([edge[0] * Math.cos(pitch) + up[0] * Math.sin(pitch), edge[1] * Math.cos(pitch) + up[1] * Math.sin(pitch), edge[2] * Math.cos(pitch) + up[2] * Math.sin(pitch)]);
  }
  const right = norm(cross(forward, up));
  const top = cross(right, forward);
  mat.set([...right, ...top, ...forward]);
  let tanFov = Math.tan(FOV_Y / 2);
  if (aspect < 1.5) tanFov *= Math.min(2.2, 1.5 / aspect);
  return { pos: [...state.pos], mat, tanFov: tanFov / (zoom * o.zoom), skyGain: o.sky * (state.post === 'under' ? 1 : Math.min(state.open, 40)) };
}
