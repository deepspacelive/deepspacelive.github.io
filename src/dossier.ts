import { createCraftView } from './craft3d';
import { CRAFT_RADIUS, clockRate, orbitPeriod, orbitSpeed, RS_SECONDS } from './scene/orbit';

/** How the craft is put together, from the side the heat comes from to the side it leaves by. */
const PARTS: [string, string][] = [
  ['The cut', 'One rigid body, cut like a gem: six-sided, 5.2 m across its widest line and 3.8 m tall. Nothing on it unfolds. It flies exactly as it was carried, and there is no step in its mission at which a hinge or a wire has to work.'],
  ['Attitude', 'Its axis points at the heat: down at the disk, leant fifteen degrees towards the hole. The widest line, the girdle, then rises fifteen degrees ahead and falls fifteen astern, so that the hole’s bright arc ahead and the last of the disk astern both stand no more than ten degrees above it.'],
  ['Mirror', 'Everything below the girdle is mirror: flat plates of refractory, in triangles, that send back nineteen parts in twenty of what falls on them. The plates are flat because a flat mirror that bears 2300 K can be made and a curved one cannot; and they slope, in two tiers, so that light from below strikes every one at a slant and is thrown outwards, not straight back.'],
  ['Ribs', 'Two plates cannot meet in a knife edge that hot. Each edge of the cut is a bar of carbon the plates are let into, and each plate stands off the body on short posts, with three foils behind it: of the heat that strikes the mirror, about one part in sixty thousand reaches the inside.'],
  ['Culet', 'The small flat at the very bottom looks straight down at the disk. The thermal imager and the photometer look out through it.'],
  ['Windows', 'The two cameras look out through the girdle face towards the hole, each set back in a frame under a brow. The wide camera is a port a hand across: this close to the disk a lens any bigger would only be a way of letting heat in, and being here is what a big lens is for. The telescope, half a metre across, is inside, behind a gold window that passes only the band the picture is made in.'],
  ['Crown', 'Six facets slope in from the girdle to the top. They are mirror too, for the grazing light that comes over the girdle. Small jets stand at the corners of their upper edge, and the craft’s name is painted there, where paint stays cool.'],
  ['Table', 'The flat top is the craft’s cold face. It sits a hand below the crown’s edge and sees nothing but black sky: a ring of radiator in six panels, seven square metres that shed about twelve kilowatts, and the antenna at its middle, steered electronically toward home.'],
  ['Cells', 'No cell could face the disk. They are inside, behind the mirror, and face its glowing back: cells tuned to the colour of a white-hot plate make more than the craft needs from half a square metre.'],
  ['Engines', 'Two ion engines, one set into each corner of the girdle that lies along the orbit, one firing each way: the only way an orbit is trimmed. Down there the push goes close by the craft’s middle, and each engine swivels a few degrees to put it through. Tanks and reaction wheels are inside, low on the axis: with its weight below where the light pushes, the craft rights itself like a shuttlecock. None of it could ever hold the craft still.'],
  ['Jets', 'Small jets in two rings: six clusters at the corners of the crown, on the cold side, and four let into the girdle’s other corners, where the craft is widest and a jet turns it most. One ring pushing against the other turns the craft without moving it. None is below the girdle: a nozzle there would be a hole in the mirror. Every nozzle is canted outwards, so that no plume crosses the radiator, the antenna or a window, and each cluster is doubled, on two separate feeds.'],
  ['Mast', 'One fixed spar at the back of the table. The magnetometer rides on an arm off it, in the shade; a strobe at its head gives two flashes every few seconds, and the two craft find each other’s range by them. Two whiskers of bare refractory wire reach up and out from it to listen to the plasma: the only parts of the craft that stand in the light on purpose.'],
];

/** How it is flown: what follows, for whoever runs it, from its having no moving shield. */
const FLYING: [string, string][] = [
  ['Keeping the mirror down', 'The craft must keep its mirror to the disk and its table to the sky, always. Reaction wheels hold it. The disk’s light pushes a little off the craft’s middle, so the wheels slowly fill; the jets empty them, and while an engine is firing its swivel does the same for nothing. If the wheels fail it tumbles slowly, and the table spends part of each turn in the light: the radiator is sized to ride that out for some hours.'],
  ['Talking to home', 'The antenna looks up out of the table, so home is in reach only while it is high in the craft’s sky. Between passes the craft keeps what it sees.'],
  ['Trimming the orbit', 'The disk’s light pushes on the mirror with a third of a newton, all the time: less than a ten-millionth of the hole’s pull, which the orbit simply allows for. The engines fire for a few hours a week to hold the period.'],
  ['What wears', 'The mirror dulls as the thin gas above the disk scours it. Each plate is its own part on its own posts, and the cut is what lets a dulled one be changed.'],
];

/** What each craft carries: code, name, what it measures, and where that shows on this page ('' = nowhere). */
const PAYLOAD: [string, string, string, string][] = [
  ['WFI', 'Wide-field imager', 'One wide frame of the hole, the ring and the gas, in the colours an eye would see. A port a hand across, in the girdle.', 'The picture itself'],
  ['NAC', 'Narrow-angle camera', 'A half-metre telescope beside it. Resolves the ring of light round the shadow and the inner edge of the gas.', ''],
  ['SPM', 'Spectro-polarimeter', 'Splits the light of each point into a spectrum. The shift of its lines gives how fast the gas is coming or going.', 'The SPM view'],
  ['TIR', 'Thermal imager', 'Sees warmth instead of light, behind a mirror that passes heat and reflects the rest. Looks down through the culet as well as ahead.', 'The TIR view'],
  ['XRM', 'X-ray monitor', 'Tiles set into the girdle. Sees the cloud of very hot gas that hugs the hole, and the inner disk it lights.', 'The XRM view'],
  ['PHOT', 'Fast photometer', 'No picture at all, only the total brightness, a thousand readings a second.', 'The disk-light curve'],
  ['PWS', 'Plasma-wave sensor', 'Listens to the waves running through the thin gas round the craft, on the mast’s two whiskers.', 'The sound and its scopes'],
  ['CLK', 'Clock experiment', 'Compares the craft’s clock with one far away. The gap is the hole’s gravity and the craft’s speed, measured directly.', 'The two clocks'],
  ['AST', 'Star trackers', 'Two small cameras on the table that read the craft’s attitude from the stars.', 'Roll and pitch'],
  ['MAG', 'Magnetometer', 'The strength and direction of the magnetic field where the craft is.', ''],
  ['TGR', 'Tidal gradiometer', 'How much harder the hole pulls on the near end of the craft than the far end.', ''],
  ['DID', 'Impact detector', 'Thin films under the mirror’s plates that count and weigh whatever strikes them.', ''],
];

/** Real craft and experiments each idea is borrowed from. Dates and sizes are from their own agencies' pages. */
const LINEAGE: [string, string][] = [
  ['Closed against the heat', 'Parker Solar Probe (2018) keeps its whole body in the shadow of a shield it holds toward the Sun. Kestrel’s heat comes from a floor, not a point, so its shield has to wrap round underneath: the body is the shield.'],
  ['Looking out through small ports', 'Solar Orbiter (2020) looks through small openings in its heat shield, each behind its own window or door. Solar telescopes put a heat-rejecting window first, so that only the light they mean to study goes on down the tube.'],
  ['Nothing to deploy', 'LAGEOS (1976) is a ball of brass and aluminium with no moving part, still doing its work. Whatever does not have to unfold cannot fail to.'],
  ['A body of flat mirrors', 'Humanity Star (2018) was a faceted ball of sixty-five flat mirror panels. Flat panels are what high-temperature mirrors can be made as.'],
  ['Standing plates off on posts', 'The Whipple shield, and every multi-layer blanket since, keeps the outer skin away from what it protects and lets the gap do the work.'],
  ['Power from a glowing plate', 'Thermophotovoltaic cells turn the light of a hot emitter into electricity. Laboratory cells reached about forty per cent with emitters near 2400 °C in 2022.'],
  ['A wide camera and a telescope', 'New Horizons (2006) carried a wide colour camera and a 21 cm telescope, LORRI, side by side; most planetary craft since pair the two.'],
  ['Antennas that stand in the light', 'Parker’s plasma-wave antennas are whiskers of niobium alloy that reach out past the shield and glow.'],
  ['Ion engines', 'Hayabusa (2003) and Dawn (2007) crossed the solar system on them. They push gently for years, which suits trimming an orbit and nothing more. Each of Dawn’s swivelled on two axes, to follow the craft’s centre of mass as its tanks emptied and to help steer.'],
  ['Jets on the cold side', 'BepiColombo’s Mercury orbiter (2018) carries the jets that empty its wheels on its radiator, the one face that never sees the Sun, behind louvres that keep the hot planet out of the radiator’s view.'],
  ['Two of everything', 'Cassini (1997) had sixteen small thrusters in four clusters, as two complete sets; it changed to the second set in 2009 and flew on for eight years.'],
  ['Weight below the push', 'The James Webb telescope (2021) carries a fixed flap whose only work is to bring the centre of the sunlight’s push onto its centre of mass, so that its wheels fill slowly.'],
];

const SPEC: [string, string][] = [
  ['Size', '5.2 m across the girdle · 3.8 m tall · mast 1.6 m'],
  ['Attitude', 'Mirror to the disk, leant 15° to the hole · held by wheels'],
  ['Heat', 'About 3 MW on every square metre below · mirror at 2300 K · 7 m² of radiator on top'],
  ['Cameras', 'In the girdle, towards the hole · wide: 68° field, 35 mm equivalent · telescope: 0.5 m'],
  ['Power', 'Cells behind the mirror, lit by its glow'],
  ['Link', 'Antenna on the table · plasma-wave whiskers on the mast'],
  ['Thrust', 'Two ion engines in the girdle, one each way along the orbit · ten clusters of small jets, in two rings'],
  ['Moving parts', 'Wheels and engine gimbals. Nothing unfolds.'],
];

/** One row per craft, reckoned from the same orbit model the picture uses. */
function fleet(): string {
  const row = (name: string, orbit: string, r: number): string => {
    const hours = (orbitPeriod(r) * RS_SECONDS) / 3600;
    return `<tr><td>${name}</td><td>${orbit}</td><td>${r.toFixed(2)} rs</td><td>${hours.toFixed(0)} h</td><td>${orbitSpeed(r).toFixed(2)} c</td><td>×${clockRate(r).toFixed(3)}</td></tr>`;
  };
  return (
    '<table class="fleet"><thead><tr><th>Craft</th><th>Orbit</th><th>Radius</th><th>Period</th><th>Speed</th><th>Clock</th></tr></thead><tbody>' +
    row('SLV-1', 'Arc', CRAFT_RADIUS.arc) +
    row('SLV-2', 'Limb', CRAFT_RADIUS.limb) +
    '</tbody></table>'
  );
}

/**
 * The craft's design notes, as a sheet laid over the picture. It tells the
 * setting behind the card: how the craft is built, how it is flown, and which
 * instrument is behind each thing the page shows.
 * The drawing at its head is the card's craft again, this time as a model
 * that can be turned by dragging.
 */
export function createDossier(): { open(): void } {
  const list = (rows: [string, string][]): string => rows.map(([name, text]) => `<div><dt>${name}</dt><dd>${text}</dd></div>`).join('');

  const dialog = document.createElement('dialog');
  dialog.id = 'dossier';
  dialog.innerHTML =
    '<header><div><h2>Kestrel</h2><p class="label">Observer craft · design notes</p></div>' +
    '<button type="button" class="close label" aria-label="Close">Close</button></header>' +
    '<div class="body">' +
    '<div class="lead"><figure><figcaption class="label">Drag · scroll to zoom · double-click resets</figcaption></figure>' +
    '<div><p>A craft cut like a gem. Below its widest line it is all mirror, turned to the disk; above, a flat table looks at the black sky. Two cameras look out of its side at the hole, an engine is set into each end of its widest line, and one spar rises from its top. Nothing on it unfolds.</p>' +
    '<p>It is built round one number. Just above the disk, about three million watts fall on every square metre that faces down, some two thousand times full sunlight at the Earth, and they come from the whole floor at once, not from one point. Nothing that is not mirror may be shown to that, nothing bigger than a hand may look at it, and no screen held out on one side can keep it off. So the craft is closed underneath and open only upward.</p>' +
    '<p>Two were built, and both fly low over the disk. They are drawn held above it, which no real orbit allows: an orbit lies in a plane through the hole, and a craft above the disk now would have to go down through the gas half an orbit later. Neither hovers, since nothing could at this range: each one orbits, and the picture on this page is drawn from its moving seat, so the hole stands still and the sky turns.</p>' +
    `${fleet()}</div></div>` +
    `<section><h3 class="label">How it is built</h3><dl class="parts">${list(PARTS)}</dl></section>` +
    `<section><h3 class="label">How it is flown</h3><dl class="parts">${list(FLYING)}</dl></section>` +
    '<section><h3 class="label">What it carries</h3><table class="payload"><tbody>' +
    PAYLOAD.map(([code, name, what, shown]) => `<tr><th>${code}</th><td><b>${name}</b>${what}</td><td class="label">${shown}</td></tr>`).join('') +
    '</tbody></table></section>' +
    '<section><h3 class="label">Lineage</h3><p>No craft like this has flown, and none has been near a black hole. But almost every part of it has a real ancestor.</p>' +
    `<dl class="parts">${list(LINEAGE)}</dl>` +
    '<p class="note">What is invented: a plate that stays a mirror at 2300 K, about a third beyond what the best real refractories bear; and a body surviving the tide and a fifth of the speed of light this close in. The heat figures are worked from the disk this page draws (6000 K at its inner edge) and are rough.</p></section>' +
    `<section><h3 class="label">Specification</h3><dl class="spec">${list(SPEC)}</dl></section>` +
    '</div>';
  dialog.querySelector('figure')!.prepend(createCraftView().canvas);
  document.body.append(dialog);

  dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
  // A click on the dimmed surround, outside the sheet itself, closes it.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  return {
    open: () => {
      if (dialog.open) return;
      dialog.showModal();
      dialog.querySelector('.body')!.scrollTop = 0;
    },
  };
}
