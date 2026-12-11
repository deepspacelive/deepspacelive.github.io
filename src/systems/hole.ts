import { holeShot, stationRange } from '../scene/camera';
import { clockRate, CRAFT_RADIUS, orbitPeriod, orbitSpeed, RS_SECONDS } from '../scene/orbit';
import { clock, lens, PLAN, wedge, type System } from './system';

/** Pixels per Schwarzschild radius: the two orbits fill the plan. The hole sits a little left of the middle, near the top. */
const K = PLAN.h / 19;
const AT = { x: 2.3 * K, y: 5 * K };
const RINGS = [2.8, 6, 10, 15];
const DEG = 180 / Math.PI;

/**
 * The black hole, its disk and Vesper. Two craft share the design, both on circular orbits: a close one (arc)
 * and a wider, more inclined one (limb).
 */
export const HOLE: System = {
  scene: 'hole',
  label: 'black hole',
  title: 'The hole, its disk and Vesper',
  craft: [
    { label: 'slv-1', title: 'Kestrel SLV-1, on the inner orbit (arc)', shot: 'arc' },
    { label: 'slv-2', title: 'Kestrel SLV-2, on the outer orbit (limb)', shot: 'limb' },
  ],
  cameras: [
    { view: 'wfi', label: 'wfi' },
    {
      view: 'spm',
      label: 'spm',
      scale: {
        title: 'SPM · line shift',
        ticks: ['−30% redder', '0', 'bluer +30%'],
        note: 'Blue: gas coming towards the craft. Red: gas leaving, and everything close to the hole, where light reddens as it climbs away.',
      },
    },
    {
      view: 'tir',
      label: 'tir',
      scale: {
        title: 'TIR · temperature seen',
        ticks: ['1500 K', '4000 K', '6500 K'],
        note: "The gas's own heat. The outer gas is a third as bright as the core, so it stays in view here where the other instruments lose it.",
      },
    },
    {
      view: 'xrm',
      label: 'xrm',
      scale: {
        title: 'XRM · iron line energy',
        ticks: ['4.5 keV', '6.4 keV', '8.3 keV'],
        note: 'The corona hugging the hole, and the inner gas it lights. The outer disk reflects too little to show. Hawking radiation is not in this picture: this hole glows at about 6 × 10⁻¹⁶ K, in waves longer than its own width, far beyond any detector.',
      },
    },
    { view: 'chase', label: 'chase' },
  ],
  card: {
    craft: (shot) => ({ key: shot, label: shot === 'arc' ? 'SLV-1 · Arc orbit' : 'SLV-2 · Limb orbit', rate: clockRate(stationRange(shot)) }),
    cells: [
      ['station', 'Orbit'], ['range', 'Range'], ['elev', 'Elevation'],
      ['speed', 'Speed'], ['period', 'Period'], ['phase', 'Phase'],
      ['lens', 'Lens'], ['rate', 'Clock rate'], ['lag', 'Behind'],
    ],
    read: ({ cam, aspect, shot, orbitPhase, mission }, rate) => {
      const range = Math.hypot(...cam.pos);
      return {
        station: [shot, 'circular'],
        range: [range.toFixed(2), 'rs'],
        elev: [(Math.asin(cam.pos[1] / range) * DEG).toFixed(1), '°'],
        // Speed and period belong to the orbit; only the range follows the camera's drift.
        speed: [orbitSpeed(CRAFT_RADIUS[holeShot(shot)]).toFixed(3), 'c'],
        period: [((orbitPeriod(CRAFT_RADIUS[holeShot(shot)]) * RS_SECONDS) / 3600).toFixed(1), 'h'],
        phase: [((((orbitPhase * DEG) % 360) + 360) % 360).toFixed(3), '°'],
        lens: lens(cam, aspect),
        rate: [`×${rate.toFixed(3)}`],
        // A clock in orbit runs slow against one far away, more so the closer in it is. Both count from
        // deployment, so the gap is the same for everyone who opens the page and keeps growing between visits.
        lag: [clock(mission * (1 - rate))],
      };
    },
    plan: {
      caption: 'Orbit plan',
      // Seen from above, upright: the hole near the top, +z (toward the craft) running down, +x to the right.
      mount: (svg) => {
        const at = `cx="${AT.x.toFixed(1)}" cy="${AT.y.toFixed(1)}"`;
        svg.innerHTML =
          RINGS.map((r, i) => `<circle class="ring" ${at} r="${(r * K).toFixed(1)}" opacity="${i % 3 === 0 ? 0.5 : 0.22}"/>`).join('') +
          `<circle class="orbit accent" ${at} r="0" stroke-dasharray="5 4" opacity=".7"/><path class="cone"/>` +
          `<circle class="hole accent" ${at} r="${K.toFixed(1)}" fill="#050506" stroke-width="1.2"/><circle class="dot" r="1.9"/>`;
        const orbit = svg.querySelector('.orbit') as SVGCircleElement;
        const cone = svg.querySelector('.cone') as SVGPathElement;
        const dot = svg.querySelector('.dot') as SVGCircleElement;
        return ({ cam, aspect, orbitPhase }) => {
          const px = AT.x + cam.pos[0] * K;
          const py = AT.y + cam.pos[2] * K;
          dot.setAttribute('cx', px.toFixed(1));
          dot.setAttribute('cy', py.toFixed(1));
          // The orbit, seen from above: its dashes run the way the craft is going.
          const r = Math.hypot(cam.pos[0], cam.pos[2]) * K;
          orbit.setAttribute('r', r.toFixed(1));
          orbit.setAttribute('stroke-dashoffset', (-orbitPhase * r).toFixed(1));
          cone.setAttribute('d', wedge(cam, aspect, px, py));
        };
      },
    },
    light: 'PHOT · disk light · 30 s',
    sound: 'PWS · plasma wave · mast whiskers',
  },
};
