import type { Vec3 } from './layout';

/** The pulsar turns once in this many seconds. */
export const PULSAR_PERIOD = 23.5;
/**
 * Its magnetic axis lies square across the axis it turns about. A craft that is to stay where the beam can
 * reach it has to stay at one latitude, and the only latitude an orbit can hold is the equator: so the beam
 * must sweep the equator, and both poles' beams then cross the craft, one after the other, in every turn.
 */
export const PULSAR_TILT = Math.PI / 2;
/**
 * The star itself. Lengths in the picture are counted in its Schwarzschild radius (`rsKm` kilometres): `radius`
 * is its surface. `poleGauss` is the field at the magnetic poles, `kelvin` the surface at its warmest.
 *
 * The craft is `rangeKm` off. The picture is worked from `eye`, far nearer: through the long lens the craft
 * carries, the star from there is the star from the craft, to well within a pixel, and the arithmetic stays in
 * numbers of ordinary size.
 */
export const STAR = { suns: 1.4, rsKm: 2.953 * 1.4, radius: 2.9, poleGauss: 2.6e13, kelvin: 1e5, rangeKm: 300_000, eye: [0, 0, 46.3] as Vec3 };
/**
 * The craft's telescope: its mirror's width in metres, and the finest angle it tells apart in visible light
 * (one standard deviation of the blur a point is spread into: 0.45 of the wavelength over the width), in radians.
 */
export const TELESCOPE = { metres: 0.5, blur: (0.45 * 550e-9) / 0.5 };
/** The craft's distance, in the picture's unit. */
export const CRAFT_RANGE = STAR.rangeKm / STAR.rsKm;
/** The craft's orbit: a circle over the star's equator, the same way round as the star turns. Seconds for one round, and its speed against light's. */
export const ORBIT_SECONDS = 2 * Math.PI * Math.sqrt((STAR.rangeKm * 1000) ** 3 / (1.32712e20 * STAR.suns));
export const ORBIT_SPEED = (2 * Math.PI * STAR.rangeKm) / ORBIT_SECONDS / 299792.458;
/**
 * How long the star takes to turn once as the craft sees it. The craft goes round the same way, so the star
 * has a little further to turn before the same face comes back.
 */
export const SEEN_PERIOD = 1 / (1 / PULSAR_PERIOD - 1 / ORBIT_SECONDS);
/** Half the radio beam's width, in radians (one standard deviation of its profile). */
export const BEAM_SIGMA = 0.0087;
/** How long the beam takes to cross the craft, in seconds (one standard deviation). */
export const PULSE_SIGMA = BEAM_SIGMA / (((2 * Math.PI) / SEEN_PERIOD) * Math.sin(PULSAR_TILT));

export interface PulsarState {
  /** How far the star has turned as the craft sees it, in radians. */
  spin: number;
  /** How far round its orbit the craft has gone, in radians: the sky behind the star has turned by as much. */
  orbit: number;
  /** The magnetic axis, in the picture's axes. */
  axis: Vec3;
  /** Which end of that axis is the nearer to pointing at the craft: 1 or -1. */
  side: number;
  /** How much of a radio beam falls on the craft: 1 with a pole dead on, 0 for nearly all of each turn. */
  pulse: number;
  /** The field's strength at the craft against its least there: 1 over the magnetic equator, 2 over a pole. */
  field: number;
  /** Seconds until a pole next sweeps over the craft; null while the star is held still. */
  toPulse: number | null;
  /** How many turns the star has made, as the craft sees it, and how far through this one it is (0..1). */
  turn: number;
  phase: number;
  /** The number of the pulse that comes next: two to a turn, counted from deployment. */
  nextPulse: number;
}

/**
 * How strong pulse number `n` is against the usual: no two are alike, and a real pulsar's vary by a factor of a
 * few from one to the next. The radio record's shader works the same sum (see pulseGain in pulsar.frag.glsl),
 * so what is drawn and what is heard are the same pulse.
 */
export function pulseGain(n: number): number {
  const s = (Math.imul(n, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return Math.exp(((((w >>> 22) ^ w) >>> 0) / 4294967295 - 0.5) * 0.9);
}

/**
 * Where the star's field stands for a craft at `eye`, `seconds` after deployment. The picture is drawn from the
 * craft's moving seat, so the star turns at the rate the craft sees. `turning` is false for a frozen picture,
 * which has no next pulse to wait for and whose sky is not turned.
 */
export function pulsarState(seconds: number, eye: Vec3, turning: boolean): PulsarState {
  const turn = 2 * Math.PI;
  const spin = (turn * (seconds % SEEN_PERIOD)) / SEEN_PERIOD;
  const c = Math.cos(spin), s = Math.sin(spin);
  const ca = Math.cos(PULSAR_TILT), sa = Math.sin(PULSAR_TILT);
  const axis: Vec3 = [sa * c, ca, -sa * s];
  const range = Math.hypot(...eye);
  const facing = (axis[0] * eye[0] + axis[1] * eye[1] + axis[2] * eye[2]) / range;
  const off = Math.acos(Math.min(1, Math.abs(facing))) / BEAM_SIGMA;
  // One end of the axis comes nearest the craft when it has turned to the craft's own longitude, and the other
  // end half a turn later.
  const due = Math.atan2(-eye[2], eye[0]);
  const wait = (((due - spin) % Math.PI) + Math.PI) % Math.PI;
  return {
    spin,
    orbit: turning ? (turn * (seconds % ORBIT_SECONDS)) / ORBIT_SECONDS : 0,
    axis,
    side: facing < 0 ? -1 : 1,
    pulse: Math.exp(-0.5 * off * off),
    // A dipole's field, at a fixed distance, goes as the root of 1 + 3 cos² of the angle from its axis.
    field: Math.sqrt(1 + 3 * facing * facing),
    toPulse: turning ? (wait / turn) * SEEN_PERIOD : null,
    turn: Math.floor(seconds / SEEN_PERIOD),
    phase: spin / turn,
    // The poles cross the craft a quarter and three quarters of the way through each turn.
    nextPulse: Math.floor((seconds / SEEN_PERIOD - 0.25) * 2) + 1,
  };
}
