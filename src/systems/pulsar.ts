import { CRAFT_RANGE, ORBIT_SECONDS, ORBIT_SPEED, PULSAR_PERIOD, STAR } from '../scene/pulsar';
import { PLAN, wedge, type System } from './system';

const DEG = 180 / Math.PI;
const AT = { x: PLAN.w / 2, y: 40 };

/** The pulsar: one star, one craft. Its instruments sit in the hole's slots under names of their own. */
export const PULSAR: System = {
  scene: 'pulsar',
  label: 'pulsar',
  title: 'A slow, strongly magnetised neutron star',
  craft: [{ label: 'slv-3', title: 'Kestrel SLV-3, in orbit over the pulsar’s equator' }],
  cameras: [
    { view: 'wfi', label: 'nac' },
    {
      view: 'spm',
      label: 'pol',
      scale: {
        title: 'POL · field direction',
        ticks: ['0°', '90°', '180°'],
        note: "Light leaves this surface polarised across the magnetic field, and in a field this strong it keeps turning with the field for some seven star-radii on its way out. The angle measured is the field's direction up there: the colour, and the bars laid along it. Grey, and the bars short, where the light is hardly polarised.",
      },
    },
    {
      view: 'tir',
      label: 'rad',
      scale: {
        title: 'RAD · radio power, turn by turn',
        ticks: ['start of turn', 'half', 'end'],
        note: "Not a picture: the craft's radio receiver is the two whiskers on its mast, and two wires make no image. Each line is one turn of the star, the newest at the bottom and still being written; up from the line is the power coming in. The two spikes are the two poles' beams crossing the craft, a twelfth of a second each. No two are the same height, and each is the click in the sound.",
      },
    },
    {
      view: 'xrm',
      label: 'xrm',
      scale: {
        title: 'XRM · cyclotron line energy',
        ticks: ['0.07 keV', '0.10', '0.13 keV'],
        note: "Protons circling in the field take a bite out of the X-ray spectrum at an energy set by the field's strength: 1.3 × 10¹³ gauss round the magnetic equator, twice that at the poles. Brightness is the X-ray glow: the warm poles, and the two pinpoint caps where the beams' currents land.",
      },
    },
    { view: 'chase', label: 'chase' },
  ],
  card: {
    // Its clock runs slow by the star's gravity and by its own speed: together, three parts in a hundred thousand.
    craft: () => ({ key: 'slv-3', label: 'SLV-3 · Equatorial orbit', rate: Math.sqrt(1 - 1.5 / CRAFT_RANGE) }),
    cells: [
      ['station', 'Orbit'], ['range', 'Range'], ['speed', 'Speed'],
      ['period', 'Period'], ['turn', 'Star turn'], ['pulse', 'Next pulse'],
      ['lens', 'Lens'], ['field', 'Field'], ['rate', 'Clock rate'],
    ],
    read: ({ cam, aspect, pulsar }, rate) => {
      // The picture is worked from a stand-in eye far nearer than the craft (see STAR): the lens that shows the
      // star this size from the craft is longer, and its field narrower, by as much as the craft is further off.
      const far = CRAFT_RANGE / Math.hypot(...cam.pos);
      const across = (2 * Math.atan(cam.tanFov * aspect) * DEG) / far;
      // A dipole's field falls as the cube of the distance; `field` is how it stands against its least there.
      const gauss = pulsar ? (STAR.poleGauss / 2) * (STAR.radius / CRAFT_RANGE) ** 3 * pulsar.field : 0;
      return {
        station: ['equatorial', 'circular'],
        range: [(STAR.rangeKm / 1000).toFixed(0), '×10³ km'],
        speed: [ORBIT_SPEED.toFixed(4), 'c'],
        period: [(ORBIT_SECONDS / 60).toFixed(1), 'min'],
        turn: [PULSAR_PERIOD.toFixed(1), 's'],
        pulse: [pulsar?.toPulse != null ? pulsar.toPulse.toFixed(1) : '—', 's'],
        lens: [((12 / cam.tanFov) * far / 1000).toFixed(1), `m · ${across.toFixed(2)}°`],
        field: [gauss.toFixed(1), 'G'],
        rate: [`×${rate.toFixed(5)}`],
      };
    },
    plan: {
      caption: 'Orbit plan',
      // Seen from above the axis the star turns about: the craft's orbit, the star at its middle, and the magnetic
      // axis going round. A pulse comes each time the axis sweeps over the craft. The orbit is to scale; the star,
      // a four-thousandth of it across, is not.
      mount: (svg) => {
        const at = `cx="${AT.x.toFixed(1)}" cy="${AT.y}"`;
        const R = 78;
        svg.innerHTML =
          `<circle class="ring" ${at} r="${(R / 2).toFixed(1)}" opacity=".22"/>` +
          `<circle class="orbit accent" ${at} r="${R}" stroke-dasharray="5 4" opacity=".7"/>` +
          '<path class="axis" opacity=".7"/><path class="cone"/>' +
          `<circle class="hole accent" ${at} r="2.2" fill="#050506" stroke-width="1.2"/><circle class="dot" r="1.9"/>`;
        const orbit = svg.querySelector('.orbit') as SVGCircleElement;
        const axis = svg.querySelector('.axis') as SVGPathElement;
        const cone = svg.querySelector('.cone') as SVGPathElement;
        const dot = svg.querySelector('.dot') as SVGCircleElement;
        return ({ cam, aspect, pulsar, orbitPhase }) => {
          const flat = Math.hypot(cam.pos[0], cam.pos[2]);
          const px = AT.x + (cam.pos[0] / flat) * R;
          const py = AT.y + (cam.pos[2] / flat) * R;
          dot.setAttribute('cx', px.toFixed(1));
          dot.setAttribute('cy', py.toFixed(1));
          // The orbit's dashes run the way the craft is going.
          orbit.setAttribute('stroke-dashoffset', (-orbitPhase * R).toFixed(1));
          cone.setAttribute('d', wedge(cam, aspect, px, py));
          if (!pulsar) return;
          // Both ends of the axis, far past the edge of the plan.
          const [ax, , az] = pulsar.axis;
          axis.setAttribute('d', `M${(AT.x - ax * 160).toFixed(1)} ${(AT.y - az * 160).toFixed(1)}L${(AT.x + ax * 160).toFixed(1)} ${(AT.y + az * 160).toFixed(1)}`);
        };
      },
    },
    light: 'PHOT · star light · 30 s',
    sound: 'MAG · PWS · field and radio',
  },
};
