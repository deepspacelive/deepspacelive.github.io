import { isRingPost, postOrbit, RING, SHADES, SPIN_SECONDS, SPIN_SPEED, type RingPost } from '../scene/ring';
import { lens, PLAN, wedge, type Figure, type System } from './system';

const DEG = 180 / Math.PI;
const AT = { x: PLAN.w / 2, y: 46 };
/** Pixels per megametre on the plan: the ring nearly fills its width. */
const K = 36 / RING.radius;
const NAMES: Record<RingPost, [key: string, label: string, orbit: string]> = {
  floor: ['slv-5', 'SLV-5 · Floor orbit', 'floor'],
  rim: ['slv-6', 'SLV-6 · Rim orbit', 'rim'],
  under: ['slv-9', 'SLV-9 · Outside orbit', 'outside'],
  wall: ['slv-10', 'SLV-10 · On the rim wall', 'on the wall'],
};
const post = (shot: string): RingPost => (isRingPost(shot) ? shot : 'floor');

/** The ring: a built world round a star, watched by four craft: three on free orbits of their own, and one that the ring has caught. */
export const RING_SYSTEM: System = {
  scene: 'ring',
  label: 'ring',
  title: 'A ring built round a star, with a world on its inner face',
  craft: [
    { label: 'slv-5', title: 'Kestrel SLV-5, forty thousand kilometres over the floor', shot: 'floor' },
    { label: 'slv-6', title: 'Kestrel SLV-6, 1.7 million kilometres over the floor', shot: 'rim' },
    { label: 'slv-9', title: 'Kestrel SLV-9, outside the ring, in the shadow of its back', shot: 'under' },
    { label: 'slv-10', title: 'Kestrel SLV-10, caught by the rim wall and carried round with the ring, on a ledge over the floor', shot: 'wall' },
  ],
  cameras: [
    { view: 'wfi', label: 'wfi' },
    {
      view: 'spm',
      label: 'spm',
      scale: {
        title: 'SPM · line shift',
        ticks: ['−0.5% redder', '0', 'bluer +0.5%'],
        note: `The floor goes round at ${(SPIN_SPEED * 1000).toFixed(0)} kilometres a second, forty times faster than anything in orbit there. Blue: floor coming towards the craft. Red: floor going away. The shades go round much slower, and show nearly grey.`,
      },
    },
    {
      view: 'tir',
      label: 'tir',
      scale: {
        title: 'TIR · temperature',
        ticks: ['50 K', '200 K', '350 K'],
        note: 'The floor’s own warmth. Day and night differ by a few degrees, cloud tops and high ground are colder, and the back of the ring, which never sees the star, is near the cold of space.',
      },
    },
    {
      view: 'xrm',
      label: 'xrm',
      scale: {
        title: 'XRM · X-ray glow',
        ticks: ['faint', '', 'bright'],
        note: 'Nothing here gives X-rays but the star’s thin outer air, a million degrees hot. The ring, the shades and the floor are dark.',
      },
    },
    { view: 'chase', label: 'chase' },
  ],
  card: {
    // The star's pull and the craft's speed slow its clock by a part in a hundred million: not worth a figure.
    craft: (shot) => ({ key: NAMES[post(shot)][0], label: NAMES[post(shot)][1], rate: 1 }),
    cells: [
      ['station', 'Orbit'], ['height', 'Over floor'], ['ground', 'Floor speed'],
      ['hour', 'Hour below'], ['light', 'Star showing'], ['period', 'Period'],
      ['lens', 'Lens'], ['across', 'Off middle'], ['turn', 'Ring turns'],
    ],
    read: ({ cam, aspect, ring }): Record<string, Figure> => {
      if (!ring) return {};
      const orbit = postOrbit(ring.post);
      const hh = Math.floor(ring.hour), mm = Math.floor((ring.hour - hh) * 60);
      return {
        station: [NAMES[ring.post][2], ring.post === 'wall' ? 'carried' : 'circular'],
        // Outside the ring the craft is under the floor: below zero, as the ring's own count has it.
        height: [`${ring.height < 0 ? '−' : ''}${Math.abs(ring.height * 1000).toFixed(0)}`, 'km'],
        ground: [(ring.ground * 1000).toFixed(0), 'km/s'],
        hour: ring.post === 'under' ? ['—'] : [`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`],
        light: ring.post === 'under' ? ['0', '% · shadow'] : [(ring.lit * 100).toFixed(0), '%'],
        period: [(orbit.seconds / 86400).toFixed(0), 'd'],
        lens: lens(cam, aspect),
        across: [(ring.axial * 1000).toFixed(0), 'km'],
        turn: [(SPIN_SECONDS / 86400).toFixed(2), 'd'],
      };
    },
    plan: {
      caption: 'Ring plan',
      // Seen from along the axis the ring turns about: the ring, the shades going round inside it, the star at
      // the middle and the craft. To scale, but for the star and the ring's thickness.
      mount: (svg) => {
        const at = `cx="${AT.x.toFixed(1)}" cy="${AT.y}"`;
        const rs = SHADES.radius * K;
        const pitch = (2 * Math.PI * rs) / SHADES.count;
        svg.innerHTML =
          `<circle class="ring" ${at} r="${(RING.radius * K).toFixed(1)}" opacity=".6"/>` +
          `<circle class="shades accent" ${at} r="${rs.toFixed(2)}" stroke-dasharray="${(pitch / 2).toFixed(3)} ${(pitch / 2).toFixed(3)}" opacity=".8"/>` +
          '<path class="cone"/>' +
          `<circle class="hole accent" ${at} r="1.6" fill="currentColor" stroke-width="1"/><circle class="dot" r="1.9"/>`;
        const shades = svg.querySelector('.shades') as SVGCircleElement;
        const cone = svg.querySelector('.cone') as SVGPathElement;
        const dot = svg.querySelector('.dot') as SVGCircleElement;
        return ({ cam, aspect, ring }) => {
          if (!ring) return;
          const r = ring.rho * K;
          const px = AT.x + Math.cos(ring.theta) * r;
          const py = AT.y + Math.sin(ring.theta) * r;
          dot.setAttribute('cx', px.toFixed(1));
          dot.setAttribute('cy', py.toFixed(1));
          // The plates' leading edges stand at the craft's angle less where it stands against their pattern.
          shades.setAttribute('transform', `rotate(${((ring.theta - ring.shade) * DEG).toFixed(2)} ${AT.x.toFixed(1)} ${AT.y})`);
          cone.setAttribute('d', wedge(cam, aspect, px, py));
        };
      },
    },
    light: 'PHOT · frame light · 30 s',
    sound: 'PWS · plasma wave · mast whiskers',
  },
};
