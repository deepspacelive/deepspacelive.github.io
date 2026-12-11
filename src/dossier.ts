import { createCraftView } from './craft3d';
import { createSheet, entries as list, type Sheet } from './sheet';
import type { Config } from './config';
import { CRAFT_RADIUS, clockRate, orbitPeriod, orbitSpeed, RS_SECONDS } from './scene/orbit';
import { CRAFT_SECONDS, CRAFT_SPEED, PAIR, PAIR_WATTS, SEPARATION_KM } from './scene/dwarf';
import { CRAFT_RANGE, ORBIT_SECONDS, ORBIT_SPEED, STAR } from './scene/pulsar';
import { postOrbit, SPIN_SPEED } from './scene/ring';

/** How the craft is put together, from the side the heat comes from to the side it leaves by. */
const PARTS: [string, string][] = [
  ['The ball', 'One rigid ball, four metres across. A ball is the least skin round the most room; it has no edge for the heat to find and no wrong way up. Nothing on it unfolds: it flies exactly as it was carried, and there is no step in its mission at which a hinge or a wire has to work.'],
  ['Attitude', 'Its axis points at the heat: down at the disk, leant fifteen degrees towards the hole. The belt then rises fifteen degrees ahead and falls fifteen astern, and the cap in its top is turned a little further from the hole’s bright arc.'],
  ['Tiles', 'The skin is mirror: some four hundred flat tiles of refractory, a foot across, that send back nineteen parts in twenty of what falls on them. They are flat because a flat mirror that bears 2300 K can be made and a curved one cannot. No two lie quite true, so each shows its own piece of the disk.'],
  ['Under the tiles', 'Each tile stands off the body on short posts, with three foils behind it and a dark joint round it for the heat to stretch into: of what strikes the mirror, about one part in sixty thousand reaches the inside. A dulled tile comes off on its own.'],
  ['The eye', 'A window at the very bottom looks straight down at the disk. The thermal imager and the photometer look out through it.'],
  ['Belt', 'A band of carbon round the middle, a little proud of the tiles. Everything that has to look out or push is set into it, and nothing else breaks the skin: two camera windows towards the hole, an engine at each end of the line of flight, four blocks of small jets, and the X-ray tiles.'],
  ['Windows', 'The two cameras look out through the belt, each set back in a frame under a brow. The wide camera is a port a hand across: this close to the disk a lens any bigger would only be a way of letting heat in, and being here is what a big lens is for. The telescope, half a metre across, is inside, behind a gold window that passes only the band the picture is made in.'],
  ['Cap', 'The top of the ball is cut flat, and the table is sunk a hand inside the cut. It is the craft’s cold face and sees nothing but black sky: a ring of radiator in six panels, four and a half square metres, and the antenna at its middle, steered electronically toward home.'],
  ['Cells', 'No cell could face the disk. They are inside, behind the tiles, and face their glowing backs: cells tuned to the colour of a white-hot plate make more than the craft needs from half a square metre.'],
  ['Engines', 'Two ion engines in the belt, on the line of the orbit, one firing each way: the only way an orbit is trimmed. On the belt the push goes through the ball’s middle, and each engine swivels a few degrees to keep it there. Tanks and reaction wheels are inside, low on the axis. None of it could ever hold the craft still.'],
  ['Jets', 'Small jets in two rings: six clusters on the edge of the cap, on the cold side, and four let into the belt, where the craft is widest and a jet turns it most. One ring pushing against the other turns the craft without moving it. None is below the belt: a nozzle there would be a hole in the mirror. Every nozzle is canted outwards, so that no plume crosses the radiator, the antenna or a window, and each cluster is doubled, on two separate feeds.'],
  ['Mast', 'One fixed spar at the back of the table. The magnetometer rides on an arm off it, in the shade; a strobe at its head gives two flashes every few seconds, and the two craft find each other’s range by them. Two whiskers of bare refractory wire reach up and out from it to listen to the plasma: the only parts of the craft that stand in the light on purpose.'],
];

/** How it is flown: what follows, for whoever runs it, from its being a ball. */
const FLYING: [string, string][] = [
  ['Keeping the cap up', 'The craft must keep its cap to the sky. Reaction wheels hold it. The disk’s light pushes a little off the craft’s middle, so the wheels slowly fill; the jets empty them, and while an engine is firing its swivel does the same for nothing. If the wheels fail the ball tumbles slowly and comes to no harm underneath, since it is mirror all round; only the cap spends part of each turn in the light, and the radiator is sized to ride that out for some hours.'],
  ['Talking to home', 'The antenna looks up out of the cap, so home is in reach only while it is high in the craft’s sky. Between passes the craft keeps what it sees.'],
  ['Trimming the orbit', 'The disk’s light pushes on the mirror with about a fifth of a newton, all the time: less than a ten-millionth of the hole’s pull, which the orbit simply allows for. The engines fire for a few hours a week to hold the period.'],
  ['What wears', 'The mirror dulls as the thin gas above the disk scours it. Each tile is its own part on its own posts, and that is what lets a dulled one be changed.'],
];

/** What each craft carries: code, name, what it measures, and where that shows on this page ('' = nowhere). */
const PAYLOAD: [string, string, string, string][] = [
  ['WFI', 'Wide-field imager', 'One wide frame of the hole, the ring and the gas, in the colours an eye would see. A port a hand across, in the belt.', 'The picture itself'],
  ['NAC', 'Narrow-angle camera', 'A half-metre telescope beside it. Resolves the ring of light round the shadow and the inner edge of the gas.', ''],
  ['SPM', 'Spectro-polarimeter', 'Splits the light of each point into a spectrum. The shift of its lines gives how fast the gas is coming or going.', 'The SPM view'],
  ['TIR', 'Thermal imager', 'Sees warmth instead of light, behind a mirror that passes heat and reflects the rest. Looks down through the eye at the bottom as well as ahead.', 'The TIR view'],
  ['XRM', 'X-ray monitor', 'Tiles set into the belt. Sees the cloud of very hot gas that hugs the hole, and the inner disk it lights.', 'The XRM view'],
  ['PHOT', 'Fast photometer', 'No picture at all, only the total brightness, a thousand readings a second.', 'The disk-light curve'],
  ['PWS', 'Plasma-wave sensor', 'Listens to the waves running through the thin gas round the craft, on the mast’s two whiskers.', 'The sound and its scopes'],
  ['CLK', 'Clock experiment', 'Compares the craft’s clock with one far away. The gap is the hole’s gravity and the craft’s speed, measured directly.', 'The two clocks'],
  ['AST', 'Star trackers', 'Two small cameras on the table that read the craft’s attitude from the stars.', 'Roll and pitch'],
  ['MAG', 'Magnetometer', 'The strength and direction of the magnetic field where the craft is.', ''],
  ['TGR', 'Tidal gradiometer', 'How much harder the hole pulls on the near end of the craft than the far end.', ''],
  ['DID', 'Impact detector', 'Thin films under the mirror’s tiles that count and weigh whatever strikes them.', ''],
];

/** Real craft and experiments each idea is borrowed from. Dates and sizes are from their own agencies' pages. */
const LINEAGE: [string, string][] = [
  ['Closed against the heat', 'Parker Solar Probe (2018) keeps its whole body in the shadow of a shield it holds toward the Sun. Kestrel’s heat comes from a floor, not a point, so its shield has to wrap all the way round: the body is the shield.'],
  ['Looking out through small ports', 'Solar Orbiter (2020) looks through small openings in its heat shield, each behind its own window or door. Solar telescopes put a heat-rejecting window first, so that only the light they mean to study goes on down the tube.'],
  ['Nothing to deploy', 'LAGEOS (1976) is a ball of brass and aluminium with no moving part, still doing its work. Whatever does not have to unfold cannot fail to.'],
  ['A ball of flat mirrors', 'Humanity Star (2018) was a ball of sixty-five flat mirror panels, a metre across. Flat panels are what high-temperature mirrors can be made as.'],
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
  ['Size', 'A ball 4.0 m across · mast 1.6 m'],
  ['Attitude', 'Cap to the sky, leant 15° to the hole · held by wheels'],
  ['Heat', 'About 3 MW on every square metre below · mirror at 2300 K · 4.5 m² of radiator in the cap'],
  ['Cameras', 'In the belt, towards the hole · wide: 68° field, 35 mm equivalent · telescope: 0.5 m'],
  ['Power', 'Cells behind the tiles, lit by their glow'],
  ['Link', 'Antenna in the cap · plasma-wave whiskers on the mast'],
  ['Thrust', 'Two ion engines in the belt, one each way along the orbit · ten clusters of small jets, in two rings'],
  ['Moving parts', 'Wheels and engine gimbals. Nothing unfolds.'],
];

const NOTE =
  '<p class="note">What is invented: a tile that stays a mirror at 2300 K, about a third beyond what the best real refractories bear; and a place above the disk to hold it in. The tide, for once, is no trouble: a hole this heavy pulls on the two ends of a four-metre craft less than a billionth of a gravity apart. The heat figures are worked from the disk this page draws (6000 K at its inner edge) and are rough.</p>';

// ---- the same craft, fitted for the pulsar. One craft was designed and is built the same wherever it goes:
// what changes with the mission is which windows and detectors it is given, and how it is flown.

/** The star's light on the craft, in watts on a square metre. */
const STARLIGHT = 5.670e-8 * STAR.kelvin ** 4 * ((STAR.radius * STAR.rsKm) / STAR.rangeKm) ** 2;

/** The parts that are not as at the hole. Any part not named here is the hole's. */
const PULSAR_PARTS: Record<string, string> = {
  Attitude: 'Its belt lies along its orbit, with the two cameras in it turned to the star. Its axis stands square to that: the window at the bottom looks out along the star’s own axis, at empty sky, and the cap at the sky the other way. There is no floor of heat here to turn a face from, only one point of light, and the belt is what faces it.',
  Tiles: 'The same mirror, with little to do. The star’s light is nearly all ultraviolet, which the tiles soak up and do not send back, and there is so little of it that they need not: the skin settles at about the heat of a kitchen oven.',
  'Under the tiles': 'Posts, foils and joints as built. Here they keep the craft’s own warmth in more than the star’s out.',
  Belt: 'A band of carbon round the middle, a little proud of the tiles. Everything that has to look out or push is set into it, and nothing else breaks the skin: two camera windows towards the star, the panel of cells between them, an engine at each end of the line of flight, four blocks of small jets, and the X-ray tiles.',
  'The eye': 'Shut. Nothing is below the craft here. The photometer is fed from the telescope instead.',
  Windows: 'The telescope does the looking: from this far the star is twenty seconds of arc across, and only half a metre of glass shows it as a ball. Its gold window is changed for one that passes all the light the eye sees. The wide camera, through its small port, sees the star as one point among the others and is used to find it and hold it.',
  Cells: 'At the hole the cells are lit by the glow of the hot tiles’ backs. Here the tiles do not glow. One panel of the belt, between the cameras, is cells that face the star through a window of their own.',
  Mast: 'One fixed spar at the back of the table. The magnetometer rides on an arm off it and reads the star’s field going round, which is the tone in the sound. The two whiskers are the radio receiver: they hear a beam cross the craft, and no more of it than how strong it is. The strobe is dark: there is no second craft to range.',
};

const PULSAR_FLYING: [string, string][] = [
  ['Holding the star', 'The telescope’s field is a few hundredths of a degree. Reaction wheels hold the star in it, steered by the wide camera and the star trackers; the craft turns once for each time it goes round, to keep its cameras on the star.'],
  ['Keeping to the equator', 'The beams are a degree wide and sweep the star’s equator. The engines fire a little each week to keep the orbit’s tilt under half a degree. Past that the craft would hear nothing.'],
  ['The field going round', `The star’s field sweeps over the craft at a quarter of the speed of light and sets up thousands of volts across each metre of it. The skin is one conductor, bonded tile to tile, and everything inside sits within it as in a cage. The whiskers and the magnetometer’s arm are the only things outside.`],
  ['Through the beams', 'Twice in each turn of the star the craft passes through the stream of fast particles that leaves from above a pole, for a few seconds. The receivers are shut for the worst of it and the electronics ride it out behind the ball’s own mass. That they can is the one thing about this craft that is invented outright.'],
  ['Talking to home', 'The antenna looks out of the cap, along the star’s axis: home is in reach whenever it lies on that side of the sky.'],
];

/** What it carries here: code, name, how it is used at the pulsar, and where that shows on this page ('' = nowhere, '—' = not used). */
const PULSAR_PAYLOAD: [string, string, string, string][] = [
  ['NAC', 'Narrow-angle camera', 'The half-metre telescope. Here it takes the picture: it is the only eye on the craft that shows the star as a ball. It tells some seventy points apart across it, and the picture is as soft as that.', 'The picture itself'],
  ['WFI', 'Wide-field imager', 'Sees the star as a point. Finds it, and holds the telescope on it.', ''],
  ['SPM', 'Spectro-polarimeter', 'Used for its other half: not the shift of the lines but the direction the light is polarised in, which in a field this strong is the direction of the field.', 'The POL view'],
  ['XRM', 'X-ray monitor', 'The same tiles in the belt, fitted for far softer X-rays. They find the bite that circling protons take out of the spectrum, whose energy is the field’s strength, and the warm ground round each pole.', 'The XRM view'],
  ['PWS', 'Plasma-wave sensor', 'The mast’s two whiskers, as a radio receiver. Two wires make no picture: they give the power coming in, moment by moment, and that is the record of the pulses.', 'The RAD view · the pulse in the sound'],
  ['MAG', 'Magnetometer', 'The star’s field where the craft is, going round with the star: its strength and its direction.', 'The tone in the sound · the field reading'],
  ['PHOT', 'Fast photometer', 'The star’s whole brightness, a thousand readings a second, fed from the telescope. It rises and falls as the dark belt comes round.', 'The star-light curve'],
  ['CLK', 'Clock experiment', 'Compares the craft’s clock with one far away. This far out the two differ by a second or two a day.', 'The two clocks'],
  ['AST', 'Star trackers', 'Two small cameras on the table that read the craft’s attitude from the stars.', 'Roll and pitch'],
  ['DID', 'Impact detector', 'The films under the tiles. Here they count what the beams throw at the craft.', ''],
  ['TIR', 'Thermal imager', 'Not used. It sees warmth, and this surface is far too hot for it: its light is all at the other end, in the ultraviolet.', '—'],
  ['TGR', 'Tidal gradiometer', 'Not used. This far out the star pulls the two sides of the craft apart by less than the instrument can feel.', '—'],
];

const PULSAR_SPEC: [string, string][] = [
  ['Size', 'A ball 4.0 m across · mast 1.6 m'],
  ['Attitude', 'Belt along the orbit, cameras to the star · held by wheels'],
  ['Heat', `About ${(STARLIGHT / 1000).toFixed(0)} kW on every square metre that faces the star · skin near ${(Math.round((STARLIGHT / (4 * 5.670e-8)) ** 0.25 / 50) * 50).toFixed(0)} K`],
  ['Cameras', 'In the belt, towards the star · telescope: 0.5 m, takes the picture · wide: finder'],
  ['Power', 'A panel of cells in the belt, facing the star'],
  ['Link', 'Antenna in the cap · the whiskers on the mast are the radio receiver'],
  ['Thrust', 'Two ion engines in the belt, one each way along the orbit · ten clusters of small jets, in two rings'],
  ['Moving parts', 'Wheels and engine gimbals. Nothing unfolds.'],
];

const PULSAR_NOTE =
  '<p class="note">What is invented: electronics that live through the beams, twice in every turn of the star. Everything else here is the craft as it was built for the hole, with less asked of it: a few hundredths of the heat, and no tide to speak of. The figures are worked from the star this page draws and are rough.</p>';

// ---- and fitted for the white dwarf's pair.

/** The pair's light on the craft, in watts on a square metre. */
const DWARF_LIGHT = PAIR_WATTS / (4 * Math.PI * (PAIR.range * SEPARATION_KM * 1000) ** 2);

const DWARF_PARTS: Record<string, string> = {
  Attitude: 'Its belt lies along its orbit, with the two cameras in it turned to the pair. Its axis stands square to that, the cap looking at the sky to one side. The heat comes from the pair alone, a patch of sky two hands wide, and the belt is what faces it.',
  Tiles: 'The mirror with little to do: most of the pair’s light is the red star’s and the spot’s, which the tiles send back, and only the white dwarf’s, far in the ultraviolet, gets through to be soaked up.',
  'The eye': 'Shut. Nothing is below the craft here. The thermal imager and the photometer look out through the belt, beside the cameras.',
  Belt: 'A band of carbon round the middle, a little proud of the tiles. Everything that has to look out or push is set into it, and nothing else breaks the skin: two camera windows towards the pair, an engine at each end of the line of flight, four blocks of small jets, and the X-ray tiles.',
  Windows: 'The wide camera takes the picture: from here the pair fills its frame. The telescope beside it, half a metre across, looks closer: it shows the white dwarf as a ball and the belt round it.',
  Mast: 'One fixed spar at the back of the table, with the magnetometer on its arm and the two whiskers. There is little here for either: a thin wind off the disk, and no field to speak of. The strobe is dark: there is no second craft to range.',
};

const DWARF_FLYING: [string, string][] = [
  ['Round both stars', 'It goes round the pair, not round either star: close in, between two stars that are themselves going round, no orbit holds for long. Out here the pair pulls as one.'],
  ['Above and below', 'Its orbit is tipped thirty degrees to the pair’s. For most of each round it looks down on one face of the disk or up at the other; twice it crosses the pair’s plane, and for those hours it sees the red star hide the white dwarf in every turn.'],
  ['Holding the pair', 'Reaction wheels keep the cameras on the point the pair turns about; the craft turns once for each time it goes round.'],
  ['Trimming the orbit', 'The pair’s light pushes on the mirror, and the two stars’ pull is never quite that of one. The engines fire for an hour or two a week to hold the circle.'],
  ['Talking to home', 'The antenna looks out of the cap, square to the orbit: home is in reach whenever it lies on that side of the sky.'],
];

const DWARF_PAYLOAD: [string, string, string, string][] = [
  ['WFI', 'Wide-field imager', 'One frame of the whole pair: the disk, the stream and its bright spot, and the red star.', 'The picture itself'],
  ['NAC', 'Narrow-angle camera', 'The half-metre telescope. Resolves the white dwarf, the belt where the gas lands on it, and the stream’s blow on the rim.', ''],
  ['SPM', 'Spectro-polarimeter', 'The shift of the spectral lines: which way each part is moving along the line of sight, and how fast.', 'The SPM view'],
  ['TIR', 'Thermal imager', 'Warmth. The red star and the disk, which are much alike in it, and the bright spot, which stands out from both.', 'The TIR view'],
  ['XRM', 'X-ray monitor', 'The tiles in the belt. Here they see one thing: the belt on the white dwarf where the gas is braked.', 'The XRM view'],
  ['PHOT', 'Fast photometer', 'The pair’s whole brightness, a thousand readings a second: its flicker, the swell as the bright spot comes round, and the eclipses.', 'The light curve · the sound'],
  ['CLK', 'Clock experiment', 'Compares the craft’s clock with one far away. Here they hardly differ: a second in three weeks.', 'The two clocks'],
  ['AST', 'Star trackers', 'Two small cameras on the table that read the craft’s attitude from the stars.', 'Roll and pitch'],
  ['MAG', 'Magnetometer', 'Watches for a field on the white dwarf. A strong one would hold the gas off and change everything; this star has none to speak of.', ''],
  ['PWS', 'Plasma-wave sensor', 'Listens to the thin wind off the disk. Quiet.', ''],
  ['DID', 'Impact detector', 'The films under the tiles count what the wind carries.', ''],
  ['TGR', 'Tidal gradiometer', 'Not used. This far out the pair pulls the two sides of the craft apart by less than the instrument can feel.', '—'],
];

const DWARF_SPEC: [string, string][] = [
  ['Size', 'A ball 4.0 m across · mast 1.6 m'],
  ['Attitude', 'Belt along the orbit, cameras to the pair · held by wheels'],
  ['Heat', `About ${(DWARF_LIGHT / 1000).toFixed(0)} kW on every square metre that faces the pair, between outbursts`],
  ['Cameras', 'In the belt, towards the pair · wide: takes the picture · telescope: 0.5 m'],
  ['Power', 'A panel of cells in the belt, facing the pair'],
  ['Link', 'Antenna in the cap · plasma-wave whiskers on the mast'],
  ['Thrust', 'Two ion engines in the belt, one each way along the orbit · ten clusters of small jets, in two rings'],
  ['Moving parts', 'Wheels and engine gimbals. Nothing unfolds.'],
];

/** One craft's line in the table at the head of the sheet. */
const row = (cells: string[]): string => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
const table = (rows: string): string =>
  `<table class="fleet"><thead><tr><th>Craft</th><th>Orbit</th><th>Radius</th><th>Period</th><th>Speed</th><th>Clock</th></tr></thead><tbody>${rows}</tbody></table>`;

/** What differs from one system to the next in the craft's notes. */
interface Fit {
  sub: string;
  lead: string[];
  fleet: string;
  parts: [string, string][];
  flying: [string, string][];
  payload: [string, string, string, string][];
  note: string;
  spec: [string, string][];
}

const holeRow = (name: string, orbit: string, r: number): string =>
  row([name, orbit, `${r.toFixed(2)} rs`, `${((orbitPeriod(r) * RS_SECONDS) / 3600).toFixed(0)} h`, `${orbitSpeed(r).toFixed(2)} c`, `×${clockRate(r).toFixed(3)}`]);

const FITS: Record<Config['scene'], () => Fit> = {
  hole: () => ({
    sub: 'Observer craft · design notes · as flown at the hole',
    lead: [
      'A ball of small mirror tiles, four metres across. A belt round its middle carries two cameras that look at the hole and an engine at each end of its line of flight; a flat cap sunk into its top looks at the black sky; and one spar rises from the cap. Nothing on it unfolds.',
      'It is built round one number. Just above the disk, about three million watts fall on every square metre that faces down, some two thousand times full sunlight at the Earth, and they come from the whole floor at once, not from one point. Nothing that is not mirror may be shown to that, nothing bigger than a hand may look at it, and no screen held out on one side can keep it off. So the craft is closed all round and open only upward.',
      'Two were built for the hole, and both fly low over the disk. They are drawn held above it, which no real orbit allows: an orbit lies in a plane through the hole, and a craft above the disk now would have to go down through the gas half an orbit later. Neither hovers, since nothing could at this range: each one orbits, and the picture on this page is drawn from its moving seat, so the hole stands still and the sky turns.',
    ],
    fleet: table(holeRow('SLV-1', 'Arc', CRAFT_RADIUS.arc) + holeRow('SLV-2', 'Limb', CRAFT_RADIUS.limb)),
    parts: PARTS,
    flying: FLYING,
    payload: PAYLOAD,
    note: NOTE,
    spec: SPEC,
  }),
  pulsar: () => ({
    sub: 'Observer craft · design notes · as flown at the pulsar',
    lead: [
      'The same ball of small mirror tiles, four metres across, that flies at the hole: a belt round its middle with two cameras and an engine at each end of its line of flight, a flat cap sunk into its top, one spar. Nothing on it unfolds. A third was built, and sent here.',
      `It was built for a floor of fire, and here there is none. The star is one point of light, ${(STARLIGHT / 1361).toFixed(0)} times as bright as the Sun from the Earth, and the craft could face it with any side. What it was not built for is everything else about the place: a magnetic field that goes round a quarter as fast as light, two beams of fast particles that cross it in every turn, and a subject so small that only its telescope can make a ball of it.`,
      'So nothing was added to the craft, and a good deal was changed inside it: which windows it wears, which band its X-ray tiles are cut for, and what each instrument is asked to do. The list below is the craft as fitted for this star.',
    ],
    fleet: table(row(['SLV-3', 'Equatorial', `${(STAR.rangeKm / 1000).toFixed(0)} × 10³ km`, `${(ORBIT_SECONDS / 60).toFixed(0)} min`, `${ORBIT_SPEED.toFixed(4)} c`, `×${Math.sqrt(1 - 1.5 / CRAFT_RANGE).toFixed(5)}`])),
    parts: PARTS.map(([name, text]) => [name, PULSAR_PARTS[name] ?? text]),
    flying: PULSAR_FLYING,
    payload: PULSAR_PAYLOAD,
    note: PULSAR_NOTE,
    spec: PULSAR_SPEC,
  }),
  dwarf: () => ({
    sub: 'Observer craft · design notes · as flown at the white dwarf',
    lead: [
      'The same ball of small mirror tiles, four metres across, that flies at the hole: a belt round its middle with two cameras and an engine at each end of its line of flight, a flat cap sunk into its top, one spar. Nothing on it unfolds. A fourth was built, and sent here.',
      `Of the three places it flies, this is the gentlest. Between outbursts the pair’s light falls on it with ${(DWARF_LIGHT / 1000).toFixed(0)} kilowatts on a square metre, ${(Math.round(DWARF_LIGHT / 1361 / 10) * 10).toFixed(0)} times sunlight at the Earth: a thirtieth of what its mirror was built to bear, and from one side, not from a whole floor. There is no strong field here and nothing is thrown at it. When the pair flares up, every few weeks, the light rises several times over, and still the mirror has room to spare.`,
      'What is asked of it is patience. The pair is watched from far enough off to take it all in at once, round and round, above its plane and below, through every turn of the two stars.',
    ],
    fleet: table(row(['SLV-4', 'Round the pair', `${((PAIR.range * SEPARATION_KM) / 1e6).toFixed(2)} × 10⁶ km`, `${(CRAFT_SECONDS / 3600).toFixed(0)} h`, `${CRAFT_SPEED.toFixed(4)} c`, '×1.00000'])),
    parts: PARTS.map(([name, text]) => [name, DWARF_PARTS[name] ?? text]),
    flying: DWARF_FLYING,
    payload: DWARF_PAYLOAD,
    note: '<p class="note">What is invented: the tile that stays a mirror in such heat, as at the hole, with less asked of it here. Nothing else. The figures are worked from the pair this page draws and are rough.</p>',
    spec: DWARF_SPEC,
  }),
  ring: () => ({
    sub: 'Observer craft · design notes · as flown at the ring',
    lead: [
      'The same ball of small mirror tiles, four metres across, that flies at the hole: a belt round its middle with two cameras and an engine at each end of its line of flight, a flat cap sunk into its top, one spar. Nothing on it unfolds. Four more were built, and sent here.',
      'This is the mildest light any of them flies in: one sun, at the distance the Earth keeps from its own. The mirror has nothing to do. What the place asks of a craft is to keep out of the way. The floor goes by forty times faster than an orbit, a wall of it a million and a half kilometres wide, and nothing a craft carries could match that speed to land, or survive touching it.',
      'So three of the four keep to plain orbits round the star and let the ring turn past. The fourth was let come alongside a rim wall, where the ring itself took hold of it and brought it up to speed: it stands on a ledge of the wall now and goes round with the floor.',
    ],
    fleet: table(
      ([['SLV-5', 'floor', 'Floor'], ['SLV-6', 'rim', 'Rim'], ['SLV-9', 'under', 'Outside'], ['SLV-10', 'wall', 'On the wall']] as const)
        .map(([name, p, station]) => {
          const o = postOrbit(p);
          return row([name, station, `${(o.radius / 1000).toFixed(1)} × 10⁶ km`, `${(o.seconds / 86400).toFixed(0)} d`, `${(o.speed * 1000).toFixed(1)} km/s`, '×1.00000']);
        })
        .join(''),
    ),
    parts: PARTS,
    flying: [
      ['In orbit, not on the ring', 'Each craft goes round the star as a planet would, in about a year, or three for the far one. None is held by the ring, and none hovers.'],
      ['The floor goes by', `Under the two near craft the floor passes at about ${(SPIN_SPEED * 1000 - 30).toFixed(0)} kilometres a second. A continent the size of the Earth’s largest is gone in ten seconds.`],
      ['Day and night', 'A craft near the floor is in the shades’ shadows as the floor is: for about ten hours in twenty the star is hidden from it, and its camera opens up for the dark.'],
      ['Across the width', 'The floor craft’s orbit is tipped a seventh of a degree to the ring’s. That is enough to carry it from near one rim to near the other and back, once a year.'],
    ],
    payload: PAYLOAD,
    note: '<p class="note">What is invented here is the ring, not the craft: see the notes on the system.</p>',
    spec: SPEC,
  }),
};

/**
 * The craft's design notes, as a sheet laid over the picture. It tells the
 * setting behind the card: how the craft is built, how it is flown, and which
 * instrument is behind each thing the page shows. The craft is one design; what it
 * is fitted with and how it is flown differ with the system, so each system has its own sheet.
 * The drawing at its head is the card's craft again, this time as a model
 * that can be turned by dragging.
 */
export function createDossier(scene: Config['scene']): Sheet {
  const fit = FITS[scene]();
  const sheet = createSheet({
    title: 'Kestrel',
    sub: fit.sub,
    body:
      '<div class="lead"><figure><figcaption class="label">Drag · scroll to zoom · double-click resets</figcaption></figure>' +
      `<div>${fit.lead.map((p) => `<p>${p}</p>`).join('')}${fit.fleet}</div></div>` +
      `<section><h3 class="label">How it is built</h3><dl class="parts">${list(fit.parts)}</dl></section>` +
      `<section><h3 class="label">How it is flown</h3><dl class="parts">${list(fit.flying)}</dl></section>` +
      '<section><h3 class="label">What it carries</h3><table class="payload"><tbody>' +
      fit.payload.map(([code, name, what, shown]) => `<tr><th>${code}</th><td><b>${name}</b>${what}</td><td class="label">${shown}</td></tr>`).join('') +
      '</tbody></table></section>' +
      '<section><h3 class="label">Lineage</h3><p>No craft like this has flown, and none has been near a black hole or a neutron star. But almost every part of it has a real ancestor.</p>' +
      `<dl class="parts">${list(LINEAGE)}</dl>` +
      `${fit.note}</section>` +
      `<section><h3 class="label">Specification</h3><dl class="spec">${list(fit.spec)}</dl></section>`,
  });
  sheet.dialog.querySelector('figure')!.prepend(createCraftView().canvas);
  return sheet;
}
