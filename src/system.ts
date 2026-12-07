import { SHOTS } from './scene/layout';
import { CRAFT_RADIUS, clockRate, craftPhase, HOLE_MASS_SUNS, missionSeconds, orbitPeriod, orbitSpeed, RS_SECONDS, STAR_NODE, STAR_RADIUS, STAR_TILT, starState } from './scene/orbit';
import { createSheet, entries, type Sheet } from './sheet';

// The disk, as scene.frag.glsl draws it: its two edges in rs, and the gas temperature at the inner one.
const DISK = { in: 3, out: 15, kelvin: 6000 };
/** Light caught by the hole: anything passing within sqrt(27)/2 rs. That is the radius of the shadow. */
const SHADOW = Math.sqrt(27) / 2;
/** One Schwarzschild radius of this hole, in kilometres and in astronomical units. */
const RS_KM = RS_SECONDS * 299792.458;
const RS_AU = RS_KM / 149597870.7;

const hours = (r: number): number => (orbitPeriod(r) * RS_SECONDS) / 3600;
const rimKelvin = DISK.kelvin * (DISK.in / DISK.out) ** 0.75;

/** The published work each part of the page rests on: who and when, title, where, link. The numbers in the text point here. */
const REFS: [string, string, string, string][] = [
  ['Luminet, J.-P. (1979)', 'Image of a spherical black hole with thin accretion disk', 'Astronomy & Astrophysics 75, 228', 'https://ui.adsabs.harvard.edu/abs/1979A%26A....75..228L/abstract'],
  ['Synge, J. L. (1966)', 'The escape of photons from gravitationally intense stars', 'Monthly Notices of the RAS 131, 463', 'https://doi.org/10.1093/mnras/131.3.463'],
  ['Event Horizon Telescope Collaboration (2019)', 'First M87 Event Horizon Telescope results. I. The shadow of the supermassive black hole', 'Astrophysical Journal Letters 875, L1', 'https://doi.org/10.3847/2041-8213/ab0ec7'],
  ['Event Horizon Telescope Collaboration (2022)', 'First Sagittarius A* Event Horizon Telescope results. I. The shadow of the supermassive black hole in the center of the Milky Way', 'Astrophysical Journal Letters 930, L12', 'https://doi.org/10.3847/2041-8213/ac6674'],
  ['Shakura, N. I. & Sunyaev, R. A. (1973)', 'Black holes in binary systems. Observational appearance', 'Astronomy & Astrophysics 24, 337', 'https://ui.adsabs.harvard.edu/abs/1973A%26A....24..337S/abstract'],
  ['Balbus, S. A. & Hawley, J. F. (1991)', 'A powerful local shear instability in weakly magnetized disks', 'Astrophysical Journal 376, 214', 'https://doi.org/10.1086/170270'],
  ['Hawking, S. W. (1974)', 'Black hole explosions?', 'Nature 248, 30', 'https://doi.org/10.1038/248030a0'],
  ['Hills, J. G. (1975)', 'Possible power source of Seyfert galaxies and QSOs', 'Nature 254, 295', 'https://doi.org/10.1038/254295a0'],
  ['GRAVITY Collaboration (2018)', 'Detection of the gravitational redshift in the orbit of the star S2 near the Galactic centre massive black hole', 'Astronomy & Astrophysics 615, L15', 'https://doi.org/10.1051/0004-6361/201833718'],
  ['Miniutti, G. et al. (2019)', 'Nine-hour X-ray quasi-periodic eruptions from a low-mass black hole galactic nucleus', 'Nature 573, 381', 'https://doi.org/10.1038/s41586-019-1556-x'],
  ['Linial, I. & Metzger, B. D. (2023)', 'EMRI + TDE = QPE: periodic X-ray flares from star–disk collisions in galactic nuclei', 'Astrophysical Journal 957, 34', 'https://doi.org/10.3847/1538-4357/acf65b'],
  ['Tanaka, Y. et al. (1995)', 'Gravitationally redshifted emission implying an accretion disk and massive black hole in the active galaxy MCG–6–30–15', 'Nature 375, 659', 'https://doi.org/10.1038/375659a0'],
  ['Vessot, R. F. C. et al. (1980)', 'Test of relativistic gravitation with a space-borne hydrogen maser', 'Physical Review Letters 45, 2081', 'https://doi.org/10.1103/PhysRevLett.45.2081'],
];

/** A raised number in the text that leads to its entry in the references. */
const cite = (...ns: number[]): string => `<sup class="cite">${ns.map((n) => `<button type="button" data-ref="${n}" aria-label="Reference ${n}">${n}</button>`).join(' ')}</sup>`;

const references = (): string =>
  '<ol class="refs">' +
  REFS.map(([who, title, where, url], i) => `<li id="ref-${i + 1}">${who}. <a href="${url}" target="_blank" rel="noopener">${title}</a>${title.endsWith('?') ? '' : '.'} <i>${where}</i>.</li>`).join('') +
  '</ol>';

const HOLE: [string, string][] = [
  ['Mass', 'A hundred million suns. That is an ordinary weight for the hole at the middle of a large galaxy: over twenty times the one in our own, and a sixtieth of the one in M87.'],
  ['Horizon', `Its radius, rs, is ${(RS_KM / 1e6).toFixed(0)} million kilometres: ${(RS_SECONDS / 60).toFixed(0)} minutes at the speed of light. Every distance on this page is counted in it. Nothing is drawn at the horizon, since nothing comes out.`],
  ['Shadow', `The dark disc in the picture is not the horizon. Light that passes within ${SHADOW.toFixed(1)} rs is caught, so the hole looks ${SHADOW.toFixed(1)} times its size. The thin bright line round the dark is light that went round the hole before it left.${cite(2)}`],
  ['Pull', 'To hold still ten radii out would take over a hundred and fifty gravities, so nothing does: everything here is in orbit, and an orbit is weightless. The tide is gentle. A hole this heavy would pull a star like the Sun apart only inside about 1.1 rs, and a craft not at all.' + cite(8)],
  ['Spin', 'None. A real hole of this kind almost certainly spins, which would draw the inner edge of the disk closer and flatten one side of the shadow. The paths of light here are worked for a hole that does not.'],
  ['Its own glow', 'A hole radiates by itself, the colder the heavier. This one is at about 6 × 10⁻¹⁶ K, colder than anything else there is, in waves longer than the hole is wide. No instrument on the craft claims to see it.' + cite(7)],
];

const GAS: [string, string][] = [
  ['Extent', `A sheet of gas from ${DISK.in} rs, inside which no circular orbit holds and the gas drains into the hole, out to about ${DISK.out} rs, where it thins to strands. It is thin: seen from outside and level with it, it is a line across the hole.`],
  ['Heat', `${DISK.kelvin} K at the inner edge, about as hot as the face of the Sun, and cooler outwards as r<sup>−3/4</sup>, to about ${(Math.round(rimKelvin / 100) * 100).toFixed(0)} K at the rim. That is the law of a thin disk that radiates away what its own friction makes. The colour is the temperature: near white, then gold, amber, and a deep orange.${cite(5)}`],
  ['Brightness', 'All together it gives the light of about a million and a half suns. For a hole of this weight that is very little, less than a millionth of what it could shine with. It is a quiet hole, fed slowly; round one in full blaze the gas would be tens of times hotter and no craft could come near.'],
  ['Turning', `The nearer the hole, the faster: once round in ${hours(DISK.in).toFixed(0)} hours at the inner edge, at half the speed of light, and in ${(hours(DISK.out) / 24).toFixed(0)} days at the rim. The picture is drawn from the craft’s seat, so the gas on its own orbit stands still, the inner gas runs ahead and the outer falls behind.`],
  ['The bright side', 'Gas coming towards the craft is brighter and bluer, gas going away dimmer and redder, and all of it reddens as its light climbs away from the hole. So one side of the disk outshines the other.'],
  ['The far side', 'The hole bends light round itself. The part of the disk behind it shows lifted over the top of the shadow, and its underside shows below.' + cite(1)],
  ['Cloud', 'Nothing here is cool enough for dust: grains boil away before 2000 K. What looks like cloud is the gas itself, in clumps that catch the light of the inner disk and shadow one another. What stirs a real disk is a magnetic instability that its shear feeds; the streaks here copy its look, not its working.' + cite(6)],
  ['Corona', 'A small cloud of far hotter gas sits over the inner disk and shines in X-rays. The X-ray view shows it, and the inner gas it lights; the outer disk reflects too little to show.'],
];

const STAR: [string, string][] = [
  ['Orbit', `A star like the Sun, ${STAR_RADIUS.toFixed(1)} rs out, on a circle tilted ${((STAR_TILT * 180) / Math.PI).toFixed(0)}° to the disk. It goes round in ${hours(STAR_RADIUS).toFixed(0)} hours, at ${orbitSpeed(STAR_RADIUS).toFixed(2)} of the speed of light.`],
  ['In the picture', 'A point, less than half a pixel across, and the brightest thing in the sky, since it shines by itself. It is found along the same bent rays as everything else: brighter and bluer coming, dimmer and redder going, and for about half of each orbit under the disk and hidden.'],
  ['Through the disk', `A tilted orbit goes through the disk twice a turn, here every ${(hours(STAR_RADIUS) / 2).toFixed(0)} hours, at tens of thousands of kilometres a second. A star is heavy enough to come out the other side. The gas it strikes is shock-heated and flares, brightest in X-rays, then fades over an hour or two as the patch spreads and is carried round.${cite(10, 11)}`],
  ['Why only a star', 'Whatever orbits here must cross the disk or stay in it. A rock or a planet would be worn away in the crossing, and nothing with a disc big enough to see could hold together this close. So the system has one companion, and it is a star.'],
];

const TIME: [string, string][] = [
  ['The clock', 'The orbits run on the real clock, counted from deployment: 6 December 2026, 03:40 UTC. Nothing is sped up, so everyone who opens the page finds each body in the same place.'],
  ['Slow clocks', `A clock in orbit runs slow against one far away, by the hole’s gravity and by its own speed: ×${clockRate(CRAFT_RADIUS.arc).toFixed(3)} on the inner craft, ×${clockRate(CRAFT_RADIUS.limb).toFixed(3)} on the outer. The craft have been falling behind since they arrived, between an hour and a half and two hours in every day.`],
  ['The sky', 'The picture is exposed for the disk, and beside it the brightest star falls short by five orders of magnitude and a nebula by ten. The stars are drawn a little above their true level, enough for the sky to be seen turning behind the hole, four to five degrees an hour.'],
  ['Light’s delay', `Light takes ${((2 * DISK.out * RS_SECONDS) / 3600).toFixed(0)} hours to cross the disk. The picture shows everything where it is now, not where it was when its light left.`],
];

const TRUTH: [string, string][] = [
  ['Worked out', 'The paths of light round the hole. The orbits, their periods and speeds, and the clocks. The disk’s temperature and the colour that follows from it. The shift in brightness and colour from the gas’s motion and the hole’s gravity. How bright the sky is beside the disk.'],
  ['Set by eye', 'The texture of the gas, and how fast it churns: the ratio between radii is the real one, the rate as a whole is not. The size, brightness and lifetime of the flare where Vesper goes through. The lens: exposure, bloom, grain. The other craft’s glint, which is far brighter than a four-metre mirror would be.'],
  ['Known to be false', 'The hole does not spin. The two craft are held above the disk, where no orbit could keep them. A faint cold shell is drawn at 1.5 rs, where light can circle the hole, to pick out the edge of the shadow. Light’s delay is left out.'],
];

/** What has really been seen or worked out. Dates and figures are from the published results. */
const LINEAGE: [string, string][] = [
  ['The first picture', 'In 1979 Jean-Pierre Luminet computed what a thin disk round a black hole would look like and drew it by hand: one side bright, the far side lifted over the top. Every picture since is that one.' + cite(1)],
  ['The shadow', 'In 2019 the Event Horizon Telescope showed the shadow of the hole in M87, six and a half billion suns, as a dark disc in a ring of light, and in 2022 that of the hole in our own galaxy.' + cite(3, 4)],
  ['The thin disk', 'Shakura and Sunyaev, 1973: a disk that is thin, opaque and heated by its own friction, with the temperature law used here.' + cite(5)],
  ['A star close in', 'The star S2 goes round the hole in our galaxy in sixteen years. At its closest, in 2018, it was moving at over seven thousand kilometres a second, and its light was seen reddened by the hole’s gravity.' + cite(9)],
  ['A star through a disk', 'Since 2019, bursts of X-rays that repeat every few hours have been found coming from the centres of some galaxies. Many take them to be a body in orbit striking the disk, twice a turn.' + cite(10, 11)],
  ['Gas close to a hole', 'The X-ray line of iron, at 6.4 keV, comes from gas near a hole smeared wide and dragged to the red by its speed and the hole’s gravity. It was first seen clearly in 1995.' + cite(12)],
  ['Clocks', 'In 1976 Gravity Probe A flew a maser clock ten thousand kilometres up on a rocket and found it running fast against the ground by the amount gravity predicts.' + cite(13)],
];

const SPEC: [string, string][] = [
  ['Hole', `10<sup>${Math.log10(HOLE_MASS_SUNS).toFixed(0)}</sup> suns · no spin`],
  ['Radius', `rs = ${(RS_KM / 1e6).toFixed(0)} × 10⁶ km · ${RS_AU.toFixed(2)} AU`],
  ['Shadow', `${SHADOW.toFixed(2)} rs · light circles at 1.5 rs`],
  ['Disk', `${DISK.in} to ${DISK.out} rs · ${DISK.kelvin} K at the inner edge`],
  ['Star', `Vesper · ${STAR_RADIUS.toFixed(2)} rs · tilted ${((STAR_TILT * 180) / Math.PI).toFixed(0)}°`],
  ['Craft', `Two · ${CRAFT_RADIUS.arc.toFixed(2)} and ${CRAFT_RADIUS.limb.toFixed(2)} rs`],
  ['Epoch', '2026-12-06 03:40:42 UTC'],
  ['Units', 'rs = 1 · c = 1'],
];

/** One row per thing that goes round, reckoned from the same orbit model the picture uses. */
function bodies(): string {
  const row = (name: string, r: number): string =>
    `<tr><td>${name}</td><td>${r.toFixed(2)} rs</td><td>${(r * RS_AU).toFixed(1)} AU</td><td>${hours(r).toFixed(0)} h</td><td>${orbitSpeed(r).toFixed(2)} c</td><td>×${clockRate(r).toFixed(3)}</td></tr>`;
  return (
    '<table class="fleet"><thead><tr><th>Orbit</th><th>Radius</th><th></th><th>Period</th><th>Speed</th><th>Clock</th></tr></thead><tbody>' +
    row('Gas, inner edge', DISK.in) +
    row('Vesper', STAR_RADIUS) +
    row('SLV-1', CRAFT_RADIUS.arc) +
    row('SLV-2', CRAFT_RADIUS.limb) +
    row('Gas, rim', DISK.out) +
    '</tbody></table>'
  );
}

/**
 * The system from above the disk, to scale, with each body where it is now.
 * x runs to the right and z down the page, which is the view from above; everything goes round clockwise.
 */
function plan(): string {
  const t = missionSeconds();
  const limb = SHOTS.limb.pos;
  // Angles against the fixed sky. The picture's frame turns with its craft, so each craft's own turn is added back.
  const slv2 = Math.atan2(limb[2], limb[0]) + craftPhase('limb', t);
  const slv1 = (-30 * Math.PI) / 180 + craftPhase('arc', t);
  const star = starState(t, 0).pos;
  const f = (n: number): string => n.toFixed(2);

  const dot = (x: number, z: number, name: string, hollow = false): string => {
    const r = Math.hypot(x, z) || 1;
    const out = 1.1;
    const lx = x + (x / r) * out;
    const lz = z + (z / r) * out + 0.3;
    const anchor = x / r > 0.35 ? 'start' : x / r < -0.35 ? 'end' : 'middle';
    return `<circle class="${hollow ? 'body under' : 'body'}" cx="${f(x)}" cy="${f(z)}" r="0.34"/><text x="${f(lx)}" y="${f(lz)}" text-anchor="${anchor}">${name}</text>`;
  };
  const ring = (r: number, cls: string): string => `<circle class="${cls}" r="${f(r)}"/>`;
  const bar = 10 / RS_AU;

  return (
    '<svg class="plan" viewBox="-18 -18 36 36" role="img" aria-label="Plan of the system, seen from above the disk">' +
    '<defs><radialGradient id="plan-gas"><stop offset="0.19" stop-opacity="0"/><stop offset="0.2" stop-opacity="0.62"/>' +
    '<stop offset="0.45" stop-opacity="0.3"/><stop offset="0.8" stop-opacity="0.12"/><stop offset="1" stop-opacity="0"/></radialGradient></defs>' +
    `<circle class="gas" r="${DISK.out}" fill="url(#plan-gas)"/>` +
    ring(DISK.out, 'edge') +
    ring(SHADOW, 'shadow') +
    ring(1, 'hole') +
    // Vesper's tilted circle, seen from above: a little narrower across its line of nodes.
    `<ellipse class="path star" rx="${f(STAR_RADIUS)}" ry="${f(STAR_RADIUS * Math.cos(STAR_TILT))}" transform="rotate(${f((STAR_NODE * 180) / Math.PI)})"/>` +
    ring(CRAFT_RADIUS.arc, 'path') +
    ring(CRAFT_RADIUS.limb, 'path') +
    dot(star[0], star[2], star[1] < 0 ? 'Vesper, under' : 'Vesper', star[1] < 0) +
    dot(CRAFT_RADIUS.arc * Math.cos(slv1), CRAFT_RADIUS.arc * Math.sin(slv1), 'SLV-1') +
    dot(CRAFT_RADIUS.limb * Math.cos(slv2), CRAFT_RADIUS.limb * Math.sin(slv2), 'SLV-2') +
    `<path class="bar" d="M-17 16.6h${f(bar)}M-17 16.2v0.8M${f(-17 + bar)} 16.2v0.8"/><text class="dim" x="${f(-17 + bar + 0.7)}" y="16.95">10 AU</text>` +
    '</svg>'
  );
}

/**
 * The notes on the system itself: the hole, its disk, the star, and how the page keeps time.
 * They open from the mark in the title bar, which stands for whatever the page is observing.
 */
export function createSystemNotes(craft: () => void): Sheet {
  const sheet = createSheet({
    title: 'The system',
    sub: 'Black hole · field notes',
    other: { label: 'The craft', open: craft },
    body:
      '<div class="lead"><figure><div class="now"></div><figcaption class="label">From above · to scale · as it is now</figcaption></figure>' +
      '<div><p>A black hole of a hundred million suns, a disk of gas round it, one star, and two craft. That is everything here.</p>' +
      `<p>It is the size of a planetary system and nothing like one. Put the hole where the Sun is and its horizon lies beyond Mars, its shadow reaches to Jupiter, and the rim of its disk is the orbit of Neptune. Neptune takes 165 years to go round the Sun; the gas at the rim goes round in ${(hours(DISK.out) / 24).toFixed(0)} days, and the two craft in three and four, at a fifth of the speed of light.</p>` +
      '<p>The picture on this page is what one of those craft sees. It is drawn from the craft’s moving seat, so the hole and the disk keep their place and the sky turns slowly behind them.</p>' +
      `${bodies()}</div></div>` +
      `<section><h3 class="label">The hole</h3><dl class="parts">${entries(HOLE)}</dl></section>` +
      `<section><h3 class="label">The disk</h3><dl class="parts">${entries(GAS)}</dl></section>` +
      `<section><h3 class="label">Vesper</h3><dl class="parts">${entries(STAR)}</dl></section>` +
      `<section><h3 class="label">Time and sky</h3><dl class="parts">${entries(TIME)}</dl></section>` +
      '<section><h3 class="label">What is real</h3><p>The page tries to say which of its parts are physics and which are picture.</p>' +
      `<dl class="parts truth">${entries(TRUTH)}</dl>` +
      '<p class="note">The figures for the disk’s brightness and for the pull and the tide are worked from the numbers above and are rough.</p></section>' +
      '<section><h3 class="label">Lineage</h3><p>No one has been near a black hole. What is drawn here rests on what has been seen from far off, and on what was worked out before it could be seen.</p>' +
      `<dl class="parts">${entries(LINEAGE)}</dl></section>` +
      `<section><h3 class="label">Specification</h3><dl class="spec">${entries(SPEC)}</dl></section>` +
      `<section><h3 class="label">References</h3><p>The published work behind each part. The raised numbers in the text lead here.</p>${references()}</section>`,
    onOpen: () => {
      sheet.dialog.querySelector('.now')!.innerHTML = plan();
    },
  });
  // A raised number brings its reference into view and marks it for a moment.
  sheet.dialog.addEventListener('click', (e) => {
    const n = (e.target as HTMLElement).closest<HTMLElement>('.cite button')?.dataset.ref;
    const entry = n ? sheet.dialog.querySelector<HTMLElement>(`#ref-${n}`) : null;
    if (!entry) return;
    entry.scrollIntoView({ block: 'center', behavior: 'smooth' });
    entry.classList.remove('found');
    void entry.offsetWidth; // restart the mark's fade
    entry.classList.add('found');
  });
  return sheet;
}
