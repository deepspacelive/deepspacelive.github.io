import { CRAFT_SECONDS, CRAFT_SPEED, DISK, DONOR, MU, PAIR, PAIR_SECONDS, SEPARATION_KM } from '../scene/dwarf';
import { lens, PLAN, wedge, type System } from './system';

const DEG = 180 / Math.PI;
/** The plan is to scale: the craft's orbit reaches nearly to its sides, and the pair is the small thing in the middle. */
const K = 37 / PAIR.range;
const AT = { x: PLAN.w / 2, y: 62 };

/** The white dwarf and the red star it feeds on: two stars, a disk and a stream, watched from an orbit round both. */
export const DWARF: System = {
  scene: 'dwarf',
  label: 'white dwarf',
  title: 'A white dwarf taking gas from the star that goes round it',
  craft: [{ label: 'slv-4', title: 'Kestrel SLV-4, in orbit round the pair' }],
  cameras: [
    { view: 'wfi', label: 'wfi' },
    {
      view: 'spm',
      label: 'spm',
      scale: {
        title: 'SPM · line shift',
        ticks: ['−0.6% redder', '0', 'bluer +0.6%'],
        note: 'Blue: coming towards the craft. Red: going away. The disk’s gas goes round the white dwarf faster the nearer in, up to an eightieth of the speed of light, so one side of the disk is blue and the other red, deepest at the middle. The red star is carried round far slower, and hardly shows a colour.',
      },
    },
    {
      view: 'tir',
      label: 'tir',
      scale: {
        title: 'TIR · temperature seen',
        ticks: ['2500 K', '5250 K', '8000 K'],
        note: 'Between outbursts the disk is hardly warmer than the red star: 4000 to 5000 K against 3400 K. What stands out is the spot where the stream strikes the rim, at 12,000 K off the top of the scale, and the gas it heats, carried on round the rim as it cools. The white dwarf is off the scale too.',
      },
    },
    {
      view: 'xrm',
      label: 'xrm',
      scale: {
        title: 'XRM · X-ray brightness',
        ticks: ['dark', '', 'bright'],
        note: 'One point. Gas arrives at the white dwarf going round it at 3900 kilometres a second and has to stop: the belt where it is braked is at a hundred million kelvin, and nothing else here is hot enough to shine in X-rays. When the red star passes in front, the point goes out.',
      },
    },
    { view: 'chase', label: 'chase' },
  ],
  card: {
    // It is far enough out that its clock runs slow by less than a part in a million.
    craft: () => ({ key: 'slv-4', label: 'SLV-4 · Round the pair', rate: 1 - (1.5 * 1.4766 * (PAIR.m1 + PAIR.m2)) / (PAIR.range * SEPARATION_KM) }),
    cells: [
      ['station', 'Orbit'], ['range', 'Range'], ['elev', 'Elevation'],
      ['period', 'Pair turn'], ['phase', 'Phase'], ['eclipse', 'Eclipse'],
      ['lens', 'Lens'], ['speed', 'Speed'], ['round', 'Round'],
    ],
    read: ({ cam, aspect, dwarf }) => ({
      station: ['round both', `tilted ${PAIR.tiltDeg}°`],
      range: [((PAIR.range * SEPARATION_KM) / 1e6).toFixed(2), '×10⁶ km'],
      elev: [dwarf ? (dwarf.elevation * DEG).toFixed(1) : '—', '°'],
      period: [PAIR.hours.toFixed(1), 'h'],
      // Counted from the red star's passing in front of the white dwarf, as the craft sees it.
      phase: [dwarf ? dwarf.phase.toFixed(3) : '—'],
      eclipse: [dwarf ? (dwarf.toEclipse / 60).toFixed(0) : '—', 'min'],
      lens: lens(cam, aspect),
      speed: [(CRAFT_SPEED * 299792.458).toFixed(0), 'km/s'],
      round: [(CRAFT_SECONDS / 3600).toFixed(1), 'h'],
    }),
    plan: {
      caption: 'Orbit plan',
      // Seen from above the pair's plane, fixed to the sky: the two stars going round the point between them,
      // and the craft on its wider, tilted orbit round both.
      mount: (svg) => {
        const at = `cx="${AT.x.toFixed(1)}" cy="${AT.y}"`;
        const R = PAIR.range * K;
        svg.innerHTML =
          `<ellipse class="orbit accent" ${at} rx="${R.toFixed(1)}" ry="${(R * Math.cos(PAIR.tiltDeg / DEG)).toFixed(1)}" stroke-dasharray="5 4" opacity=".7"/>` +
          `<circle class="ring" ${at} r="${(0.5 * R).toFixed(1)}" opacity=".22"/><path class="cone"/>` +
          `<circle class="donor" r="${(DONOR.side * K).toFixed(1)}" opacity=".8"/>` +
          `<circle class="hole accent" r="${(DISK.out * K).toFixed(1)}" fill="#050506" stroke-width="1.2"/><circle class="dot" r="1.9"/>`;
        const donor = svg.querySelector('.donor') as SVGCircleElement;
        const disk = svg.querySelector('.hole') as SVGCircleElement;
        const cone = svg.querySelector('.cone') as SVGPathElement;
        const dot = svg.querySelector('.dot') as SVGCircleElement;
        const put = (el: SVGCircleElement, x: number, z: number): void => {
          el.setAttribute('cx', (AT.x + x * K).toFixed(1));
          el.setAttribute('cy', (AT.y + z * K).toFixed(1));
        };
        return ({ cam, aspect, dwarf }) => {
          if (!dwarf) return;
          // The red star lies along (cos, 0, -sin) of the pair's turn from the white dwarf; the two go round the point between.
          const c = Math.cos(dwarf.turn), s = Math.sin(dwarf.turn);
          put(disk, -MU * c, MU * s);
          put(donor, (1 - MU) * c, -(1 - MU) * s);
          put(dot, cam.pos[0], cam.pos[2]);
          cone.setAttribute('d', wedge(cam, aspect, AT.x + cam.pos[0] * K, AT.y + cam.pos[2] * K));
        };
      },
    },
    light: 'PHOT · the pair’s light · 30 s',
    sound: 'PHOT · the pair’s light, sped up',
  },
};

/** How long the red star takes to cross the white dwarf as the craft sees it, in minutes: the white dwarf's eclipse, when the craft is low enough to see one. */
export const ECLIPSE_MINUTES = ((2 * Math.asin(DONOR.side)) / (2 * Math.PI)) * (PAIR_SECONDS / 60);
