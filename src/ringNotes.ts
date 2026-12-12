import { CATCH, ENGINES, FEATHER, LEDGE, ORBIT_SPEED_THERE, PENUMBRA, postOrbit, RING, SHADE_RATE, SHADES, SPIN_SECONDS, SPIN_SPEED, SUN } from './scene/ring';
import { cite, createSheet, entries, references, watchCites, type Sheet } from './sheet';

// The ring as ring.frag.glsl draws it. Everything below is worked from the numbers in scene/ring.ts.
const KM = 1000; // megametres to kilometres
const EARTH_AREA = 5.101e8; // square kilometres
const AREA = 2 * Math.PI * RING.radius * KM * RING.width * KM;
/** What a ring spun this fast asks of its stuff: its speed squared, joules a kilogram. A thing held together by strength alone must have this much strength for its weight. */
const NEEDED = (SPIN_SPEED * 1e6) ** 2;
/** The strongest stuff known, for its weight: a carbon nanotube, about a hundred gigapascals at 1.3 tonnes a cubic metre. */
const KNOWN = 100e9 / 1300;
/** How wide a shadow's soft edge is on the floor, megametres, and how long it takes to pass a place. */
const EDGE = 2 * PENUMBRA * RING.radius;
const BAND = (Math.PI * RING.radius) / SHADES.count;
const DUSK_HOURS = (EDGE / BAND) * (SHADES.day / 2 / 3600);
/** The night's light: what the lit stretches of the ring send down on a dark one, against daylight. (A strip of floor at angle t round the ring gives W/4R of its own brightness for each radian, whatever t is: all round, half of it lit, at an albedo of 0.3.) */
const RINGSHINE = (0.3 / Math.PI) * ((Math.PI * RING.width) / (4 * RING.radius));
/** What the wall's track has to take off a craft that comes alongside in orbit: its speed, and the time and distance at `CATCH.gees`. */
const CAUGHT = (SPIN_SPEED - ORBIT_SPEED_THERE) * 1e6;
const CATCH_SECONDS = CAUGHT / (CATCH.gees * 9.80665);
const CATCH_KM = (CAUGHT * CATCH_SECONDS) / 2 / 1000;
const FLOOR = postOrbit('floor'), RIM = postOrbit('rim');

const sci = (v: number, digits = 1): string => {
  const e = Math.floor(Math.log10(v));
  const sup = String(e).replace(/[-\d]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  return `${(v / 10 ** e).toFixed(digits)} × 10${sup}`;
};

const REFS: [string, string, string, string][] = [
  ['Niven, L. 1970', 'Ringworld', 'Ballantine Books', 'https://en.wikipedia.org/wiki/Ringworld'],
  ['Dyson, F. J. 1960', 'Search for artificial stellar sources of infrared radiation', 'Science 131, 1667', 'https://doi.org/10.1126/science.131.3414.1667'],
  ['McInnes, C. R. 2003', 'Non-linear dynamics of ring world systems', 'Journal of the British Interplanetary Society 56, 308', 'https://eprints.gla.ac.uk/38'],
  ['McInnes, C. R. 2025', 'Ringworlds and Dyson spheres can be stable', 'Monthly Notices of the Royal Astronomical Society 537, 1249', 'https://academic.oup.com/mnras/article/537/2/1249/7989465'],
  ['Bodhaine, B. A., Wood, N. B., Dutton, E. G. & Slusser, J. R. 1999', 'On Rayleigh optical depth calculations', 'Journal of Atmospheric and Oceanic Technology 16, 1854', 'https://doi.org/10.1175/1520-0426(1999)016%3C1854:ORODC%3E2.0.CO;2'],
  ['Schneider, A. & Vos, N. 2015', 'The real-time volumetric cloudscapes of Horizon: Zero Dawn', 'SIGGRAPH 2015, Advances in Real-Time Rendering in Games', 'https://www.advances.realtimerendering.com/s2015/The%20Real-time%20Volumetric%20Cloudscapes%20of%20Horizon%20-%20Zero%20Dawn%20-%20ARTR.pdf'],
  ['Hillaire, S. 2016', 'Physically based sky, atmosphere and cloud rendering in Frostbite', 'SIGGRAPH 2016, Physically Based Shading in Theory and Practice', 'https://media.contentapi.ea.com/content/dam/eacom/frostbite/files/s2016_pbs_frostbite_sky_clouds.pdf'],
  ['Cox, C. & Munk, W. 1954', 'Measurement of the roughness of the sea surface from photographs of the sun’s glitter', 'Journal of the Optical Society of America 44, 838', 'https://doi.org/10.1364/JOSA.44.000838'],
  ['NASA Goddard Space Flight Center', 'Black Marble: the Earth at night from the VIIRS day/night band', 'blackmarble.gsfc.nasa.gov', 'https://blackmarble.gsfc.nasa.gov'],
  ['NASA Earth Observatory', 'Shedding light on urban development', 'science.nasa.gov', 'https://science.nasa.gov/earth/earth-observatory/shedding-light-on-urban-development-149062'],
  ['King, M. D., Platnick, S., Menzel, W. P., Ackerman, S. A. & Hubanks, P. A. 2013', 'Spatial and temporal distribution of clouds observed by MODIS onboard the Terra and Aqua satellites', 'IEEE Transactions on Geoscience and Remote Sensing 51, 3826', 'https://modis-atmosphere.gsfc.nasa.gov/sites/default/files/ModAtmo/King_et_al.2013.pdf'],
  ['Bouthors, A. & Neyret, F. 2004', 'Modeling clouds shape', 'Eurographics 2004, short presentations', 'https://diglib.eg.org/handle/10.2312/egs20041020'],
  ['Galin, E., Peytavie, A., Guérin, E. & Beneš, B. 2011', 'Authoring hierarchical road networks', 'Computer Graphics Forum 30, 2021', 'https://www.cs.purdue.edu/homes/bbenes/papers/Galin11CGF.pdf'],
  ['World Meteorological Organization 2017', 'Cumulus (Cu)', 'International Cloud Atlas', 'https://cloudatlas.wmo.int/en/cumulus-cu.html'],
  ['Stevens, B. et al. 2020', 'Sugar, gravel, fish and flowers: mesoscale cloud patterns in the trade winds', 'Quarterly Journal of the Royal Meteorological Society 146, 141', 'https://doi.org/10.1002/qj.3662'],
  ['Lesiv, M. et al. 2019', 'Estimating the global distribution of field size using crowdsourcing', 'Global Change Biology 25, 174', 'https://doi.org/10.1111/gcb.14492'],
  ['Wood, R. & Field, P. R. 2011', 'The distribution of cloud horizontal sizes', 'Journal of Climate 24, 4800', 'https://doi.org/10.1175/2011JCLI4056.1'],
  ['Bohren, C. F. 1987', 'Multiple scattering of light and some of its observable consequences', 'American Journal of Physics 55, 524', 'https://doi.org/10.1119/1.15109'],
  ['White, K., Walden, J., Drake, N., Eckardt, F. & Settle, J. 1997', 'Mapping the iron oxide content of dune sands, Namib Sand Sea, Namibia, using Landsat Thematic Mapper data', 'Remote Sensing of Environment 62, 30', 'https://doi.org/10.1016/S0034-4257(97)00068-0'],
  ['Zhao, G. & Di Girolamo, L. 2004', 'A cloud fraction versus view angle technique for automatic in-scene evaluation of the MISR cloud mask', 'Journal of Applied Meteorology 43, 860', 'https://misr.jpl.nasa.gov/media/documents/Zhao2004-JAM.pdf'],
  ['Lovejoy, S. 1982', 'Area-perimeter relation for rain and cloud areas', 'Science 216, 185', 'https://doi.org/10.1126/science.216.4542.185'],
  ['Brenguier, J.-L., Pawlowska, H., Schüller, L., Preusker, R., Fischer, J. & Fouquart, Y. 2000', 'Radiative properties of boundary layer clouds: droplet effective radius versus number concentration', 'Journal of the Atmospheric Sciences 57, 803', 'https://doi.org/10.1175/1520-0469(2000)057%3C0803:RPOBLC%3E2.0.CO;2'],
];

const THE_RING: [string, string][] = [
  ['What it is', `A band round a star like the Sun, at the Earth’s distance from it: ${(RING.radius / 1000).toFixed(0)} million kilometres in radius and ${(RING.width / 1000).toFixed(1)} million wide, with a wall ${(RING.wall * KM).toFixed(0)} kilometres high along each rim. Its inner face, the one turned to the star, is the floor. Nobody made it that this page knows of. The idea is from a novel.${cite(1)}`],
  ['Its room', `${sci(AREA)} square kilometres of floor: ${(AREA / EARTH_AREA / 1e6).toFixed(1)} million times the Earth’s surface.`],
  ['Why it turns', `Nothing holds anything to the floor but the turning. It goes round once in ${(SPIN_SECONDS / 86400).toFixed(2)} days, the floor at ${(SPIN_SPEED * KM).toFixed(0)} kilometres a second, and at that speed whatever stands on it is pressed to it as hard as the Earth presses: the speed squared over the radius is ${RING.gravity.toFixed(2)} metres a second squared. Up is towards the star.`],
  ['What that asks', `An orbit at this distance goes at ${(ORBIT_SPEED_THERE * KM).toFixed(1)} kilometres a second. The ring goes ${(SPIN_SPEED / ORBIT_SPEED_THERE).toFixed(0)} times faster, so the star’s pull holds it together hardly at all: it is held by its own strength, like a flywheel. For that its stuff needs a strength, for its weight, of ${sci(NEEDED)} joules a kilogram. The best there is has about ${sci(KNOWN)}: short by a factor of ${(Math.round(NEEDED / KNOWN / 1000) * 1000).toLocaleString('en')}.`],
  ['Whether it stays put', `Not by itself. A solid ring round a star is balanced only with the star dead centre, and the balance is the kind a pencil has on its point: pushed a little off, within its own plane, it drifts further. Something would have to keep nudging it back.${cite(3)} It has been worked out more lately that there are arrangements, with a second massive body, in which a ring is held without help; this ring is not one of them.${cite(4)}`],
  ['Its back', 'The face turned away from the star. No daylight ever reaches it: starlight, and near the rims the light of the engines, is all it has. The floor is taken to be a skin, pressed into the shape of its country, so most of the back is that country inside out: sea beds stand out as blisters, mountain ranges are furrows. What is built on it is built in lengths, one to each engine and each the same: ribs across and cables along; at each engine a spine, a great beam from rim to rim that carries its push; and along both rims a belt of plant a hundred and fifty thousand kilometres wide, in blocks tens of thousands of kilometres long. Among the blocks are the radiators, black to the eye and bright to the thermal camera, where the ring sheds its heat. All of this is invented.'],
  ['The engines', `What keeps it centred. Along both rims, on the outside, one every ${(ENGINES.spacing * KM).toLocaleString('en')} kilometres, each throws a flame ${(ENGINES.flame * KM).toLocaleString('en')} kilometres long straight out from the star. They are drawn all alight; a real set would burn only on the side the ring had drifted towards. The idea is from the novel’s sequel, which was written to answer the readers who had done the sum.${cite(1)}`],
  ['The air', `The same as the Earth’s, as deep and as heavy, kept from spilling over the rims by the walls: a ${(RING.wall * KM).toFixed(0)}-kilometre wall stands above all but a trace of it. At the picture’s scale it is a film on the floor, and shows only in what it does to the light.`],
];

const DAY: [string, string][] = [
  ['The star does not move', 'From any place on the floor the star stands straight overhead and stays there. Left alone it would always be noon.'],
  ['The shades', `${SHADES.count} dark plates go round the star, ${(SHADES.radius / 1000).toFixed(0)} million kilometres out, each ${(SHADES.width / 1000).toFixed(1)} million kilometres wide and as long as the gap to the next. Each throws a shadow across the whole width of the floor. The plates go round a little slower than the floor, by one plate and one gap in ${(SHADES.day / 3600).toFixed(0)} hours: so a place on the floor has twelve hours under a gap and twelve under a plate.`],
  ['How they are held', `Not by orbiting. A free orbit at their distance would take ${((2 * Math.PI) / Math.sqrt(SUN.gm / SHADES.radius ** 3) / 86400).toFixed(0)} days, and they go round in ${((2 * Math.PI) / SHADE_RATE / 86400).toFixed(1)}. They are taken to be strung together in a hoop that is spun, as the ring is, with the wire between them carrying the difference. This too is from the novel.${cite(1)}`],
  ['Dusk and dawn', `Left to the sums there would be no sunset. The star does not go down, its light never comes in low through the air, and nothing reddens it: a plate’s straight edge would slide across the disc and put it out, as in an eclipse, over ${DUSK_HOURS.toFixed(1)} hours and ${(EDGE / 1000).toFixed(1)} million kilometres of floor, in plain white fading to black.`],
  ['The glass', `So the plates are given ends of glass: the last ${(FEATHER * 2 * 100).toFixed(0)} per cent of each, at both ends, thins towards its edge, and is of a kind that stops blue light before green and green before red. Day then goes out through gold, orange and deep red, and comes back the same way, over about ${(((FEATHER * (2 * Math.PI) / SHADES.count + 2 * PENUMBRA) * RING.radius) / BAND * (SHADES.day / 2 / 3600)).toFixed(0)} hours. This is invented, and for no better reason than that whoever built a world would want an evening in it. Seen from far off, each lit stretch of the arch has an end of each colour.`],
  ['Night', `A dark stretch of floor is lit by the rest of the ring: the lit stretches of the arch overhead. That comes to about a ${(Math.round(1 / RINGSHINE / 50) * 50).toFixed(0)}th of daylight, some hundreds of times a full Moon. The craft’s camera opens up for it, which is why the lit arch burns out white in the night picture.`],
  ['The arch', 'There is no horizon. The floor rises ahead and behind, narrows with distance, and goes up the sky as a band of day and night that passes behind the star. Straight overhead it is three hundred million kilometres off, and a third of a degree wide.'],
];

const FLOOR_NOTES: [string, string][] = [
  ['Its country', 'Invented, by rule. The floor is a hundred and twenty Earths wide and its seas and lands are of the Earth’s own sizes, so there are a great many of them: a pixel far up the arch holds whole continents. They are gathered into wetter and drier, higher and lower regions hundreds of thousands of kilometres across, which is what shows from far off.'],
  ['Small things', `Close to, no country is all of one cover. Woods stand in patches and tongues with ragged edges, from a few hundred metres to tens of kilometres across: most of the land where it is wet and nobody farms it, a tenth of it where it is farmed. Every stream, down to the smallest a pixel can hold, has a line of trees along it, so the country is veined with them, finer the closer one looks. Hills and mountains are creased into ridges and valleys, bare on the ridges. Dry country is pale sand in places, dark gravel and rock in others, rusty red in others; and a sea of sand is not one colour either, but goes from pale yellow to rust red across a zone tens of kilometres wide where sand blown in from two sources meets.${cite(19)} Where people have settled, the land is fields of the size fields are on the Earth, a few hundred metres to a kilometre and more on a side:${cite(16)} blocks between lanes, each cut into pieces of their own crop, green, ripening gold, ploughed brown or grass, with hedges between. Nor does it all run one way: each stretch of farmland some ten kilometres across is laid out on its own, its blocks at a slant of their own and larger or smaller than its neighbours’, so the country is a patchwork and not one grid, which from high up would look like a picture’s pixels. And each district sows on its own calendar, so from high up the farmland is mottled green beside gold beside brown. Rivers wind down to the sea with green along both banks, and there are lakes in the low ground. All of it is made by rule, like the rest.`],
  ['Who lives there', 'Someone does. On low ground that is neither desert nor ice, most thickly by water, gathered into settled provinces and within them into cities. By day a city is a grey smudge. Who they are the page does not say.'],
  ['Their lights', `Drawn after the Earth’s own night side, as satellites and the space station’s crews have photographed it.${cite(9, 10)} A city is brightest at its middle and fades outwards, but it is not round: it has spread along the lie of the land, in arms and with gaps. Close to, it is not an even glow but a stipple of lit places, solid at its heart and broken at its edge. Half the cities have gone over to white lamps at the middle and keep the old yellow ones at the edge. A few cities are very large and most are small. Roads run between neighbouring towns, nearly straight, each to the next along, the next across and one diagonal neighbour, as road networks are laid out by program;${cite(13)} they are lit in beads, the villages strung out along them. The coast is a sharp edge, lit on one side and black on the other. A city under cloud is not put out: its light comes up through the cloud as an orange glow, and lights the cloud’s underside. On the shallow seas there are fishing fleets, each boat a greenish lamp, and in the dry country the odd flare where gas is burnt off. The lamps come on as the day goes. From far off no one town can be told from another and a settled country is a faint warm glow.`],
  ['Its colours', 'Deep water takes in nearly all the light that falls straight down on it. Only over a sandy bed a few metres down, a narrow fringe along the shore, does it give much back, turquoise; over the shelves it is a dark green-blue, over the open sea darker and bluer, greener where it is rich in plankton. Forest is dark, grass lighter, dry country lighter still, snow and cloud brightest. These are the Earth’s own figures for how much each sends back.'],
  ['The sky in the water', 'Water is a mirror: a poor one seen from above, a good one seen along it. What it shows is the sky over it, which from down there is blue, the air’s own scattered light. So the sea takes on a blue sheen that strengthens towards the distance, and loses most of it in a cloud’s shadow.'],
  ['The star in the water', `With the star straight overhead, its reflection in the sea lies straight below whoever looks: only from nearly above. It is spread by the waves into a patch some twenty degrees wide.${cite(8)} The craft that looks along the floor never sees it.`],
  ['The air’s blue', `Air scatters blue light more than red. Looking straight down through it one sees the ground with a little blue laid over it; looking along the floor, through fifty times as much air, one sees mostly the air. The amounts are the Earth’s air’s own.${cite(5)}`],
  ['Cloud, close to', `From the wall the cloud is near enough to be more than a pattern, and there it is made the way it is for films and games.${cite(6, 7)} The weather says how much of the sky a place has under cloud. Close to, that cloud does not stand evenly: satellites see fair-weather cumulus strewn like sugar least often, and most often as gravel, heaps strung along arcs where cold air from an earlier shower has spread, or as flowers, clumps tens of kilometres across with clear sky between.${cite(15)} So here. Each cloud is built as a cumulus is, at the Earth’s sizes, and as on the Earth there are many more small ones than large, in one long run from the smallest to the largest:${cite(17)} heaps a few hundred metres across; the common fair-weather kind, a kilometre or two across and half as deep; and clusters five to ten kilometres across, with heaps standing up from them as turrets; and on all of them knobs a few hundred metres across.${cite(12, 14)} A heap stands on a flat foot with steep sides and is rounded off at its crown, and its turrets bulge out over its edge, so that its outline is lobed and not round: a cloud’s outline is as ragged at a kilometre as at a thousand, its length growing faster with its size than a smooth one’s would.${cite(21)} (A field of noise cut off at a level, which is how cloud is often drawn, gives peaks and creases, and a heap of it looks like a range of mountains.) Each heap stands anywhere in its own cell, by chance: heaps kept near the middles of their cells line up with their neighbours, and a few together come out square. The ground under them is bent a little first, so that no outline is drawn with compasses; never further than its bends are long, or it folds over and draws a heap as a splinter. Each line of sight is stepped through the weather; where it goes into a cloud, the place is found exactly by halving, and the steps after it are counted from there, so that the stepping leaves no weave on the cloud’s face.`],
  ['Its light', `It is lit from straight above. A thick cloud takes the light on its face as a matt wall does, by how square the face stands to it: a heap’s crown is brightest, and its flanks and the clefts between its turrets are dimmer. But light in cloud is not simply stopped: it is turned aside again and again, by water drops mostly forwards, and goes on down much further than a line of sight goes in. So a cloud is bright well down into itself, and its sides and underneath have the blue of the sky and the brightness of the ground below. And a thin cloud sends back less than a thick one, because most of what falls on it goes on through: a heap a kilometre deep is nearly white, and the smallest heaps, and every heap’s thinning edge, are grey.${cite(18)} More so than their depth alone would make them: a heap holds more water the higher it goes, so one twice as deep stops three times as much light, and one a fifth as deep only a fifteenth.${cite(22)}`],
  ['Its shadow', `Straight below it, where from the side it shows clear of the cloud. A shadow is not black: the whole sky still lights the ground in it, and that light is blue. How dark it is goes by how deep the cloud over it is: under a heap a kilometre deep the ground has a fifth of the star’s light, under a thin one most of it;${cite(18)} so its edge is soft, because a cloud’s edge is thin. Cumulus is low cloud, and its feet are drawn a kilometre and a half up.${cite(14)} Under a star that never leaves the top of the sky a cloud hides most of its own shadow, but a heap this small leaves a crescent of it showing on the near side. The weather is carried along the ring at thirty metres a second. Further off than a heap can be drawn, the cloud is drawn flat, as much of it as the heaps would cover; and from every other craft it is flat throughout. Seen aslant, though, heaps hide more of the ground than they stand on, because the line of sight meets their sides as well as their tops, and the gaps between them close up towards the horizon, as satellites looking aslant find more of the sky under cumulus than those looking straight down.${cite(20)} So the flat cloud is drawn thicker the lower it is seen, and greyer by its sides, which the star overhead lights aslant.`],
  ['The blue line', 'Along both rims the air stands edge on against the black of space, lit from above: white at its foot, where it is thick, and deep blue where it thins out, as round the edge of the Earth. It is there, and it is far too fine to see: the air is a hundred kilometres high and a rim is hundreds of thousands of kilometres off, so true to scale the line would be a hundredth of a pixel deep. It is drawn a few pixels deep. At dusk it takes the colour of the light.'],
  ['The weather', 'No storm winds up into a spiral here. On the Earth, air moving over the ground is pushed aside by the planet’s turning, and that is what winds a storm. Here the turning is about an axis that lies along the floor, across the ring: it pushes what moves along the ring up or down, and what moves across the ring not at all. So cloud comes in banks, streets and cells. This follows from the turning; the clouds themselves are drawn by rule.'],
  ['The walls', `Bare rock, standing ${(RING.wall * KM).toFixed(0)} kilometres in from each rim. The floor climbs towards them.`],
];

const CRAFT: [string, string][] = [
  ['Not on the ring', 'Three of the four are in plain orbits round the star, as planets would be, and the ring turns past them. Nothing they carry could match the floor’s speed, and none of them hovers.'],
  ['SLV-5, over the floor', `${((RING.radius - FLOOR.radius) * KM).toLocaleString('en')} kilometres up, a tenth of the way to the Moon’s distance. It goes round the star in ${(FLOOR.seconds / 86400).toFixed(0)} days at ${(FLOOR.speed * KM).toFixed(1)} kilometres a second; the floor under it goes by at ${((SPIN_SPEED - FLOOR.speed) * KM).toFixed(0)}. It looks back along the floor, the way the country comes from. Its orbit is tipped a seventh of a degree, which carries it from near one rim to near the other and back each year.`],
  ['SLV-6, high over the floor', `${((RING.radius - RIM.radius) * KM).toLocaleString('en')} kilometres up, on an orbit tipped a ninth of a degree, which carries it from side to side over the floor and back each year. From there the floor is a ribbon up the middle of the picture, and space shows on both sides of it.`],
  ['SLV-9, outside', `${((postOrbit('under').radius - RING.radius) * KM).toLocaleString('en')} kilometres off the ring’s back, in its plane, and so in its shadow for good: the star never shows. Its camera is open ${(5e7).toExponential(0).replace('e+', ' × 10^')} times wider than by day, which is how the back shows at all, and why the sky behind it is full of stars.`],
  ['SLV-10, on the wall', `The one that is not in orbit. To stand on the ring a craft must gain ${(CAUGHT / 1000).toFixed(0)} kilometres a second, which no engine of its own could give it. The wall is taken to have a track along its top that takes hold of whatever comes alongside and brings it up to speed: at ${CATCH.gees} gravities that takes ${(CATCH_SECONDS / 3600).toFixed(1)} hours and ${(CATCH_KM / 1e6).toFixed(1)} million kilometres of track, a hundred-and-thirtieth of the way round. This is invented, after the novel’s own way of landing ships.${cite(1)} It was then set down on a ledge of the wall’s inner face, ${(LEDGE * KM).toFixed(0)} kilometres over the floor: above all but a trace of the air, and near enough to the weather to see its shape. From there it looks in across the floor, and nothing in its picture moves but the weather and the hour.`],
  ['In the shadows too', 'The two craft near the floor are inside the shades’ shadows as the floor is. Being slower than the shades, they are overtaken: about ten hours in the light and ten in the dark.'],
];

const CAMERAS: [string, string][] = [
  ['WFI', 'The plain picture. By day it is exposed for the lit floor, and few stars show. As the light fails it opens up, by night fiftyfold, though not so far as to make dusk as bright as day.'],
  ['SPM · line shift', `How fast each thing is coming or going. The floor moves at ${(SPIN_SPEED / 299.792 * 100).toFixed(2)} per cent of the speed of light: coming on one side of the arch, going on the other.`],
  ['TIR · temperature', 'The floor’s own warmth. Day and night differ by a few degrees; cloud tops and high ground are colder. The back of the ring, which never sees the star, is near the cold of space. The shades are the hottest things in the picture after the star: black, and fourteen times nearer the star’s fire than the floor is, a thin plate comes to some 640 K and sheds that from both faces, so the dark face is as hot as the lit one.'],
  ['XRM · X-rays', 'Only the star’s thin outer air gives any. Everything built here is dark to it.'],
];

const TRUTH: [string, string][] = [
  ['Worked out', 'The ring’s speed from its radius and the gravity wanted. The shades’ rate from the length of the day. The width of dusk from the star’s size. How bright night is. Every craft’s orbit, period and speed. Where each thing is in the picture: the floor, the walls, the shades and the star are found exactly, ray by ray. The air’s blue, from the Earth’s air.'],
  ['Taken from the Earth', `The sizes of seas and lands. How much light each kind of ground sends back: deep water a twentieth, forest a tenth, dry sand a third, snow and thick cloud most of it. How much cloud there is: the Earth has two thirds of its sky under cloud, and the floor is drawn a little clearer than that, at about a half, so that more of it shows.${cite(11)} How its cities are lit.`],
  ['Invented', 'The ring. Its width, the number of its shades and where they stand. Every sea, shore, river, field, city and cloud, which come from noise by rule. That anyone lives there. The engines on the rims, the ribs and cables of the back, and the track on the wall that catches a craft. That the shades are black, with ends of red-passing glass that make an evening and a morning, and the ring’s back plain.'],
  ['Set by eye', 'The exposure by day and by night. How deep the blue line of air along the rims is drawn: hundreds of times deeper than it is. How bright the star’s disc and the skirt of light round it are drawn: the true disc is a hundred thousand times brighter than the floor. How far each kind of country fades into a mixture with distance, and how much cloud each province has under it, seen from far off.'],
  ['Left out', 'The shadows of clouds seen from far off. The heights of the land, which the picture treats as flat. The seasons, of which a ring has none. Whatever keeps the ring centred on its star.'],
];

const LINEAGE: [string, string][] = [
  ['A shell', `In 1960 it was pointed out that a people short of room and energy might take their planets apart and spread the stuff round their star, to catch all of its light, and that the waste heat of such a thing could be looked for.${cite(2)}`],
  ['A ring', `Ten years later a novel cut the shell down to a band, which can be spun for weight, and gave it rim walls, shadow squares and a floor of country.${cite(1)} It was soon pointed out, by readers, that such a ring would not stay centred on its star.`],
  ['The sums', `That it would not was worked through in full in 2003: one point of balance, and an unsteady one.${cite(3)} In 2025 the same author found arrangements with two massive bodies in which a ring, or a shell, can be held steady.${cite(4)}`],
];

const SPEC: [string, string][] = [
  ['Radius', `${(RING.radius * KM).toLocaleString('en')} km`],
  ['Width', `${(RING.width * KM).toLocaleString('en')} km`],
  ['Rim walls', `${(RING.wall * KM).toLocaleString('en')} km`],
  ['Floor speed', `${(SPIN_SPEED * KM).toFixed(1)} km/s`],
  ['One turn', `${(SPIN_SECONDS / 86400).toFixed(2)} d`],
  ['Weight on the floor', `${RING.gravity.toFixed(2)} m/s²`],
  ['Shades', `${SHADES.count}, at ${(SHADES.radius * KM).toLocaleString('en')} km`],
  ['Day', `${(SHADES.day / 3600).toFixed(0)} h`],
  ['Star', `${SUN.kelvin} K, ${(SUN.radius * KM).toLocaleString('en')} km in radius`],
];

/** The ring from along its axis: the hoop, the shades inside it, the star, and where the craft go. */
function diagram(): string {
  const R = 14, S = (R * SHADES.radius) / RING.radius;
  const pitch = (2 * Math.PI * S) / SHADES.count;
  return (
    '<svg class="plan" viewBox="-18 -18 36 36" role="img" aria-label="The ring from along its axis, with the shades and the star inside it">' +
    `<circle class="path" r="${R}" stroke-dasharray="none"/>` +
    `<circle class="star" r="${S.toFixed(2)}" fill="none" stroke-dasharray="${(pitch / 2).toFixed(3)} ${(pitch / 2).toFixed(3)}"/>` +
    '<circle class="hole" r="0.5"/>' +
    `<circle class="body" cx="0" cy="${R - 0.5}" r="0.34"/>` +
    `<text x="0" y="${R + 2.4}" text-anchor="middle">SLV-5 · SLV-6</text>` +
    `<text x="${(S + 0.8).toFixed(2)}" y="0.5">Shades</text>` +
    '<text class="dim" x="-17" y="16.95">To scale, but for the star</text>' +
    '</svg>'
  );
}

/** The notes on the ring: what it is, its day and night, its floor, the craft's places, what each camera reads, and what is real. */
export function createRingNotes(): Sheet {
  const sheet = createSheet({
    title: 'The system',
    sub: 'Ring · field notes',
    body:
      `<div class="lead"><figure>${diagram()}<figcaption class="label">From along the axis</figcaption></figure>` +
      '<div><p>The other systems on this page are things the sky has. This one is not. It is a thing someone might build: a band right round a star, spun for weight, with a world laid out on its inner face. Nothing like it has been seen, and there are good reasons to think nothing like it could be made of any stuff there is.</p>' +
      '<p>It is drawn all the same, and drawn as if it were there: the sizes, speeds, shadows and light are worked out, and where the page has had to make something up it says so below.</p>' +
      '<p>The ring turns, the shades go round and the craft keep their orbits on the real clock, so everyone who opens the page sees the same hour of the same day on the floor.</p></div></div>' +
      `<section><h3 class="label">The ring</h3><dl class="parts">${entries(THE_RING)}</dl></section>` +
      `<section><h3 class="label">Day and night</h3><dl class="parts">${entries(DAY)}</dl></section>` +
      `<section><h3 class="label">The floor</h3><dl class="parts">${entries(FLOOR_NOTES)}</dl></section>` +
      `<section><h3 class="label">The craft’s places</h3><dl class="parts">${entries(CRAFT)}</dl></section>` +
      `<section><h3 class="label">What each camera reads</h3><dl class="parts">${entries(CAMERAS)}</dl></section>` +
      '<section><h3 class="label">What is real</h3><p>The page tries to say which of its parts are physics and which are picture. Here more of it is picture than anywhere else.</p>' +
      `<dl class="parts truth">${entries(TRUTH)}</dl></section>` +
      `<section><h3 class="label">Lineage</h3><dl class="parts">${entries(LINEAGE)}</dl></section>` +
      `<section><h3 class="label">Specification</h3><dl class="spec">${entries(SPEC)}</dl></section>` +
      `<section><h3 class="label">References</h3><p>The published work behind each part. The raised numbers in the text lead here.</p>${references(REFS)}</section>`,
  });
  watchCites(sheet);
  return sheet;
}
