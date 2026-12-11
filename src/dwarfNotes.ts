import { CRAFT_SECONDS, CRAFT_SPEED, DISK, DONOR, L1, MU, PAIR, PAIR_SECONDS, PAIR_SPEED, PAIR_WATTS, SEPARATION_KM, SPOT, WATTS, WD_RADIUS } from './scene/dwarf';
import { cite, createSheet, entries, references, watchCites, type Sheet } from './sheet';
import { FLOW_MAP } from './scene/flowMap';
import { ECLIPSE_MINUTES } from './systems/dwarf';

const GM_SUN = 1.32712e20;
const A_KM = SEPARATION_KM;
const SUN_WATTS = 3.828e26;
/** The gas the red star gives up, in kilograms a second. */
const GAS = (PAIR.givenSunsAYear * 1.98847e30) / 3.15576e7;
/** How fast gas goes round the white dwarf, and how long a round takes, a given number of separations out. */
const roundSpeed = (r: number): number => Math.sqrt((GM_SUN * PAIR.m1) / (r * A_KM * 1000)) / 1000;
const roundSeconds = (r: number): number => 2 * Math.PI * Math.sqrt((r * A_KM * 1000) ** 3 / (GM_SUN * PAIR.m1));
/** All the light the craft is under, in watts on a square metre. */
const LIGHT = PAIR_WATTS / (4 * Math.PI * (PAIR.range * A_KM * 1000) ** 2);
/** What the white dwarf's light warms the red star's nearest point to. */
const NOSE_KELVIN = (PAIR.donorKelvin ** 4 + (0.5 * (WATTS.dwarf + WATTS.belt)) / (4 * Math.PI * 5.670374e-8 * (L1 * A_KM * 1000) ** 2)) ** 0.25;
/** The craft sees the red star cross the white dwarf only from within this many degrees of the pair's plane. */
const ECLIPSE_BELOW = (Math.asin(DONOR.pole) * 180) / Math.PI;
/** Planck's law at 550 nm: how bright a surface at one temperature is to the eye against one at another. */
const eye = (kelvin: number): number => 1 / (Math.exp(26160 / kelvin) - 1);
const round = (v: number, to: number): string => (Math.round(v / to) * to).toFixed(0);
const sup = (n: number): string => String(n).replace(/[-\d]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
const power = (v: number): string => `${(v / 10 ** Math.floor(Math.log10(v))).toFixed(1)} × 10${sup(Math.floor(Math.log10(v)))}`;

/** The published work each part of the page rests on: who and when, title, where, link. */
const REFS: [string, string, string, string][] = [
  ['Walker, M. F. (1954)', 'Nova DQ Herculis (1934): an eclipsing binary with very short period', 'Publications of the ASP 66, 230', 'https://doi.org/10.1086/126703'],
  ['Kraft, R. P. (1962)', 'Binary stars among cataclysmic variables. I. U Geminorum stars (dwarf novae)', 'Astrophysical Journal 135, 408', 'https://doi.org/10.1086/147280'],
  ['Lubow, S. H. & Shu, F. H. (1975)', 'Gas dynamics of semidetached binaries', 'Astrophysical Journal 198, 383', 'https://doi.org/10.1086/153614'],
  ['Eggleton, P. P. (1983)', 'Approximations to the radii of Roche lobes', 'Astrophysical Journal 268, 368', 'https://doi.org/10.1086/160960'],
  ['Horne, K. (1985)', 'Images of accretion discs. I. The eclipse mapping method', 'Monthly Notices of the RAS 213, 129', 'https://doi.org/10.1093/mnras/213.2.129'],
  ['Wood, J. and others (1986)', 'High-speed photometry of the dwarf nova Z Cha in quiescence', 'Monthly Notices of the RAS 219, 629', 'https://doi.org/10.1093/mnras/219.3.629'],
  ['Marsh, T. R. & Horne, K. (1988)', 'Images of accretion discs. II. Doppler tomography', 'Monthly Notices of the RAS 235, 269', 'https://doi.org/10.1093/mnras/235.1.269'],
  ['Wood, J. H. and others (1989)', 'Eclipse studies of the dwarf nova OY Carinae in quiescence', 'Astrophysical Journal 341, 974', 'https://doi.org/10.1086/167557'],
  ['Osaki, Y. (1996)', 'Dwarf-nova outbursts', 'Publications of the ASP 108, 39', 'https://doi.org/10.1086/133689'],
  ['Armitage, P. J. & Livio, M. (1998)', 'Hydrodynamics of the stream-disk impact in interacting binaries', 'Astrophysical Journal 493, 898', 'https://arxiv.org/abs/astro-ph/9709035'],
  ['Froning, C. S. and others (1999)', 'Near-infrared light curves of the dwarf nova IP Pegasi', 'Astrophysical Journal 523, 399', 'https://arxiv.org/abs/astro-ph/9903328'],
  ['Hynes, R. I. (2002)', 'BinSim: visualising interacting binaries in 3D', 'ASP Conference Series 261, 676', 'https://arxiv.org/abs/astro-ph/0110058'],
  ['Baptista, R. (2004)', 'What can we learn from accretion disc eclipse mapping experiments?', 'Astronomische Nachrichten 325, 181', 'https://arxiv.org/abs/astro-ph/0402059'],
  ['Warner, B. (2004)', 'Rapid oscillations in cataclysmic variables', 'Publications of the ASP 116, 115', 'https://arxiv.org/abs/astro-ph/0312182'],
  ['Pandel, D. and others (2005)', 'X-ray observations of the boundary layer in dwarf novae at low accretion rates', 'Astrophysical Journal 626, 396', 'https://arxiv.org/abs/astro-ph/0503114'],
  ['Ribeiro, T. and others (2007)', 'Near-infrared mapping of the dwarf nova IP Pegasi in quiescence', 'Astronomy & Astrophysics 474, 213', 'https://arxiv.org/abs/0708.3099'],
  ['Knigge, C., Baraffe, I. & Patterson, J. (2011)', 'The evolution of cataclysmic variables as revealed by their donor stars', 'Astrophysical Journal Supplement 194, 28', 'https://arxiv.org/abs/1102.2440'],
  ['Zorotovic, M., Schreiber, M. R. & Gänsicke, B. T. (2011)', 'Post common envelope binaries from SDSS. XI. The white dwarf mass distributions of CVs and pre-CVs', 'Astronomy & Astrophysics 536, A42', 'https://arxiv.org/abs/1108.4600'],
  ['Pala, A. F. and others (2017)', 'Effective temperatures of cataclysmic-variable white dwarfs as a probe of their evolution', 'Monthly Notices of the RAS 466, 2855', 'https://arxiv.org/abs/1701.02738'],
  ['Bruch, A. (2021)', 'Flickering in cataclysmic variables', 'Monthly Notices of the RAS 503, 953', 'https://arxiv.org/abs/2103.14521'],
  ['Lupton, R. and others (2004)', 'Preparing red-green-blue images from CCD data', 'Publications of the ASP 116, 133', 'https://arxiv.org/abs/astro-ph/0312483'],
  ['Lin, D. N. C. & Pringle, J. E. (1976)', 'Numerical simulation of mass transfer and accretion disc flow in binary systems', 'IAU Symposium 73, 237', 'https://doi.org/10.1017/S0074180900012006'],
  ['Watson, C. A., Dhillon, V. S. & Shahbaz, T. (2006)', 'Roche tomography of cataclysmic variables. III. Star-spots on AE Aqr', 'Monthly Notices of the RAS 368, 637', 'https://arxiv.org/abs/astro-ph/0602393'],
];

const PAIR_NOTES: [string, string][] = [
  ['Two stars', `A white dwarf of ${PAIR.m1} suns and a red dwarf of ${PAIR.m2}, ${round(A_KM, 1000)} kilometres apart: under two and a half times the Moon’s distance from the Earth. The whole of it, disk and all, is about as wide as the Sun.${cite(17, 18)}`],
  ['The turning', `Once round each other in ${PAIR.hours} hours, on the real clock. The white dwarf moves at ${((MU * PAIR_SPEED) / 1000).toFixed(0)} kilometres a second and the red star at ${(((1 - MU) * PAIR_SPEED) / 1000).toFixed(0)}, about a point between them a quarter of the way out from the white dwarf.`],
  ['The model', `Pairs like this are common and are among the most looked-at stars there are. The figures here are those measured for pairs of this period, most of them for one, IP Pegasi, which turns in 3.8 hours and is seen nearly edge-on from the Earth.${cite(11, 16)}`],
];

const WD: [string, string][] = [
  ['What it is', `The bare core of a star like the Sun, after it has shed the rest: ${PAIR.m1} suns in a ball ${round(2 * PAIR.wdKm, 100)} kilometres across, a little wider than the Earth. A teaspoonful weighs five tonnes. Gravity at its surface is ${round((GM_SUN * PAIR.m1) / (PAIR.wdKm * 1000) ** 2 / 9.81, 1000)} times the Earth’s.${cite(18)}`],
  ['In the picture', `A point of blue-white light at the middle of the disk, ${round(PAIR.wdKelvin, 1000)} K: far too hot for a star left to cool, and kept so by what has fallen on it. Area for area it is ${round(eye(PAIR.wdKelvin) / eye(PAIR.diskKelvin[0]), 10)} times as bright to the eye as the gas round it, and a fortieth of the disk’s width.${cite(19)}`],
  ['The belt', `What little gas arrives goes round the surface at ${round(roundSpeed(DISK.in), 100)} kilometres a second, once in ${roundSeconds(DISK.in).toFixed(0)} seconds, and the star turns far slower than that. In a thin belt round its middle the gas is braked, to over a hundred million kelvin: too thin to glow, and bright only in X-rays.${cite(15)}`],
];

const DONOR_NOTES: [string, string][] = [
  ['What it is', `A small red star, ${PAIR.donorKelvin} K, of the commonest kind there is. By itself it would be a ball. Here it is as large as the pair’s gravity lets a star be: any larger and its outer gas belongs to the white dwarf.${cite(4, 17)}`],
  ['Its shape', `So its shape is not its own. It is drawn out towards the white dwarf into a point, ${(((1 - L1) / DONOR.pole - 1) * 100).toFixed(0)} per cent longer that way than from pole to pole, and it keeps that point turned to the white dwarf, turning once for each time it goes round. The shape drawn is the surface of equal pull, worked out, not a ball pulled about by eye.`],
  ['Its two faces', `The side turned to the white dwarf is warmed by it, from ${PAIR.donorKelvin} K to about ${round(NOSE_KELVIN, 10)} K at the nearest point: a little, and within what measurements of such stars allow. Across the middle of that side runs a band the disk’s rim keeps in shade. In an outburst, with the disk blazing, the difference would be plain.${cite(11, 16)}`],
  ['Its skin', 'It boils. Hot gas wells up in the middle of each cell and sinks, cooler, in the lanes between, and the whole face is a mesh of them. A real star’s cells are far too small for a picture this size: these are drawn many times too large.'],
  ['Its air', 'A star has no hard edge. Above the surface its air thins out as fast as the pull is strong, so towards the white dwarf, where the pull falls to nothing, it hardly thins at all. There the star overfills the space it has, a little: its surface does not close to a point but stays open, a throat, and the body of the star goes through it. On that side its cells and spots give way to threads, drawn out the way the gas is going.'],
  ['Coming apart', 'Past the throat nothing holds the gas. It is still the star’s own, as hot and the same colour, and for a little way thick enough to have a surface; then it thins into threads, narrows as it gathers speed, and is the stream. Where it strikes the disk it is carried on round the rim, still the star’s colour, until it is mixed in. This is the part of the picture furthest from measure: nobody has seen it, and it is drawn several times wider than the sums give, so that it can be seen at all.'],
  ['Its spots', `A star made to turn once in ${PAIR.hours} hours is spotted. The one such star whose face has been mapped has a fifth of a hemisphere under spots, with a large one near the pole and others lower down. Here they come in groups, more of them towards the poles, each a small dark core in a paler surround; where exactly is chance.${cite(23)}`],
  ['Its edge', 'Looking straight down at a star one sees deep, to hotter gas; looking across its edge, only the cool top. So it darkens and reddens towards the edge, here to a sixth of the brightness of its middle: worked from the simplest account of a star’s air, which is close for a star like this, not exact.'],
  ['Its colour', 'Redder than a glowing body of its temperature would be. The air of a star this cool is full of titanium oxide, which takes the green and blue out of its light. How much redder is set by eye.'],
  ['How it shows', `It is dim, but not lost: area for area, a ${round(eye(PAIR.diskKelvin[1]) / eye(PAIR.donorKelvin), 1)}th as bright to the eye as the disk’s rim. In infra-red light it is most of what the pair gives off.${cite(16)}`],
];

const DISK_NOTES: [string, string][] = [
  ['The stream', `At the point between the stars the red star’s gas is free to go, and it does, at ${(GAS / 1e12).toFixed(0)} billion tonnes a second. It cannot fall straight at the white dwarf: the pair is turning under it, and it is carried aside, to go round ahead of the white dwarf. ${cite(3, 17)}`],
  ['Where the gas is', `Not drawn: found. ${FLOW_MAP.count} particles are let go in the pair’s gravity, fed from the point between the stars, and made to rub against their neighbours, hard where they meet faster than sound. After ${FLOW_MAP.turns} turns of the pair the picture takes where they lie, and where they are struck, as its map of the gas. The stream’s curve, the place it meets the rim, the heat there and the tail of it carried on round are what that run gave. It is the oldest way of working such a disk out, and a rough one: it gives where the gas is, not its grain.${cite(22)}`],
  ['The disk, between outbursts', `Not the disk of the textbooks. A disk that passed on all the gas it was given would be hottest at its middle, near thirty thousand kelvin, and blaze. This one passes on about a hundredth of what it gets: the rest is piling up in it. So it is cool and nearly as warm at its rim as at its middle, ${round(PAIR.diskKelvin[0], 100)} K falling to ${round(PAIR.diskKelvin[1], 100)} K, as the eclipses of such pairs show.${cite(6, 13, 16)}`],
  ['A layer of gas', `It reaches from the white dwarf out to ${round(DISK.out * A_KM, 1000)} kilometres, a third of the way to the red star, and stands two degrees high the half. It is thin enough to see through: the stars behind show faintly, and so does the lower half of the white dwarf. Stirred gas does not lie evenly: it gathers into threads, and the faster turning of the inner disk draws them out into arms that trail. The thin haze between gives off little but the light of hydrogen, which is rose; the threads are thick enough to glow with the colour of their heat. Most of the gas lies far out, as it does in a disk that is filling.${cite(11, 13)}`],
  ['Its turning', `Once round in ${roundSeconds(DISK.in * 3).toFixed(0)} seconds near the star and in ${(roundSeconds(DISK.out) / 60).toFixed(0)} minutes at the rim. The streaks in it are carried round at those rates.`],
  ['The bright spot', `Where the stream strikes the rim, at some ${round(roundSpeed(DISK.out), 100)} kilometres a second, the gas is shocked and glows at ${round(PAIR.spotKelvin, 1000)} K. The spot sits ${((Math.atan2(-SPOT[2], SPOT[0]) * 180) / Math.PI).toFixed(0)}° round from the line between the stars, on the side the pair is turning towards; the gas piles up there, two or three times the disk’s height, and is carried on round the rim as it cools. Next to the white dwarf it is the brightest thing here, and most of what makes the pair’s light rise and fall.${cite(8, 10, 16)}`],
  ['Flicker', `The stream is not steady, so the pair’s light is never still: it wavers by five or ten per cent over minutes, mostly at the spot. The curve on the craft’s card is that light.${cite(13, 20)}`],
];

const CRAFT: [string, string][] = [
  ['Where', `On a circle round both stars, ${((PAIR.range * A_KM) / 1e6).toFixed(1)} million kilometres out: ${PAIR.range} times the stars’ own distance apart. From there the pair is as wide as two hands at arm’s length, and an ordinary lens takes it all in.`],
  ['The orbit', `Once round in ${(CRAFT_SECONDS / 3600).toFixed(0)} hours, at ${(CRAFT_SPEED * 299792.458).toFixed(0)} kilometres a second, the same way the pair turns. The pair turns nine times under it in that time.`],
  ['The tilt', `Its orbit is tipped ${PAIR.tiltDeg}° to the pair’s plane, so that in each round it sees the disk’s upper face, then crosses the plane and sees the lower. Crossing, it sees the disk as a line.`],
  ['Eclipses', `Within ${ECLIPSE_BELOW.toFixed(0)}° of the plane, the red star passes in front of the white dwarf once in each turn of the pair and hides it for some ${ECLIPSE_MINUTES.toFixed(0)} minutes. From higher up it passes below, and hides only part of the disk. Astronomers on the Earth see such pairs only as a point, and it is from the shape of these eclipses that the first pictures of disks were made.${cite(5)}`],
  ['Heat', `Between outbursts the pair gives off ${(PAIR_WATTS / SUN_WATTS).toFixed(2)} of the Sun’s light: ${(LIGHT / 1000).toFixed(0)} kilowatts on a square metre at the craft, ${round(LIGHT / 1361, 10)} times sunlight at the Earth. That is a thirtieth of what its mirror bears at the hole. In an outburst it would be several times more.`],
];

const CAMERAS: [string, string][] = [
  ['WFI', `The picture an eye would get: the thin glowing disk, the stream and its bright spot, the white dwarf as a point, and the red star, dim beside them. The colours are the true ones, and true colours here are dull: browns and dark reds, as those who draw such pairs have found.${cite(12)}`],
  ['SPM', `Which way everything is moving along the line of sight, from the shift of its spectral lines. One side of the disk comes, the other goes. This is how such disks are known at all from the Earth: the same shifts, followed round an orbit, give a map of where the gas is.${cite(7)}`],
  ['TIR', 'Warmth. Here the red star and the disk are much alike, and the bright spot stands out from both.'],
  ['XRM', `X-rays: only the belt on the white dwarf, as one point, and nothing when the red star is in front.${cite(15)}`],
  ['Chase', 'The craft from outside, with the pair behind it, through the same lens.'],
];

const SOUND: [string, string][] = [
  ['One rule', 'The sound is the pair’s light, as the photometer takes it, played 4096 times faster: twelve octaves up. Nothing in it is composed.'],
  ['The swell', `At that speed one turn of the pair, ${PAIR.hours} hours, takes ${(PAIR_SECONDS / 4096).toFixed(1)} seconds. In each the light rises as the bright spot comes round to face the craft, three quarters of the way through the turn, and drops as the red star crosses in front.${cite(16)}`],
  ['The crackle', `The flicker of minutes becomes a hiss and crackle, heavier at the low end, as the flicker is.${cite(20)}`],
  ['No tone', `Pairs like this can also brighten and fade every few seconds, almost in time, which would be a tone. They do it in outburst, and hardly ever between: so there is none.${cite(14)}`],
];

const TRUTH: [string, string][] = [
  ['Worked out', 'The red star’s shape, and the point it spills from. Where the gas lies and where it is struck, from the run of particles. What each part gives the eye for its temperature, by Planck’s law. The red star’s darkening towards its edge. The warming of the red star’s near face. The speeds in the line-shift view. The orbits, and when the red star hides the white dwarf.'],
  ['The exposure', `Area for area the white dwarf is a thousand times as bright as the red star, and no screen holds both. The picture is stretched the way survey pictures of the sky are: faint things are shown in proportion, bright things pressed together, and every colour kept as it was. The white dwarf and the spot still burn out. Round each is a faint skirt of light, which is the lens, not the star: no lens brings a point to a point.${cite(21)}`],
  ['Taken from measured pairs', 'The two masses, the red star’s temperature and the white dwarf’s. How much gas crosses, and how little arrives. The disk’s size, its thickness, and its cool, even temperature. Where the bright spot is, how hot, and how high the gas piles there. How much the light flickers.'],
  ['Set by eye', 'How thick the disk is to light: it is known to be thin, not how thin. The threads in its gas and how far they are wound. The fine mottling of the red star’s skin, far coarser than a real star’s, and how much redder than its temperature it is. How wide the skirt of light round the white dwarf is. How far the spot’s heat trails round the rim. How bright the stream is: it is far narrower than the map of the gas can hold, and is drawn denser to make up. How thick the red star’s air is, how far it overfills its space, and so how wide the throat and the gas coming through it are: drawn several times wider than they would be. How far round the rim the stream’s gas keeps the star’s colour. The pattern of the flicker. The stars behind, which an exposure for the disk would hardly show. The white dwarf’s size, taken from its mass.'],
  ['Left out', `The outbursts. Every few weeks or months a disk like this brightens some fortyfold within a day and fades over a week: the gas piles up until the whole disk changes state and drains onto the star.${cite(9)} This one is shown between two of them. Also left out: the part of the stream that skims over the rim and goes on, the wind off the disk, the spiral waves the red star’s pull raises in it, and any magnetic field on the white dwarf.`],
];

const LINEAGE: [string, string][] = [
  ['Novae are pairs', 'In 1954 the nova that had flared twenty years before in Hercules was found to be two stars eclipsing each other every four hours and forty minutes. It was the first sign that these outbursts happen to pairs.' + cite(1)],
  ['All of them', 'By 1962 every dwarf nova looked at closely had turned out to be a close pair, a small red star and a white dwarf with gas round it.' + cite(2)],
  ['The stream', 'Lubow and Shu, 1975: how gas leaves the one star and where it goes, the path used here.' + cite(3)],
  ['A picture from an eclipse', 'No telescope has ever shown such a disk as more than a point. In 1985 Keith Horne showed how to rebuild its face from the way its light goes out and comes back as the red star crosses it.' + cite(5)],
  ['The quiet disk is not the textbook one', 'The first such pictures of quiet pairs showed disks that were cool and even all the way across, where theory had them hot in the middle: disks that are filling up, not flowing through.' + cite(6, 8, 13)],
  ['A map from the shifts', 'In 1988 Marsh and Horne showed how to map the gas from the shifting of its spectral lines round one orbit: the stream and the bright spot show in those maps where the fall says they should.' + cite(7)],
  ['Drawing them', 'In 2002 Robert Hynes wrote a program to draw such pairs from their measured figures. He found the true colours washed out to browns, and chose false ones.' + cite(12)],
];

const SPEC: [string, string][] = [
  ['White dwarf', `${PAIR.m1} suns · ${round(PAIR.wdKm, 100)} km radius · ${round(PAIR.wdKelvin, 1000)} K`],
  ['Red star', `${PAIR.m2} suns · ${round(DONOR.pole * A_KM, 1000)} to ${round((1 - L1) * A_KM, 1000)} km · ${PAIR.donorKelvin} K`],
  ['Apart', `${round(A_KM, 1000)} km · round in ${PAIR.hours} h`],
  ['Disk', `${round(PAIR.wdKm, 100)} to ${round(DISK.out * A_KM, 1000)} km · ${round(PAIR.diskKelvin[0], 100)} to ${round(PAIR.diskKelvin[1], 100)} K`],
  ['Gas', `${power(PAIR.givenSunsAYear)} suns a year given · ${power(PAIR.landingSunsAYear)} arriving`],
  ['Light', `${(PAIR_WATTS / SUN_WATTS).toFixed(2)} of the Sun’s · spot ${((WATTS.spot / PAIR_WATTS) * 100).toFixed(0)}%, white dwarf ${((WATTS.dwarf / PAIR_WATTS) * 100).toFixed(0)}%, red star ${((WATTS.donor / PAIR_WATTS) * 100).toFixed(0)}%`],
  ['Craft', `One · SLV-4 · ${((PAIR.range * A_KM) / 1e6).toFixed(2)} × 10⁶ km · tilted ${PAIR.tiltDeg}° · ${(CRAFT_SECONDS / 3600).toFixed(1)} h`],
  ['Units', 'The stars’ distance apart = 1'],
];

/** The pair from above its plane, to scale: the white dwarf and its disk, the stream, and the red star, with the point they turn about. */
function plan(): string {
  const f = (n: number): string => n.toFixed(2);
  const K = 20;
  const x0 = -MU * K - 2;
  return (
    '<svg class="plan" viewBox="-18 -18 36 36" role="img" aria-label="The pair from above, to scale">' +
    `<circle class="edge" cx="${f(x0)}" r="${f(DISK.out * K)}"/><circle class="hole" cx="${f(x0)}" r="${f(Math.max(WD_RADIUS * K, 0.25))}"/>` +
    `<ellipse class="shadow" cx="${f(x0 + K + ((DONOR.back - (1 - L1)) / 2) * K)}" rx="${f(((DONOR.back + 1 - L1) / 2) * K)}" ry="${f(DONOR.side * K)}"/>` +
    `<path class="path" d="M${f(x0 + L1 * K)} 0L${f(x0 + SPOT[0] * K)} ${f(SPOT[2] * K)}"/>` +
    `<circle class="body" cx="${f(x0 + SPOT[0] * K)}" cy="${f(SPOT[2] * K)}" r="0.34"/>` +
    `<circle class="body" cx="${f(x0 + MU * K)}" r="0.2"/>` +
    `<text x="${f(x0)}" y="${f(DISK.out * K + 2)}" text-anchor="middle">Disk</text>` +
    `<text x="${f(x0 + K)}" y="${f(DONOR.side * K + 2)}" text-anchor="middle">Red star</text>` +
    `<text class="dim" x="${f(x0 + SPOT[0] * K + 0.6)}" y="${f(SPOT[2] * K - 0.8)}">Spot</text>` +
    `<text class="dim" x="-17" y="16.95">${round(A_KM, 1000)} km between the stars · to scale</text>` +
    '</svg>'
  );
}

/** The notes on the white dwarf and the star it feeds on. */
export function createDwarfNotes(): Sheet {
  const sheet = createSheet({
    title: 'The system',
    sub: 'White dwarf · field notes',
    body:
      `<div class="lead"><figure>${plan()}<figcaption class="label">From above the pair’s plane</figcaption></figure>` +
      '<div><p>Two stars so close that one is feeding on the other. A white dwarf, the burnt-out core of a star like the Sun, and a small red star that goes round it every four hours. The red star’s gas spills across to the white dwarf in a thin stream, misses it, and gathers in a disk round it.</p>' +
      '<p>Nothing here is lit by anything else. The disk glows because it is warm gas, the white dwarf by what has fallen on it, the spot by the blow of the stream, and the red star, faintly, because it is a star. The picture is what the craft sees of that, going round the pair, on a quiet day: now and then such a pair flares up, and this one is not doing so.</p>' +
      '<p>It all runs on the real clock: the stars go round in under four hours, the craft in a day and a half, and everyone who opens the page finds each of them in the same place.</p></div></div>' +
      `<section><h3 class="label">The pair</h3><dl class="parts">${entries(PAIR_NOTES)}</dl></section>` +
      `<section><h3 class="label">The white dwarf</h3><dl class="parts">${entries(WD)}</dl></section>` +
      `<section><h3 class="label">The red star</h3><dl class="parts">${entries(DONOR_NOTES)}</dl></section>` +
      `<section><h3 class="label">Stream and disk</h3><dl class="parts">${entries(DISK_NOTES)}</dl></section>` +
      `<section><h3 class="label">The craft’s place</h3><dl class="parts">${entries(CRAFT)}</dl></section>` +
      `<section><h3 class="label">What each camera reads</h3><dl class="parts">${entries(CAMERAS)}</dl></section>` +
      `<section><h3 class="label">The sound</h3><dl class="parts">${entries(SOUND)}</dl></section>` +
      '<section><h3 class="label">What is real</h3><p>The page tries to say which of its parts are physics and which are picture.</p>' +
      `<dl class="parts truth">${entries(TRUTH)}</dl>` +
      '<p class="note">The share each part has of the pair’s light counts all of its light, most of which the eye does not see. The figures for the heat on the craft and on the red star are worked from the numbers above and are rough.</p></section>' +
      '<section><h3 class="label">Lineage</h3><p>No one has seen one of these pairs as more than a point of light. What is drawn here is what that point’s light, taken apart, says is there.</p>' +
      `<dl class="parts">${entries(LINEAGE)}</dl></section>` +
      `<section><h3 class="label">Specification</h3><dl class="spec">${entries(SPEC)}</dl></section>` +
      `<section><h3 class="label">References</h3><p>The published work behind each part. The raised numbers in the text lead here.</p>${references(REFS)}</section>`,
  });
  watchCites(sheet);
  return sheet;
}
