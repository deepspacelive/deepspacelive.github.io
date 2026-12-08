import { BEAM_SIGMA, CRAFT_RANGE, ORBIT_SECONDS, ORBIT_SPEED, PULSAR_PERIOD, PULSE_SIGMA, SEEN_PERIOD, STAR as BODY, TELESCOPE } from './scene/pulsar';
import { cite, createSheet, entries, references, watchCites, type Sheet } from './sheet';

// The star, as pulsar.frag.glsl draws it, and the craft's place by it. Everything below is worked from these.
const SUNS = BODY.suns;
const RS_KM = BODY.rsKm;
const STAR_RS = BODY.radius;
const STAR_KM = STAR_RS * RS_KM;
const CRAFT_KM = BODY.rangeKm;
/** The field at the magnetic poles, in gauss. */
const B_POLE = BODY.poleGauss;
/** How much light is reddened in climbing off the surface. */
const REDSHIFT = 1 / Math.sqrt(1 - 1 / STAR_RS);
/** Where the field would have to turn faster than light to keep up with the star. */
const LIGHT_CYLINDER_KM = (299792.458 * PULSAR_PERIOD) / (2 * Math.PI);
const GM = 1.32712e20 * SUNS;
/** The field where the craft is, over the magnetic equator: a dipole's falls as the cube of the distance. With a pole overhead it is twice this. */
const B_CRAFT = (B_POLE / 2) * (STAR_KM / CRAFT_KM) ** 3;
/** How long a beam takes to cross the craft, edge to edge at half its strength. */
const PULSE_SECONDS = 2.355 * PULSE_SIGMA;
/** The star's own light where the craft is, in watts on a square metre, and against sunlight at the Earth. */
const LIGHT = 5.670e-8 * BODY.kelvin ** 4 * (STAR_KM / CRAFT_KM) ** 2;
/** The field lines that leave the star for good, as a cone seen from the craft's distance: its half-width, in radians. */
const OPEN = Math.sqrt(CRAFT_KM / LIGHT_CYLINDER_KM);
/** What the star gives up in slowing down, in watts: a turning magnet's loss, B²R⁶Ω⁴ / 6c³ in gaussian units. */
const SPIN_DOWN = ((B_POLE ** 2 * (STAR_KM * 1e5) ** 6 * ((2 * Math.PI) / PULSAR_PERIOD) ** 4) / (6 * 2.99792458e10 ** 3)) * 1e-7;
/** All of that, spread over the two bundles of open field lines where the craft crosses them. */
const OPEN_FLUX = SPIN_DOWN / (2 * Math.PI * (CRAFT_KM * 1000 * OPEN) ** 2);
/** The electric field a body feels as the star's field sweeps over it, in volts a metre, over the magnetic equator. */
const SWEEP_VOLTS = ((2 * Math.PI * CRAFT_KM * 1000) / SEEN_PERIOD) * (B_CRAFT * 1e-4);
/** The finest thing a half-metre telescope tells apart in visible light, as a share of the star's width as seen. */
const SEEN_ACROSS = (2 * STAR_KM * REDSHIFT) / CRAFT_KM / ((1.22 * 550e-9) / TELESCOPE.metres);

/** A number as a few figures times a power of ten. */
const sci = (v: number, digits = 1): string => {
  const e = Math.floor(Math.log10(v));
  const sup = String(e).replace(/[-\d]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
  return `${(v / 10 ** e).toFixed(digits)} × 10${sup}`;
};

/** The published work each part of the page rests on: who and when, title, where, link. */
const REFS: [string, string, string, string][] = [
  ['Hewish, A. et al. (1968)', 'Observation of a rapidly pulsating radio source', 'Nature 217, 709', 'https://doi.org/10.1038/217709a0'],
  ['Goldreich, P. & Julian, W. H. (1969)', 'Pulsar electrodynamics', 'Astrophysical Journal 157, 869', 'https://doi.org/10.1086/150119'],
  ['Tan, C. M. et al. (2018)', 'LOFAR discovery of a 23.5 s radio pulsar', 'Astrophysical Journal 866, 54', 'https://doi.org/10.3847/1538-4357/aade88'],
  ['Greenstein, G. & Hartke, G. J. (1983)', 'Pulselike character of blackbody radiation from neutron stars', 'Astrophysical Journal 271, 283', 'https://doi.org/10.1086/161195'],
  ['Haberl, F. (2007)', 'The magnificent seven: magnetic fields and surface temperature distributions', 'Astrophysics and Space Science 308, 181', 'https://doi.org/10.1007/s10509-007-9342-x'],
  ['Heyl, J. S. & Shaviv, N. J. (2000)', 'Polarization evolution in strong magnetic fields', 'Monthly Notices of the RAS 311, 555', 'https://doi.org/10.1046/j.1365-8711.2000.03076.x'],
  ['Mignani, R. P. et al. (2017)', 'Evidence for vacuum birefringence from the first optical-polarimetry measurement of the isolated neutron star RX J1856.5−3754', 'Monthly Notices of the RAS 465, 492', 'https://doi.org/10.1093/mnras/stw2798'],
  ['Bignami, G. F. et al. (2003)', 'The magnetic field of an isolated neutron star from X-ray cyclotron absorption lines', 'Nature 423, 725', 'https://doi.org/10.1038/nature01703'],
  ['Lattimer, J. M. & Prakash, M. (2004)', 'The physics of neutron stars', 'Science 304, 536', 'https://doi.org/10.1126/science.1090720'],
];

const STAR: [string, string][] = [
  ['Mass and size', `${SUNS} suns in a ball ${(2 * STAR_KM).toFixed(0)} kilometres across: what is left of a heavy star’s core after the rest was blown off. A teaspoonful weighs two billion tonnes.${cite(9)}`],
  ['Surface', `Iron, crushed into a crust a few hundred metres deep under an atmosphere a few centimetres thick. Gravity there is ${sci((GM / (STAR_KM * 1000) ** 2) * REDSHIFT / 9.81, 1)} times the Earth’s, so nothing stands up from it: the tallest hill is a few millimetres. It is drawn smooth.`],
  ['Heat', `About ${(BODY.kelvin / 1000).toFixed(0)} thousand kelvin at its warmest: an old star, long since cooled from the million it was born near. That light peaks far in the ultraviolet, and what the eye gets is the tail of it: nearly the same blue-white all over, brighter where the surface is hotter and a shade less blue where it is coolest.`],
  ['Turning', `Once in ${PULSAR_PERIOD} seconds, on the real clock. That is slow: most pulsars turn in about a second, the fastest hundreds of times in one. A pulsar is born turning fast and its field brakes it, so one this slow is old, or was braked by a very strong field. One real pulsar is known with exactly this period.${cite(3)}`],
  ['Bent light', `The star is ${STAR_RS} of its own Schwarzschild radii across the half, close enough that its gravity bends its own light: the picture shows more than half of the surface at once, and the disc looks a quarter larger than the star is. Light also reddens by ${((REDSHIFT - 1) * 100).toFixed(0)} per cent in climbing off it.`],
];

const FIELD: [string, string][] = [
  ['Strength', `${sci(B_POLE)} gauss at the magnetic poles and half that round the magnetic equator: tens of millions of times the strongest steady field made in a laboratory. It has the shape of a bar magnet’s.`],
  ['Tilt', `The magnetic axis lies square across the axis the star turns about, so the two poles are carried round the star’s equator, one behind the other, and the whole field with them. Stars like that are known: they are the ones that give two pulses a turn.${cite(2)}`],
  ['The dark belt', `In a field this strong heat travels along the field and hardly across it. At the poles the field stands upright and the heat inside comes straight out; round the magnetic equator it lies flat, and the surface there is starved. The belt drawn across the star is that: the surface at under thirty thousand kelvin, and a fifth as bright to the eye as the poles.${cite(4)}`],
  ['The beams', `Radio waves leave along the magnetic axis, from above each pole, in a pencil a little over a degree wide. Nothing of them shows from the side at any wavelength: the waves go the way the beam points and nowhere else. The craft is in one only while a pole points at it, ${PULSE_SECONDS.toFixed(2)} of a second, twice in each turn.${cite(1)}`],
  ['The caps', 'The currents that make the beams land on the surface and heat it, in two spots some eighty metres across for a star this slow. They are far too small to see as discs: the X-ray view shows them as two points.'],
  ['How far it reaches', `The field turns with the star out to where it would have to move faster than light to keep up: ${(LIGHT_CYLINDER_KM / 1e6).toFixed(2)} million kilometres, three times the distance of the Moon. The craft is about a quarter of the way out, where the field is still the star’s own and goes round with it.${cite(2)}`],
];

const CRAFT: [string, string][] = [
  ['Where', `${(CRAFT_KM / 1000).toFixed(0)} thousand kilometres out, over the star’s equator, going round the way the star turns. From there the star is a disc ${(((2 * STAR_KM * REDSHIFT) / CRAFT_KM) * 206265).toFixed(0)} seconds of arc across, and half a metre of glass tells some ${(Math.round(SEEN_ACROSS / 10) * 10).toFixed(0)} points apart across it: enough for the belt and the warm poles, and no more. That softness is in the picture. Nearer in it would be sharper, and the orbit shorter and faster still.`],
  ['The orbit', `Once round in ${(ORBIT_SECONDS / 60).toFixed(1)} minutes, at ${(ORBIT_SPEED * 299792.458).toFixed(0)} kilometres a second. Nothing could hold still there: the star pulls with ${(Math.round(GM / (CRAFT_KM * 1000) ** 2 / 9.81 / 100) * 100).toFixed(0)} gravities, which an orbit does not feel. The sky behind the star goes round once in the same time.`],
  ['Why the equator', 'A beam a degree wide reaches only a craft that stays at one latitude, and the equator is the one latitude an orbit can keep. Off it by half a degree, the craft would hear nothing.'],
  ['What it sees turn', `The craft goes round the same way as the star, so the star has a little further to turn before the same face comes back: ${SEEN_PERIOD.toFixed(1)} seconds, not ${PULSAR_PERIOD}. The picture, the pulses and the sound all keep that time.`],
  ['Heat', `The star’s light falls on it with ${(LIGHT / 1000).toFixed(0)} kilowatts on a square metre, ${(LIGHT / 1361).toFixed(0)} times sunlight at the Earth, nearly all of it ultraviolet that no mirror turns away. The craft takes it as heat and runs at some ${(Math.round((LIGHT / (4 * 5.670e-8)) ** 0.25 / 50) * 50).toFixed(0)} K. At the hole it bears ${(Math.round(3e6 / LIGHT / 10) * 10).toFixed(0)} times as much.`],
  ['The field there', `${B_CRAFT.toFixed(1)} gauss over the magnetic equator and twice that under a pole: about what a compass feels on the Earth. But it sweeps over the craft at a quarter of the speed of light, which sets up ${Math.round(SWEEP_VOLTS / 1e3).toFixed(0)} thousand volts across every metre of it. The craft is one piece of metal, and bears it as a cage does.`],
  ['Attitude', 'As at the hole: the two cameras in its belt look at the star, and the cap looks at the sky a quarter-turn away. A ball of mirror does not mind which side the heat is on.'],
];

const CAMERAS: [string, string][] = [
  ['NAC', 'The picture an eye would get through the telescope: the blue-white ball, its dark belt going round, and no beam, no field lines and no glow about it, since none of those gives off light towards the craft. The sky round it is black. The field is a few hundredths of a degree across and the exposure is the star’s: no star behind it comes near to showing.'],
  ['POL', `The direction the light is polarised in. Light leaves the surface polarised across the field, and in a field this strong empty space itself holds that polarisation to the field for some seven star-radii on the way out. What is measured is the field’s direction up there.${cite(6, 7)}`],
  ['RAD', 'Not a picture. The craft’s radio receiver is the two whiskers on its mast, and two wires make no image: what they give is the power coming in. It is drawn as pulsar records have been since the first, one line to each turn of the star, the newest at the bottom. The two spikes on each line are the two poles’ beams crossing the craft.'],
  ['XRM', `Protons circling in the field take a narrow bite out of the X-ray spectrum, at an energy that tells the field’s strength: ${(0.635 * (B_POLE / 2e14) / REDSHIFT).toFixed(2)} to ${(0.635 * (B_POLE / 1e14) / REDSHIFT).toFixed(2)} keV here, from the equator to the poles. The colour is that energy. Only the ground round each pole is warm enough to shine at such energies, and the two caps: the rest of the star is dark to this instrument.${cite(8)}`],
  ['Chase', 'The craft from outside, through an ordinary lens. From there the star is no disc at all: a point, and far brighter than anything it lights. The line through the craft is its orbit, drawn in: straight as far as the eye can follow it, and faded out beyond.'],
];

const SOUND: [string, string][] = [
  ['The tone', `The craft’s magnetometer reads the field going round, once in ${SEEN_PERIOD.toFixed(1)} seconds. Played 4096 times faster, twelve octaves up, that is a steady tone at ${(4096 / SEEN_PERIOD).toFixed(0)} hertz. The two components across the line of sight go to the two ears, so the phase scope draws the turning itself.`],
  ['The octave above', 'The field’s pressure goes as its strength squared, which rises and falls twice in a turn: the same speeding-up puts it an octave over the tone.'],
  ['The swell', 'How loud the tone is follows how strong the field is where the craft is, as it happens: twice as strong with a pole overhead as over the magnetic equator.'],
  ['The pulse', 'The radio power the array takes in, put straight on the speaker and not shifted at all, as recordings of pulsars are made: a burst of noise as each pole goes by, over the faint hiss of the receiver.'],
];

const TRUTH: [string, string][] = [
  ['Worked out', 'The paths of light round the star, and how much of its surface shows. The shape of the field, its strength from pole to equator, and the X-ray energies that follow. The orbit: its period, its speed, and the star’s turn as seen from it. When each beam crosses the craft and for how long, which is what the radio record shows. How brightness and colour follow temperature in visible light, and how fast the X-ray glow dies away from the poles. The black sky behind the star, and the softness of the picture, which is the telescope’s own. The heat, the field and the voltage at the craft. The tone, its octave and its swell.'],
  ['Set by eye', 'How dark the belt is: the law is the published one, the number in it is chosen, and a real crust’s field need not be a plain bar magnet’s. The faint mottling. How far out the polarisation stops following the field. The lens: exposure, bloom, grain. The light on the craft, raised until the craft can be seen.'],
  ['Invented', `A craft that lives through the beams. The currents that make them run out along every field line that leaves the star for good, and at the craft’s distance that is a bundle ${((OPEN * 180) / Math.PI).toFixed(0)}° wide the half, round each pole: the craft is inside one for about ${((2 * OPEN / (2 * Math.PI)) * SEEN_PERIOD).toFixed(1)} seconds as each pole goes by. All that the star gives up in slowing, ${sci(SPIN_DOWN, 0)} watts, leaves through those two bundles, which is as much as ${sci(OPEN_FLUX, 0)} watts on a square metre there. How much of it is particles moving at nearly the speed of light is not settled; any real share is more than electronics have borne. The craft is drawn as bearing it.`],
];

const LINEAGE: [string, string][] = [
  ['The first pulsar', 'In 1967 Jocelyn Bell found a radio source that ticked every 1.34 seconds, as regular as a clock. It was a neutron star turning, and its beam crossing the Earth.' + cite(1)],
  ['Why it shines', 'Goldreich and Julian, 1969: a turning magnetised star cannot be surrounded by empty space. Its field pulls charge off the surface and drives it out along the field lines that leave from the poles.' + cite(2)],
  ['The slow ones', 'In 2018 a pulsar turning once in 23.5 seconds was found, far slower than any thought able to shine. This star borrows its period.' + cite(3)],
  ['Warm poles', 'Seven nearby neutron stars shine by their own heat and nothing else. Their X-rays rise and fall as they turn, which is how an uneven surface shows itself from too far off to resolve.' + cite(5)],
  ['Empty space, polarised', 'In 2017 the visible light of one of those seven was found to be polarised by sixteen per cent, more than the surface alone would give: taken as the first sign that a strong field makes empty space itself act on light.' + cite(7)],
  ['A field read from a spectrum', 'In 2003 dips at regular steps in the X-ray spectrum of a neutron star were read as charged particles circling in its field, giving the field’s strength at the surface directly.' + cite(8)],
];

const SPEC: [string, string][] = [
  ['Star', `${SUNS} suns · ${STAR_KM.toFixed(0)} km radius · ${STAR_RS} rs`],
  ['Radius', `rs = ${RS_KM.toFixed(2)} km`],
  ['Turn', `${PULSAR_PERIOD} s · ${SEEN_PERIOD.toFixed(2)} s as seen from the craft`],
  ['Field', `${sci(B_POLE)} G at the poles · axis square to the spin`],
  ['Beam', `${((2.355 * BEAM_SIGMA * 180) / Math.PI).toFixed(1)}° wide · pulse ${PULSE_SECONDS.toFixed(2)} s, twice a turn`],
  ['Surface', `${sci(BODY.kelvin, 0)} K · light reddened ×${REDSHIFT.toFixed(3)}`],
  ['Craft', `One · SLV-3 · ${(CRAFT_KM / 1000).toFixed(0)} × 10³ km (${sci(CRAFT_RANGE, 1)} rs) · ${(ORBIT_SECONDS / 60).toFixed(1)} min`],
  ['Units', 'rs = 1 · c = 1'],
];

/**
 * The system from above the axis the star turns about, as the card's plan shows it: the craft's orbit, the star at
 * its middle, and the magnetic axis lying across. The orbit is to scale; the star is drawn over a thousand times too big.
 */
function diagram(): string {
  const R = 13;
  return (
    '<svg class="plan" viewBox="-18 -18 36 36" role="img" aria-label="The craft’s orbit round the star, and the magnetic axis">' +
    `<circle class="path" r="${R}"/>` +
    '<path class="star" d="M-17 0H17"/>' +
    '<circle class="hole" r="1.1"/>' +
    `<circle class="body" cx="0" cy="${R}" r="0.34"/>` +
    '<text x="16.8" y="-0.9" text-anchor="end">Magnetic axis</text>' +
    `<text x="0" y="${R + 2}" text-anchor="middle">SLV-3</text>` +
    `<text class="dim" x="-17" y="16.95">Orbit ${(CRAFT_KM / 1000).toFixed(0)} × 10³ km · star not to scale</text>` +
    '</svg>'
  );
}

/** The notes on the pulsar: the star, its field, the craft's place by it, what each camera reads, the sound, and what is real. */
export function createPulsarNotes(): Sheet {
  const sheet = createSheet({
    title: 'The system',
    sub: 'Pulsar · field notes',
    body:
      `<div class="lead"><figure>${diagram()}<figcaption class="label">From above the spin axis</figcaption></figure>` +
      `<div><p>A neutron star, alone: ${SUNS} suns in a ball the width of a city, turning once in ${PULSAR_PERIOD} seconds, with a magnetic field a hundred billion times a fridge magnet’s. There is no disk, no companion and no cloud round it. One craft goes round it, ${(CRAFT_KM / 1000).toFixed(0)} thousand kilometres out.</p>` +
      '<p>Most of what a pulsar is known for cannot be photographed. A beam shows only to whoever stands in it. The field has no colour. The surface is too hot for its heat to show as colour. So the plain picture is a pale ball with one dark belt, and the rest of what is here is measured, each thing by the instrument that can reach it. The cameras on the craft’s card are those instruments.</p>' +
      '<p>The star turns and the craft goes round on the real clock, so everyone who opens the page sees the same face of the star at the same moment, and hears the pulse at the same moment.</p></div></div>' +
      `<section><h3 class="label">The star</h3><dl class="parts">${entries(STAR)}</dl></section>` +
      `<section><h3 class="label">The field</h3><dl class="parts">${entries(FIELD)}</dl></section>` +
      `<section><h3 class="label">The craft’s place</h3><dl class="parts">${entries(CRAFT)}</dl></section>` +
      `<section><h3 class="label">What each camera reads</h3><dl class="parts">${entries(CAMERAS)}</dl></section>` +
      `<section><h3 class="label">The sound</h3><p>Nothing in it is composed. Each voice is a quantity the craft measures, brought into hearing by one rule.</p><dl class="parts">${entries(SOUND)}</dl></section>` +
      '<section><h3 class="label">What is real</h3><p>The page tries to say which of its parts are physics and which are picture.</p>' +
      `<dl class="parts truth">${entries(TRUTH)}</dl>` +
      '<p class="note">The figures for the heat, the voltage and the beams at the craft are worked from the numbers above and are rough.</p></section>' +
      '<section><h3 class="label">Lineage</h3><p>No one has been near a neutron star. What is drawn here rests on what has been measured from far off.</p>' +
      `<dl class="parts">${entries(LINEAGE)}</dl></section>` +
      `<section><h3 class="label">Specification</h3><dl class="spec">${entries(SPEC)}</dl></section>` +
      `<section><h3 class="label">References</h3><p>The published work behind each part. The raised numbers in the text lead here.</p>${references(REFS)}</section>`,
  });
  watchCites(sheet);
  return sheet;
}
