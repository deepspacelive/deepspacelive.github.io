import type { Vec3 } from './layout';

/**
 * A white dwarf taking gas from a red dwarf that goes round it: a cataclysmic variable, of the quiet kind
 * (a dwarf nova between outbursts). The red star fills the space the pair's gravity leaves it and spills over at
 * the point between the two; the gas cannot fall straight in, since the pair is turning, and gathers in a disk
 * round the white dwarf.
 *
 * The figures are those of measured pairs of this period, chiefly IP Pegasi (3.8 h):
 * - the red star's mass and temperature for a 3.9 h period, from the donor sequence of Knigge, Baraffe and
 *   Patterson (2011): 0.30 suns, 3430 K;
 * - the white dwarf's mass from Zorotovic and others (2011), 0.83 suns, and its temperature from Pala and
 *   others (2017), 23,000 K;
 * - the gas the red star gives up, 1.2e-9 suns a year (Knigge), and the far smaller amount that reaches the
 *   white dwarf while the pair is quiet, 1e-11 (Pandel and others, 2005): the rest is piling up in the disk;
 * - the disk between outbursts: out to 0.3 of the stars' separation, two degrees thick the half, and cool and
 *   even, some 5000 K falling to 4000 K, thin enough to see through (Baptista 2004; Ribeiro and others 2007);
 * - the bright spot where the stream strikes it: 12,000 K, twenty degrees round from the line between the
 *   stars (Ribeiro; Wood and others 1989).
 *
 * Masses in suns, the period in hours, the white dwarf's radius in kilometres, gas in suns a year, and
 * temperatures in kelvin. The craft goes round the whole pair, `range` separations out, on a circle tilted
 * `tiltDeg` to the pair's plane.
 */
export const PAIR = {
  m1: 0.83, m2: 0.3, hours: 3.9, wdKm: 7000,
  givenSunsAYear: 1.2e-9, landingSunsAYear: 1e-11,
  wdKelvin: 23000, donorKelvin: 3430, spotKelvin: 12000, diskKelvin: [5000, 4000] as [number, number],
  range: 4.3, tiltDeg: 30,
};

const GM_SUN = 1.32712e20;
const SIGMA = 5.670374e-8;
const SUNS_A_YEAR = 1.98847e30 / 3.15576e7;
export const PAIR_SECONDS = PAIR.hours * 3600;
/** The two stars' distance apart, in kilometres: the unit every length in this scene is counted in. */
export const SEPARATION_KM = Math.cbrt((GM_SUN * (PAIR.m1 + PAIR.m2) * PAIR_SECONDS ** 2) / (4 * Math.PI ** 2)) / 1000;
/** The red star's share of the pair's mass: the pair turns about a point this far from the white dwarf towards it. */
export const MU = PAIR.m2 / (PAIR.m1 + PAIR.m2);
/** The speed of something a separation out that keeps step with the pair, in metres a second: the unit of speed here. */
export const PAIR_SPEED = (2 * Math.PI * SEPARATION_KM * 1000) / PAIR_SECONDS;
/** The white dwarf's radius, and the disk's inner and outer edges, in separations, with its half-thickness at the rim against its radius. The disk starts at the star's surface. */
export const WD_RADIUS = PAIR.wdKm / SEPARATION_KM;
export const DISK = { in: WD_RADIUS, out: 0.3, thick: 0.035 };
/** The disk's temperature a given way out: nearly even, a little cooler towards the rim. */
export const diskKelvin = (r: number): number => PAIR.diskKelvin[0] * (r / DISK.in) ** (Math.log(PAIR.diskKelvin[1] / PAIR.diskKelvin[0]) / Math.log(DISK.out / DISK.in));

/**
 * What each part gives off, in watts. The white dwarf, as a ball at its temperature. The belt on it where the
 * gas that does arrive is stopped: all the energy of that gas's fall. The red star, as a ball of the size its
 * surroundings leave it. The bright spot: the stream's energy of motion where it strikes the rim, at the speed
 * of an orbit there.
 */
export const WATTS = {
  dwarf: 4 * Math.PI * (PAIR.wdKm * 1000) ** 2 * SIGMA * PAIR.wdKelvin ** 4,
  belt: (GM_SUN * PAIR.m1 * PAIR.landingSunsAYear * SUNS_A_YEAR) / (PAIR.wdKm * 1000),
  spot: (0.5 * PAIR.givenSunsAYear * SUNS_A_YEAR * GM_SUN * PAIR.m1) / (DISK.out * SEPARATION_KM * 1000),
  donor: 0,
};

/**
 * The pair's field of gravity as felt by something turning with it (Roche's potential), in the pair's own frame:
 * the white dwarf at the origin, the red star at (1, 0, 0), the axis the pair turns about along y. Units: the
 * separation, the pair's whole mass, and its rate of turning are all 1.
 */
export function roche(x: number, y: number, z: number): number {
  return -(1 - MU) / Math.hypot(x, y, z) - MU / Math.hypot(x - 1, y, z) - 0.5 * ((x - MU) ** 2 + z ** 2);
}
function rocheGrad(x: number, y: number, z: number): Vec3 {
  const r1 = Math.hypot(x, y, z) ** 3, r2 = Math.hypot(x - 1, y, z) ** 3;
  return [((1 - MU) * x) / r1 + (MU * (x - 1)) / r2 - (x - MU), ((1 - MU) * y) / r1 + (MU * y) / r2, ((1 - MU) * z) / r1 + (MU * z) / r2 - z];
}

/** The point between the stars where neither pulls harder (the inner Lagrangian point), and the potential there: the red star's surface is where the potential has that value. */
export const L1 = ((): number => {
  let lo = 0.05, hi = 0.95;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    // The potential climbs from the white dwarf up to that point and falls away beyond it.
    if (rocheGrad(mid, 0, 0)[0] > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
})();
export const ROCHE_SURFACE = roche(L1, 0, 0);

/** How far the red star reaches along each of its own axes, from its middle: towards its back, up to its pole, and sideways. */
function reach(dx: number, dy: number, dz: number): number {
  let lo = 0.01, hi = 0.6;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (roche(1 + dx * mid, dy * mid, dz * mid) < ROCHE_SURFACE) lo = mid;
    else hi = mid;
  }
  return lo;
}
export const DONOR = { back: reach(1, 0, 0), pole: reach(0, 1, 0), side: reach(0, 0, 1) };
WATTS.donor = 4 * Math.PI * (DONOR.side * SEPARATION_KM * 1000) ** 2 * SIGMA * PAIR.donorKelvin ** 4;
/** All of it together. */
export const PAIR_WATTS = WATTS.dwarf + WATTS.belt + WATTS.spot + WATTS.donor;
/** Gravity at the red star's pole, as felt in the turning frame: what its surface gravity elsewhere is measured against. */
export const DONOR_POLE_GRAVITY = Math.hypot(...rocheGrad(1, DONOR.pole, 0));

/** How many points the stream is handed to the picture as. */
export const STREAM_POINTS = 16;
/**
 * The path of the gas from the point between the stars to the disk's edge, in the pair's frame. Gas leaves that
 * point slowly and then only falls: it is carried aside by the pair's turning (the Coriolis force) and so misses
 * the white dwarf, going round ahead of it to strike the disk's rim (Lubow and Shu, 1975).
 */
export const STREAM = ((): Float32Array => {
  // The pair turns about +y, so in its frame a moving thing is pushed by -2 y × v.
  let x = L1 - 0.012, z = 0, vx = -0.03, vz = 0;
  const path: [number, number][] = [[L1, 0]];
  const accel = (px: number, pz: number, ux: number, uz: number): [number, number] => {
    const g = rocheGrad(px, 0, pz);
    return [-g[0] - 2 * uz, -g[2] + 2 * ux];
  };
  const dt = 0.001;
  for (let i = 0; i < 20000 && Math.hypot(x, z) > DISK.out; i++) {
    // Fourth-order Runge-Kutta.
    const [a1x, a1z] = accel(x, z, vx, vz);
    const [a2x, a2z] = accel(x + 0.5 * dt * vx, z + 0.5 * dt * vz, vx + 0.5 * dt * a1x, vz + 0.5 * dt * a1z);
    const [a3x, a3z] = accel(x + 0.5 * dt * (vx + 0.5 * dt * a1x), z + 0.5 * dt * (vz + 0.5 * dt * a1z), vx + 0.5 * dt * a2x, vz + 0.5 * dt * a2z);
    const [a4x, a4z] = accel(x + dt * (vx + 0.5 * dt * a2x), z + dt * (vz + 0.5 * dt * a2z), vx + dt * a3x, vz + dt * a3z);
    x += dt * vx + (dt * dt * (a1x + a2x + a3x)) / 6;
    z += dt * vz + (dt * dt * (a1z + a2z + a3z)) / 6;
    vx += (dt * (a1x + 2 * a2x + 2 * a3x + a4x)) / 6;
    vz += (dt * (a1z + 2 * a2z + 2 * a3z + a4z)) / 6;
    path.push([x, z]);
  }
  // Evenly spaced along its length.
  const along = [0];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const out = new Float32Array(STREAM_POINTS * 3);
  let k = 0;
  for (let n = 0; n < STREAM_POINTS; n++) {
    const want = (along[along.length - 1] * n) / (STREAM_POINTS - 1);
    while (k < along.length - 2 && along[k + 1] < want) k++;
    const f = (want - along[k]) / Math.max(1e-9, along[k + 1] - along[k]);
    out[n * 3] = path[k][0] + (path[k + 1][0] - path[k][0]) * f;
    out[n * 3 + 2] = path[k][1] + (path[k + 1][1] - path[k][1]) * f;
  }
  return out;
})();
/** Where the stream strikes the disk's rim: the bright spot. In the pair's frame. */
export const SPOT: Vec3 = [STREAM[(STREAM_POINTS - 1) * 3], 0, STREAM[(STREAM_POINTS - 1) * 3 + 2]];

/** The craft's orbit round the pair: how long one round takes, in seconds, and how fast it goes, against light. */
export const CRAFT_SECONDS = PAIR_SECONDS * PAIR.range ** 1.5;
export const CRAFT_SPEED = (2 * Math.PI * PAIR.range * SEPARATION_KM) / CRAFT_SECONDS / 299792.458;

/** The disk is drawn as rings, each turning whole at its own rate: this many, each this much wider than the one inside it. */
export const RING_COUNT = 48;
export const RING_STEP = Math.log(DISK.out / DISK.in) / RING_COUNT;

export interface DwarfState {
  /** How far the pair has turned, in radians: the red star lies along (cos, 0, -sin) from the white dwarf. */
  turn: number;
  /** Where the craft is, from the point the pair turns about, in separations; and the way it is going. */
  craft: Vec3;
  heading: Vec3;
  /** How far round its own orbit the craft has gone, in radians. */
  orbit: number;
  /** How far the craft is above the pair's plane, in radians. */
  elevation: number;
  /** How far the pair has turned since the red star last passed in front of the white dwarf, as the craft sees it: 0..1. */
  phase: number;
  /** Seconds until it next does. */
  toEclipse: number;
  /** How far each ring of the disk has turned, in radians, from the innermost out. */
  rings: Float32Array;
  /** The gas does not fall evenly: how bright the spot and the inner disk are just now, against their usual. */
  flicker: [spot: number, inner: number];
}

const rings = new Float32Array(RING_COUNT);
/** Something that wanders smoothly about 1 and never repeats: a few slow waves whose periods share no measure. */
const wander = (t: number, a: number, b: number, c: number): number => 1 + 0.5 * Math.sin(t / a) * Math.sin(t / (a * 2.7) + 1.3) + 0.3 * Math.sin(t / b + 0.6) + 0.2 * Math.sin(t / c + 2.1);

/** Where everything is, `seconds` after deployment. */
export function dwarfState(seconds: number): DwarfState {
  const turns = seconds / PAIR_SECONDS;
  const turn = 2 * Math.PI * (turns % 1);
  const orbit = 2 * Math.PI * ((seconds / CRAFT_SECONDS) % 1);
  const tilt = (PAIR.tiltDeg * Math.PI) / 180;
  const c = Math.cos(orbit), s = Math.sin(orbit);
  // A circle in the pair's plane, going the way the pair turns, tipped about x.
  const craft: Vec3 = [PAIR.range * c, PAIR.range * s * Math.sin(tilt), -PAIR.range * s * Math.cos(tilt)];
  const heading: Vec3 = [-s, c * Math.sin(tilt), -c * Math.cos(tilt)];
  // The red star is in front of the white dwarf when the pair has turned to where the craft stands.
  const stands = Math.atan2(-craft[2], craft[0]);
  const full = 2 * Math.PI;
  const since = (((turn - stands) % full) + full) % full;
  // Each ring goes round the white dwarf at the rate of an orbit of its own radius.
  for (let i = 0; i < RING_COUNT; i++) {
    const r = DISK.in * Math.exp((i + 0.5) * RING_STEP);
    rings[i] = (2 * Math.PI * ((turns * Math.sqrt((1 - MU) / r ** 3)) % 1)) % full;
  }
  return {
    turn,
    craft,
    heading,
    orbit,
    elevation: Math.asin(craft[1] / PAIR.range),
    phase: since / full,
    toEclipse: ((full - since) / full) * (1 / (1 / PAIR_SECONDS - 1 / CRAFT_SECONDS)),
    rings,
    flicker: [wander(seconds, 7.3, 23.1, 61.7), wander(seconds + 500, 3.1, 11.9, 37.3) * 0.5 + 0.5],
  };
}
