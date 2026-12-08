import { STAR } from './pulsar';
import { add, FOV_Y, lookAt, SHOTS, type Shot, type ShotName, type Vec3 } from './layout';

export interface CameraState {
  pos: Vec3;
  /** Column-major mat3: right, up, forward. */
  mat: Float32Array;
  tanFov: number;
  skyGain: number;
}

/** Which craft's picture is shown. Each flies one orbit and holds one framing. */
export type ShotMode = ShotName;
export type Look = '' | 'hole' | 'star';

const mat = new Float32Array(9);

/** Distance from the hole of the craft that flies `mode`, without the idle drift. */
export function stationRange(mode: ShotMode): number {
  const [x, y, z] = SHOTS[mode].pos;
  return Math.hypot(x, y, z);
}

/**
 * Slow handheld-style drift around the current shot, plus pointer parallax.
 * Incommensurate frequencies keep the motion from visibly looping.
 */
export function computeCamera(
  t: number,
  pointerX: number,
  pointerY: number,
  aspect: number,
  mode: ShotMode = 'limb',
  look: Look = '',
  zoom = 1,
  star?: Vec3,
): CameraState {
  const base: Shot = SHOTS[mode];
  // On a tall screen the aim slides over to the shot's own answer for one: fully there by 3:5, not at all by 13:10.
  const narrow = base.tall ? Math.min(1, Math.max(0, (1.3 - aspect) / 0.7)) : 0;
  const aim = base.tall ? (base.target.map((v, i) => v + (base.tall![i] - v) * narrow) as Vec3) : base.target;
  const shot = { ...base, target: aim };
  const sway = shot.sway;
  const pos = add(shot.pos, [
    (Math.sin(t * 0.021) * 3.2 + Math.sin(t * 0.0083 + 1.3) * 1.6 + pointerX * 1.4) * sway,
    (Math.sin(t * 0.017 + 0.7) * 1.1 + pointerY * 0.9) * sway,
    Math.cos(t * 0.013) * 2.4 * sway,
  ]);
  let target = add(shot.target, [
    (Math.sin(t * 0.011 + 2.0) * 1.2 + pointerX * 1.5) * sway,
    (Math.sin(t * 0.009) * 0.6 + pointerY * 1.0) * sway,
    0,
  ]);
  if (look === 'star' && star) target = star;
  else if (look === 'hole') target = [0, 0, 0];
  const b = lookAt(pos, target, Math.sin(t * 0.007) * 0.02 * Math.min(1, sway * 3) + shot.roll);
  mat.set([...b.right, ...b.up, ...b.forward]);

  // Hold the horizontal field of view on narrow (portrait) screens so the
  // composition is cropped less aggressively.
  let tanFov = Math.tan(FOV_Y / 2);
  if (aspect < 1.5) tanFov *= Math.min(2.2, 1.5 / aspect);
  return { pos, mat, tanFov: tanFov / (zoom * shot.zoom), skyGain: shot.sky };
}

/**
 * The pulsar's picture is taken through a long lens from an orbit far out over the star's equator (see STAR in
 * pulsar.ts). It is worked from an eye 46 radii out, which at that lens is as good as infinitely far. The eye
 * keeps to the equator's plane, half a degree off which the beam would miss, and does not drift: the craft's
 * going round is already in the rate the star is seen to turn at.
 */
export function pulsarCamera(aspect: number, zoom = 1): CameraState {
  const pos: Vec3 = [...STAR.eye];
  const b = lookAt(pos, [aspect < 1 ? 0 : -5.5, 0.6, 0], 0.3);
  mat.set([...b.right, ...b.up, ...b.forward]);
  let tanFov = Math.tan(FOV_Y / 2);
  if (aspect < 1.5) tanFov *= Math.min(2.2, 1.5 / aspect);
  return { pos, mat, tanFov: tanFov / (zoom * 1.25), skyGain: 1 };
}
