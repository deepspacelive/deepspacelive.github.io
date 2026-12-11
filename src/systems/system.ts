import type { Config, ViewName } from '../config';
import type { CameraState, ShotMode } from '../scene/camera';
import type { DwarfState } from '../scene/dwarf';
import type { PulsarState } from '../scene/pulsar';
import type { RingState } from '../scene/ring';

/**
 * A system on watch, described once for everything that shows it: the title bar lists it and its craft, the
 * craft's card lists its cameras and fills its readouts, and the key under the title bar explains each map.
 * Adding a system is adding one of these.
 */
export interface System {
  scene: Config['scene'];
  /** Its entry in the title bar, and the line under it in the list of systems. */
  label: string;
  title: string;
  /** The craft deployed here. A craft is picked by the framing it flies; one alone here has none to pick. */
  craft: { label: string; title: string; shot?: ShotMode }[];
  /** The cameras a craft here can be asked for, in the card's order. */
  cameras: Camera[];
  card: Card;
}

export interface Camera {
  view: ViewName;
  /** The name its tab wears. */
  label: string;
  /** The key shown while its map is on screen; a camera that takes a plain picture has none. */
  scale?: { title: string; ticks: [string, string, string]; note: string };
}

/** What one frame gives the card to read. */
export interface Reading {
  cam: CameraState;
  aspect: number;
  shot: ShotMode;
  /** How far round its orbit the craft has gone, in radians. */
  orbitPhase: number;
  /** Where the pulsar's field stands; null anywhere else. */
  pulsar: PulsarState | null;
  /** Where the white dwarf's pair and the craft stand; null anywhere else. */
  dwarf: DwarfState | null;
  /** Where the ring and the craft stand; null anywhere else. */
  ring: RingState | null;
  /** Seconds since deployment, on a clock far away. */
  mission: number;
}

/** A readout: its figure and, after it in small letters, its unit. */
export type Figure = [value: string, unit?: string];

/** What the observer card shows at a system. The card's frame is the same everywhere; this is what fills it. */
export interface Card {
  /** Who is on watch: a key for its own record, the line that names it, and how fast its clock runs against one far away. */
  craft(shot: ShotMode): { key: string; label: string; rate: number };
  /** The nine readouts, row by row: a key and the name it is shown under. */
  cells: readonly (readonly [key: string, label: string])[];
  /** Their figures for this frame, by key. */
  read(r: Reading, rate: number): Record<string, Figure>;
  /** The small map beside the craft: its name, and a function that draws its fixed parts and returns the one that moves the rest. */
  plan: { caption: string; mount(svg: SVGSVGElement): (r: Reading) => void };
  /** What the photometer's curve is of. */
  light: string;
  /** Which of the craft's instruments the sound is. */
  sound: string;
}

/** The plan's drawing area, in its own units. */
export const PLAN = { w: 82, h: 140 };

/** The lens the picture is taken through, as a 35 mm equivalent (a 24 mm tall frame behind the same field) and its width in degrees. */
export function lens(cam: CameraState, aspect: number): Figure {
  const across = 2 * Math.atan(cam.tanFov * aspect) * (180 / Math.PI);
  return [(12 / cam.tanFov).toFixed(0), `mm · ${across.toFixed(0)}°`];
}

/** The wedge of the plan that is inside the picture, from the craft at (px, py): the plan looks down, +z down the page. */
export function wedge(cam: CameraState, aspect: number, px: number, py: number): string {
  const heading = Math.atan2(cam.mat[8], cam.mat[6]);
  const half = Math.atan(cam.tanFov * aspect);
  const edge = (a: number): string => `${(px + Math.cos(heading + a) * 150).toFixed(1)} ${(py + Math.sin(heading + a) * 150).toFixed(1)}`;
  return `M${edge(-half)}L${px.toFixed(1)} ${py.toFixed(1)}L${edge(half)}`;
}

/** Elapsed time as hh:mm:ss, with a day count in front once it passes a day. */
export const clock = (seconds: number): string => {
  const s = Math.floor(seconds);
  const two = (n: number): string => String(n).padStart(2, '0');
  const days = Math.floor(s / 86400);
  return `${days > 0 ? `${days}d ` : ''}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};
