// Main HDR scene: a lensed black hole with its accretion disk and a star in
// orbit round it, over procedural stars and the baked nebula cubemap.
// World units: Schwarzschild radius = 1, black hole at the origin, disk in the y = 0 plane.
#include "lib/common.glsl"

uniform vec2 uRes;
uniform float uTime;
uniform vec3 uCamPos;
uniform mat3 uCam;        // columns: right, up, forward
uniform float uTanFov;
uniform float uPixAngle;  // radians per pixel
uniform vec2 uPoint;      // point sources: how much wider to draw them than at full resolution, and the gain that keeps their light the same
uniform samplerCube uEnv;
uniform sampler3D uNoise;   // tileable gradient noise, see noiseTexture.ts
uniform float uEnvTexel;  // radians per cubemap texel
uniform vec3 uStarPos;    // the orbiting star, in this frame
uniform vec3 uStarColor;  // how it shows to this instrument
uniform float uStarReach; // rays passing further off than this cannot touch it
uniform int uView;         // which instrument's picture: 0 imager, 1 line-shift map, 2 thermal, 3 X-ray
uniform vec4 uFlash;       // where the star last went through the disk (xyz), and how hot the gas it struck still is (0..1)
uniform float uFlashSize;  // how far that heat has spread, in radii
uniform vec3 uCraftDir;    // direction to the other craft, from the camera
uniform vec3 uCraftColor;  // how it shows to this instrument; black when it does not
uniform vec2 uSkyTurn;    // cos, sin of how far the craft has gone round its orbit
uniform float uNebula;    // how much of the nebula's glow the exposure keeps
uniform float uStars;     // and how much of the stars' light
uniform float uSkyGain;   // per-shot sky exposure: tight shots stop down for the disk
uniform float uDoppler;   // 0 = film look (no approaching/receding asymmetry), 1 = physical
uniform vec3 uCraftVel;   // the camera craft's own velocity as a fraction of c; zero = treat it as standing still
uniform float uOrbitR;    // the radius the camera craft orbits at: gas there keeps pace with it
uniform float uThick;     // the disk's thickness against the one the picture was composed with: 1 = billowing deck (art), towards 0 = the thin sheet cool gas would really settle into
uniform float uStreaks;   // the gas's texture: 0 = billowing clouds lit and shadowed by the core (art), 1 = sheared streaks glowing by their own heat (physical)
uniform float uAmber;     // extra reddening of the lit gas, as dust would add: 0 = none (physical), 1 = the old amber look
uniform float uHorizonGlow;
uniform vec2 uJitter;        // sub-pixel offset of this frame, for temporal anti-aliasing
uniform float uDustDetail;   // detail scale relative to sample spacing: lower = crisper but less stable in motion
uniform float uLatticePhase; // per-frame shift of the dust sampling lattice, in cells

out vec4 fragColor;


#include "lib/sky.glsl"

// ---------------------------------------------------------------- black hole

const float DISK_IN = 3.0;         // the last stable circular orbit of a hole that does not spin
const float DISK_TIN = 6000.0;     // gas temperature there; a thin disk cools outwards as r^-3/4
const float DISK_OUT = 15.0;
const float DISK_TEMP = 4700.0;
const float DISK_FALL = 2.4;
const float DOF_NEAR = 0.5;         // dust closer than this to the camera is fully out of focus
const float DOF_FAR = 3.2;          // dust beyond this is in focus        // vertical gas profile: exp(-DISK_FALL * (y/H)^2)
// DISK_SPACING (widest distance between volume samples), DISK_LOD (spacing
// per unit of distance from the camera), DISK_ZSTEP (height between sample
// levels, in slab half-thicknesses) and DISK_CUTOFF (transmittance at which
// a ray is treated as blocked) come from the quality preset.
const vec3 CORE_LIGHT = vec3(1.0, 0.84, 0.66);

// Level of detail for the dust. Volume samples sit on a fixed lattice along
// the ray: DISK_NEAR_SPACING apart next to the camera, then growing in
// proportion to distance, then DISK_SPACING apart. lodCoord() maps distance
// travelled to a sample index and lodDist() maps it back.
//
// The lattice depends only on distance, never on what the ray has hit, so
// neighbouring pixels sample at matching places. Placing samples per pixel
// (jitter, density-driven strides) turned into crawling edges in motion.
const float LOD_D0 = DISK_NEAR_SPACING / DISK_LOD;
const float LOD_D1 = DISK_SPACING / DISK_LOD;
const float LOD_U0 = 1.0 / DISK_LOD;

float lodCoord(float d) {
  if (d <= LOD_D0) return d / DISK_NEAR_SPACING;
  if (d <= LOD_D1) return LOD_U0 + log(d / LOD_D0) / DISK_LOD;
  return LOD_U0 + log(LOD_D1 / LOD_D0) / DISK_LOD + (d - LOD_D1) / DISK_SPACING;
}

float lodDist(float u) {
  float u1 = LOD_U0 + log(LOD_D1 / LOD_D0) / DISK_LOD;
  if (u <= LOD_U0) return u * DISK_NEAR_SPACING;
  if (u <= u1) return LOD_D0 * exp((u - LOD_U0) * DISK_LOD);
  return LOD_D1 + (u - u1) * DISK_SPACING;
}

// Half-thickness of the gas slab: thin near the hole, flaring outwards.
float diskH(float r) {
  return (0.02 + 0.015 * r) * uThick;
}

// Antiderivative of the vertical gas profile, in units of H.
float diskColumn(float vz) {
  float x = vz * sqrt(DISK_FALL);
  float x2 = x * x;
  float erfx = sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + 0.147 * x2) / (1.0 + 0.147 * x2)));
  return erfx * 0.8862269 / sqrt(DISK_FALL);
}

// Baked gradient noise with Hermite-smoothed texel interpolation: plain
// trilinear filtering leaves visible creases once the result is thresholded.
float tnoise(vec3 p) {
  vec3 t = p * (NOISE_INV_PERIOD * 128.0) - 0.5;
  vec3 i = floor(t);
  vec3 f = t - i;
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 128.0).r * 2.07;
}

// How far the gas at radius r has gone round, as the craft sees it. Gas goes
// round faster the nearer the hole it is, as r^-3/2, and the craft goes round
// with it: gas at the craft's own radius keeps pace and stands still in the
// picture, gas further in runs ahead, gas further out falls behind. (The
// ratio between radii is the real one; the rate as a whole is the animation's.)
const float GAS_RATE = 0.018;   // radians per unit of time at r = 9
float gasTurn(float r) {
  return uTime * GAS_RATE * (pow(9.0 / r, 1.5) - pow(9.0 / uOrbitR, 1.5));
}

// Sheared filaments: every octave stretches further along the orbit.
// `footR` is the radial distance one sample stands for; octaves finer than
// that are dropped instead of aliasing into moire along the ray.
//
// The pattern is given an angle that has already been turned by the gas's
// own orbit (see `gasTurn` and the rings in `diskSample`); here the octaves
// differ in rate only by a sliver: enough for the pattern to evolve over
// minutes, not enough for layers to visibly slide through each other.
float diskStreaks(float r, float ang, float vz, float footR, int octaves) {
  vec3 f = vec3(1.0);
  float a = 0.5;
  float s = 0.0;
  // Shear draws real turbulence out along the orbit: the physical texture is
  // the same filaments, nearly twice as fine across the flow.
  float radial = 1.9 * (1.0 + 0.9 * uStreaks);
  for (int i = 0; i < octaves; i++) {
    float lambda = 1.0 / (radial * f.x);
    // Full strength while a wavelength spans 4 samples, gone below 1.5 (Nyquist margin).
    float w = saturate((lambda / footR - 2.0) / 2.0);
    if (w <= 0.0) break;
    float ai = ang - uTime * 0.0012 * float(i);
    vec3 q = vec3(r * radial + vz * 0.25, cos(ai) * 2.1, sin(ai) * 2.1);
    s += a * w * tnoise(q * f + float(i) * 17.3);
    f *= vec3(2.5, 1.75, 1.75);
    a *= mix(0.58, 0.72, uStreaks);   // sheared gas keeps more of its fine grain
  }
  return s;
}

// Turbulent eddies, for the physical texture. Turbulence in a disk has one
// natural size, the disk's own thickness, and shear draws each eddy out about
// four times as long along the orbit as across it. Thickness grows in step
// with radius here, so the pattern is laid out in log(r) and in angle: an
// eddy is then r/60 across and r/15 long wherever it is. (The angle is wound
// six times round the noise's circle; the disk repeats every sixty degrees,
// more than a frame ever shows of the gas close by.)
//
// Eddies do not last: the third coordinate drifts slowly, so each one fades
// into another over a few minutes instead of being carried round for ever.
float diskEddies(float r, float ang, float vz, float footR) {
  float aj = ang * 6.0;
  float s = 0.0;
  float a = 0.6;
  float k = 1.0;
  for (int i = 0; i < 2; i++) {
    float lambda = r / (60.0 * k);
    // A looser limit than the filaments get: an eddy is only a few samples
    // across along a ray that runs inwards, and has to survive that to show
    // on the deck under the craft. Frames add up to cover the difference.
    float w = saturate(lambda / footR - 1.0);
    if (w <= 0.0) break;
    vec3 q = vec3(log(r) * 60.0 * k + vz * 0.6 + uTime * 0.02 * k, cos(aj) * 2.5 * k, sin(aj) * 2.5 * k);
    s += a * w * tnoise(q + float(i) * 31.7);
    k *= 2.2;
    a *= 0.55;
  }
  return s;
}

// Isotropic billows in the co-rotating frame, from cloud-sized lumps down to
// grit a few hundredths of a unit across. `foot` is the distance one sample
// stands for: it is small next to the camera and grows with distance, so this
// loop is the dust's level of detail. Far samples stop after an octave or two;
// only the handful right in front of the lens pay for all of them.
const float RIDGE_MEAN = 0.354;  // average of 1 - 2|noise| for the baked noise
float diskClumps(float r, float ang, float y, float foot) {
  vec3 e = vec3(r * cos(ang), y * 1.6, r * sin(ang));
  float a = 0.5;
  float f = 1.0;
  float s = 0.0;
  for (int i = 0; i < DISK_CLUMP_OCT; i++) {
    float lambda = 0.30 / f;
    float w = saturate((lambda / foot - 1.4) / 1.6);
    // Ridged noise is not zero-mean. An octave that is filtered out must
    // still contribute its average, or the dust would thin out with distance
    // and visibly change density wherever the level of detail changes.
    if (w <= 0.0) { s += a * RIDGE_MEAN; f *= 2.35; a *= 0.66; continue; }
    s += a * mix(RIDGE_MEAN, 1.0 - 2.0 * abs(tnoise(e * (3.3 * f) + float(i) * 9.1)), w);
    f *= 2.35;
    a *= 0.66;
  }
  return s;
}

// How much bluer (above 1) or redder the craft's own motion makes the light
// arriving along this pixel's ray. Set in main(), read where colours are made.
float gObs = 1.0;

// The thermal imager's colours for a temperature, 1500 K to 6500 K.
vec3 heatMap(float kelvin) {
  float t = saturate((kelvin - 1500.0) / 5000.0);
  vec3 c = t < 0.35 ? mix(vec3(0.05, 0.0, 0.25), vec3(0.60, 0.05, 0.50), t / 0.35)
         : t < 0.65 ? mix(vec3(0.60, 0.05, 0.50), vec3(0.95, 0.45, 0.10), (t - 0.35) / 0.30)
         : t < 0.90 ? mix(vec3(0.95, 0.45, 0.10), vec3(1.0, 0.90, 0.40), (t - 0.65) / 0.25)
                    : mix(vec3(1.0, 0.90, 0.40), vec3(1.0), (t - 0.90) / 0.10);
  return c * (0.45 + 0.55 * t);
}

// Emission (rgb, per unit length) and extinction (a) of the disk at c.
// `vert` is the vertical profile already averaged over the sample's span.
// `vz` is the sample's height above the local midplane, in units of H.
vec4 diskSample(vec3 c, vec3 v, float vert, float vz, float footR, float foot) {
  float r = length(c.xz);
  float x = (r - DISK_IN) / (DISK_OUT - DISK_IN);
  if (x <= 0.0 || x >= 1.0) return vec4(0.0);
  float H = diskH(r);
  // The inner edge thins out gradually: gas past the last stable orbit
  // drains inwards rather than stopping at a wall.
  float radial = smoothstep(0.0, 0.14, x) * pow(1.0 - x, 0.9);
  // Billows can stand up to 1.6x taller than the mean slab (see `puff` below).
  if (radial * pow(vert, 0.39) < 0.0005) return vec4(0.0);
  float ang = atan(c.z, c.x);

  // The gas does not turn as one body. A pattern turned by a different amount
  // at every radius would wind up into rings within a few orbits, so the disk
  // is cut into rings 8% of their radius wide, each turning whole at its own
  // rate, and neighbours are blended where they meet. Nothing winds up, and
  // the rings slide past each other as the gas does.
  const float RING = 0.077;
  float u = log(r) / RING;
  float ring = floor(u);
  float blend = smoothstep(0.3, 0.7, u - ring);
  float n = 0.0;
  float grit = 0.0;
  float turned = ang;   // the angle in the ring this point mostly belongs to
  for (int j = 0; j < 2; j++) {
    float share = j == 0 ? 1.0 - blend : blend;
    if (share <= 0.0) continue;
    float a = ang - gasTurn(exp((ring + float(j)) * RING));
    if (share >= 0.5) turned = a;
    // Without billows the filaments carry all the detail, so they get two finer octaves.
    float p = diskStreaks(r, a, vz, footR, DISK_OCT + (uStreaks > 0.5 ? 2 : 0));
    // Billows only matter where the filaments leave the outcome open: skip them
    // where the gas is certainly empty or certainly solid.
    if (uStreaks < 1.0 && p > -0.95 && p < 1.3) {
      float g = diskClumps(r, a, vz * H, foot);
      grit += share * g;
      p += 0.85 * g * (1.0 - uStreaks);
    }
    if (uStreaks > 0.0) p += 0.5 * uStreaks * diskEddies(r, a, vz, footR);
    n += share * p;
  }
  // Two half-shown rings have less contrast than one whole one: make it up.
  n /= sqrt(blend * blend + (1.0 - blend) * (1.0 - blend));

  // Trailing two-armed spiral density wave + concentric gaps.
  float spiral = 0.72 + 0.28 * sin(2.0 * (ang - gasTurn(7.5)) + 5.5 * log(r));
  float rings = 0.6 + 0.4 * n1(r * 2.1 + 3.0);
  // The rim. A disk has no outer wall: past where the craft fly the gas thins
  // until only its densest strands are left, and it closes down to a third of
  // its thickness: a thin disk seen from outside and level with it is a line,
  // not a belt. (The slab keeps its shape; the gas inside it is pressed
  // towards the mid-plane, through `tall` below.)
  float rim = smoothstep(11.5, DISK_OUT, r);
  float clump = smoothstep(-0.1, 0.45, n);
  // Dense clumps billow higher than the thin gas between them, so the top of
  // the disk is a lumpy cloud deck rather than a flat sheet.
  // (Sheared gas has no billows to stand up, but its top still rises and
  // falls with the eddies under it, by about a third: a surface that boils.)
  float tall = mix(0.7 + 0.9 * clump, 0.82 + 0.45 * clump, uStreaks) * mix(1.0, 0.36, smoothstep(9.0, DISK_OUT, r));
  float puff = pow(vert, 1.0 / (tall * tall));
  // Billows are clumps with near-empty gas between them; sheared gas is a
  // continuous deck whose density only ripples.
  float dens = (0.003 + 2.6 * mix(clump * clump * clump, (0.3 + 0.45 * clump) * (1.0 - rim), uStreaks)) * spiral * rings * radial * puff / H;

  // Relativistic beaming + gravitational redshift.
  // Speed of a circular orbit as an observer standing still at that radius
  // measures it. The Newtonian sqrt(1 / 2r) falls a fifth short at the inner edge.
  float beta = sqrt(0.5 / max(r - 1.0, 0.5));
  vec3 vd = normalize(vec3(-c.z, 0.0, c.x));
  vec3 view = -normalize(v);
  float dop = sqrt(1.0 - beta * beta) / (1.0 - beta * dot(vd, view));
  // The Interstellar renders left these shifts out (their Fig. 15a/16): the
  // physically lopsided disk reads as a lighting error. uDoppler dials them back in.
  float g = mix(1.0, dop * sqrt(max(1.0 - 1.0 / r, 0.0)), uDoppler);
  float g3 = g * g * g;
  float g4 = g3 * g;   // bolometric intensity of an optically thick emitter scales as g^4

  if (uView != 0) {
    // What the other instruments make of the same gas. Both use the full
    // physical shift whatever uDoppler says: they measure it, they do not paint it.
    float shift = dop * sqrt(max(1.0 - 1.0 / r, 0.0));
    // Where the star last struck the disk the gas is shock-heated, and stays so for an hour or two as the patch spreads.
    vec2 fromFlash = c.xz - uFlash.xz;
    float flash = uFlash.w * exp(-dot(fromFlash, fromFlash) / (uFlashSize * uFlashSize));
    vec3 map;
    if (uView == 1) {
      // Spectro-polarimeter: how far a spectral line has moved. Bluer where the
      // gas comes towards the craft, redder where it leaves, and redder
      // everywhere close in, where light loses energy climbing away from the hole.
      // Turbulence stirs the gas at a few hundredths of its orbital speed, so
      // each streak sits a little to one side of the smooth map.
      float s = clamp((shift * gObs - 1.0) / 0.3 + 0.1 * (clump - 0.5), -1.0, 1.0);
      // The colour leaves grey early and gently, so a small shift already shows
      // and the map shades from one side to the other with no hard zones.
      float hue = pow(abs(s), 0.75);
      map = mix(vec3(0.36, 0.35, 0.34), s < 0.0 ? vec3(0.90, 0.16, 0.08) : vec3(0.10, 0.36, 1.0), hue);
      // This is an instrument, not a diagram: a shift can only be read off a
      // line bright enough to record. The line's light falls off steeply
      // away from the hole, and more on the side going away, so the map is
      // brightest close in and fades out to nothing towards the rim, as the
      // signal does, with no floor under it.
      map *= pow(saturate(1.3 * pow(DISK_IN / r, 3.0) * shift * shift * shift), 0.6);
    } else {
      // Thermal imager: the gas's own temperature. A thin disk cools outwards
      // as r^-3/4, and the craft sees that temperature scaled by the same shift.
      // At these wavelengths brightness rises only in proportion to
      // temperature, so the cool outer gas is a third as bright as the core
      // and stays in the picture, where the other instruments lose it.
      // Denser streaks are the hotter ones, by a fifth or so either way.
      float kelvin = DISK_TIN * pow(DISK_IN / r, 0.75) * shift * gObs * (0.8 + 0.4 * clump) + 4500.0 * flash;
      map = heatMap(kelvin);
    }
    if (uView == 3) {
      // X-ray monitor. The disk of a hole this size is far too cool to shine in
      // X-rays itself; what the monitor sees is the corona's light reflected
      // off the innermost gas, strongest at the inner edge (about r^-3) and
      // carrying an iron line whose energy is moved by the same shift. Cool
      // gas stops X-rays of this energy at least as well as it stops light,
      // so the reflection comes off the disk's surface and nothing shows
      // through it: the outer disk simply goes dark.
      float s = clamp((shift * gObs - 1.0) / 0.3, -1.0, 1.0) * 0.5 + 0.5;
      vec3 line = mix(vec3(0.35, 0.10, 0.90), vec3(0.20, 0.90, 1.0), s);
      // The corona's light arrives nearly level with the disk, so the streaks
      // that stand highest catch most of it and the troughs between lie in shade.
      float reflected = pow(DISK_IN / r, 3.0) * shift * shift * shift * shift * (0.3 + 1.4 * clump * clump);
      // The struck gas is the one thing in the disk hot enough to make X-rays of its own.
      return vec4((line * reflected * 2.2 + vec3(0.8, 0.95, 1.0) * flash * 1.4) * dens * 9.0, dens * 6.5);
    }
    // Opaque gas comes out at the map's own colour. Both maps are of the
    // disk's surface, as the photograph is: gas this hot gets more opaque
    // towards the infrared, not less (that is dust), so the thermal imager
    // sees no deeper. The gas's streaks show in both as they do in the
    // photograph, since denser gas shines more: strongly in a line's light,
    // less in heat, where the temperature above already carries most of it.
    const float stop = 6.5;
    return vec4(map * (uView == 1 ? 0.45 + 0.75 * clump : 0.75 + 0.3 * clump) * dens * stop, dens * stop);
  }

  // Thermal glow: only the inner gas is hot enough to shine by itself.
  float heat = mix(0.22 + 1.9 * clump * clump, 0.55 + 1.0 * clump, uStreaks);
  // The same temperature law the thermal imager maps: 6000 K at the inner
  // edge, falling as r^-3/4, seen scaled by the shift. White-hot inside,
  // orange by mid-disk, a dull red at the rim. In visible light a cooling
  // blackbody dims faster than its total output, hence the steep falloff.
  float temp = DISK_TIN * pow(DISK_IN / r, 0.75) * g * gObs * (0.92 + 0.16 * clump);
  vec3 em = blackbody(temp) * pow(DISK_IN / r, 4.2) * g4 * heat * 11.0;
  // Where the star last struck the disk: a patch of shocked gas, white-hot in the photograph for a while.
  vec2 struck = c.xz - uFlash.xz;
  em += vec3(1.0, 0.93, 0.85) * (uFlash.w * exp(-dot(struck, struck) / (uFlashSize * uFlashSize)) * 0.9 * g4);

  // Everything further out is lit by that core. It is gas, not dust: by the
  // temperature law above nothing in this disk is cooler than about 1700 K,
  // and dust grains boil away at 1500 to 2000 K. Thin gas would scatter every
  // colour alike; gas this opaque soaks the light up and gives it back as heat,
  // in the colour of its own temperature (see `cool` below).
  // (0.63 keeps the brightness the reddened version had.)
  // uAmber adds the reddening dust would on top, as a matter of taste. Core light has to cross
  // the whole inner disk, so it only survives in the thin skin above and
  // below the slab; clumps standing between a point and the hole put it in
  // shadow. The result is a dark dust lane with lit billows on top.
  // Gas too thin to scatter anything visible skips the lighting taps entirely.
  if (dens < 0.012) return vec4(em * dens, dens * 6.5);
  // How much of the core's light this gas sends on to the camera. With
  // billows that is a matter of shadow and of which way a cloud faces. Sheared
  // gas has neither: it soaks the light up over its whole surface and gives it
  // back evenly, a small share that only follows how dense the streak is:
  // tens of percent between a ridge and the trough beside it.
  float lit = 0.05 + 0.2 * clump * clump;
  if (uStreaks < 1.0) {
    float inward = diskStreaks(r - (0.22 + 0.035 * r), ang, vz, footR, 2);
    float occ = smoothstep(-0.1, 0.45, inward + 0.5 * (n - inward));
    // Up close, shade the grit itself: a second tap a short way towards the
    // hole tells which side of each grain faces the light.
    float relief = 1.0;
    float reliefAmt = saturate((0.03 - foot) / 0.015);
    if (reliefAmt > 0.0) {
      float towards = diskClumps(r - 0.05, turned, vz * H, foot * 2.5);
      relief = mix(1.0, clamp(exp(-3.0 * (towards - grit)), 0.3, 2.0), reliefAmt);
    }
    float occTall = 0.7 + 0.9 * occ;
    float column = pow(vert, 1.0 / (occTall * occTall)) * (0.03 + occ * occ * occ);
    float shadow = exp(-55.0 * column - 1.2 * clump * clump);
    float cosS = dot(normalize(c), view);
    float phase = 0.3 + 1.3 * hg(cosS, 0.6) + 0.5 * hg(cosS, -0.3);
    lit = mix(phase * shadow * relief, lit, uStreaks);
  }
  // Out at the rim the gas is at its coolest, about 1700 K, and what it gives
  // back of the core's light comes out dimmer and redder to match.
  // What the gas gives back of the core's light it gives back as its own heat,
  // so it comes out in the colour of the gas's temperature where it is:
  // near white at the inner edge, gold, then amber, a deep orange at the rim,
  // and bluer on the side coming towards the craft than on the side leaving.
  vec3 cool = mix(vec3(1.0), blackbody(DISK_TIN * pow(DISK_IN / r, 0.75) * g * gObs), 0.72) * mix(1.0, 0.6, rim);
  // The disk's own shadow. The core's light skims outwards over the disk, and
  // past the thickest part, where the disk closes down again, the gas lies
  // below the line that light takes: only what stands up through it is lit.
  // The outward face of the rim, which is what a craft level with the disk
  // looks at, gets none and shows as a dark band with its own dull red glow.
  // (Taken strictly, the same shadow would fall on the deck the two close
  // craft fly over; there the lit billows are kept, as art.)
  float skim = 0.026 * r * uThick;
  lit *= 1.0 - 0.97 * (1.0 - smoothstep(0.7 * skim, 1.5 * skim, abs(c.y))) * smoothstep(9.5, 12.0, r);
  vec3 scat = CORE_LIGHT * mix(vec3(0.63), vec3(1.0, 0.56, 0.26), uAmber) * cool * (2600.0 * pow(r, -3.0)) * lit * g3;

  return vec4((em + scat) * dens, dens * 6.5);
}

// Integrates a photon path through the Schwarzschild field.
// Accumulates the disk into col/T and returns the escape direction.
// `shadow` returns how much of the pixel looks straight into the hole.
// `nearDust` returns how much of the pixel is covered by dust right in front of the lens.
void traceBlackHole(vec3 ro, vec3 rd, inout vec3 col, inout float T, out vec3 dir, out float shadow, out float nearDust) {
  nearDust = 0.0;
  float nearLight = 0.0;   // luminance contributed by that near dust
  vec3 p = ro;
  vec3 v = rd;
  vec3 hv = cross(p, v);
  float h2 = dot(hv, hv);
  bool captured = false;
  bool escaped = false;
  float haze = 0.0;
  float rimGlow = 0.0;
  float corona = 0.0;   // X-ray view only: hot gas over the inner disk
  float order = 0.0;   // times the ray has crossed the disk plane
  float travel = 0.0;   // path length from the camera
  float starSeen = 0.0; // the orbiting star's light along this ray: core plus skirt

  for (int i = 0; i < BH_STEPS; i++) {
    float r2 = dot(p, p);
    if (r2 < 1.0) { captured = true; break; }
    float r = sqrt(r2);

    // A ray heading outwards that can no longer meet the disk, its haze or the
    // star has nothing left to do but bend a little more. That last bend has a
    // closed form in the weak field (tan(theta/2) / r, theta being the angle
    // between the ray and the radial direction), so the march stops here
    // instead of stepping all the way out. Most sky pixels leave on their
    // first or second step.
    float pv = dot(p, v);
    if (pv > 0.0 && r > 8.0) {
      float rxz2 = dot(p.xz, p.xz);
      bool clearOfDisk = rxz2 > DISK_OUT * DISK_OUT * 1.05 ||
                         (p.y * v.y >= 0.0 && abs(p.y) > 3.0 * (0.12 + 0.14 * sqrt(rxz2)));
      vec3 toStar = uStarPos - p;
      float along = dot(toStar, v) / length(v);
      bool clearOfStar = along < 0.0 || dot(toStar, toStar) - along * along > uStarReach * uStarReach;
      if (clearOfDisk && clearOfStar) {
        vec3 ph = p / r;
        vec3 vn = normalize(v);
        float c = dot(ph, vn);
        vec3 inward = c * vn - ph;               // towards the hole, perpendicular to the ray
        float sinT = length(inward);
        if (sinT > 1e-5) {
          float bend = (1.0 - c) / (sinT * r);   // tan(theta/2) / r
          v = vn * cos(bend) + (inward / sinT) * sin(bend);
        }
        escaped = true;
        break;
      }
    }

    // Finer steps near the photon sphere keep the photon ring crisp; far from
    // the hole the path is almost straight and the steps can be twice as long.
    float dt = max(0.025, mix(0.085, 0.16, smoothstep(4.0, 9.0, r)) * (r - 0.8));
    // Leapfrog (kick-drift-kick): second-order, so neighbouring pixels that
    // take different step counts still land on the same bent path. First-order
    // stepping showed up as stair-steps along lensed edges.
    vec3 vh = v + (-1.5 * h2 / (r2 * r2 * r)) * p * (0.5 * dt);
    vec3 pn = p + vh * dt;
    float rn2 = dot(pn, pn);
    v = vh + (-1.5 * h2 / (rn2 * rn2 * sqrt(rn2))) * pn * (0.5 * dt);

    if (r < 2.1) {
      float shell = (r - 1.5) / 0.13;
      rimGlow += exp(-shell * shell) * dt * T;
    }
    // The corona: a compact cloud of very hot gas sitting over the inner
    // disk, a few radii across and thickest off the plane. It is what lights
    // the inner gas in X-rays. Only the X-ray monitor sees it.
    if (uView == 3 && r < 6.5) {
      float high = abs(p.y) / r;
      float reach = (r - 2.6) / 1.5;
      corona += exp(-reach * reach) * (0.35 + 0.65 * high) * dt * T;
    }

    // The star is far too small to resolve: about 0.4 of a pixel across. It
    // is drawn as the lens would spread it: a tight core well under two pixels
    // wide, and a faint skirt round it. The closest this ray comes to it is
    // tracked over all its steps and added once at the end, so the joints
    // between steps cannot count it twice or miss it, which would dent its
    // outline. Because it is found along the bent ray, it is lensed like
    // everything else, and shows a second image when it goes behind the hole.
    vec3 sd = pn - p;
    vec3 so = uStarPos - p;
    if (dot(so, so) < (uStarReach + length(sd)) * (uStarReach + length(sd))) {
      float sl2 = dot(sd, sd);
      float sk = clamp(dot(so, sd) / sl2, 0.0, 1.0);
      vec3 miss = so - sd * sk;
      float wide = uPixAngle * (travel + sk * sqrt(sl2)) * 0.8 * uPoint.x;
      float q = dot(miss, miss) / (wide * wide);
      starSeen = max(starSeen, T * (exp(-0.5 * q) + 0.012 / (1.0 + 0.12 * q)));
    }

    // Where along this step the ray goes through the disk's plane, if it does.
    float orderIn = order;
    float crossAt = 2.0;
    if (p.y * pn.y < 0.0) {
      crossAt = p.y / (p.y - pn.y);
      order += 1.0;
    }
    // Squared radii for the range test; the square roots are only needed inside.
    float ra2 = dot(p.xz, p.xz);
    float rb2 = dot(pn.xz, pn.xz);
    if (min(ra2, rb2) < DISK_OUT * DISK_OUT && max(ra2, rb2) > DISK_IN * DISK_IN) {
      float ra = sqrt(ra2);
      float rb = sqrt(rb2);
      // Clip the step to the gas slab and integrate emission/absorption inside it.
      float H = diskH(max(ra, rb)) * 1.9;
      float dy = pn.y - p.y;
      float ta = 0.0;
      float tb = abs(p.y) < H ? 1.0 : 0.0;
      if (abs(dy) > 1e-6) {
        float e0 = (-H - p.y) / dy;
        float e1 = (H - p.y) / dy;
        ta = clamp(min(e0, e1), 0.0, 1.0);
        tb = clamp(max(e0, e1), 0.0, 1.0);
      }
      if (tb > ta) {
        vec3 seg = pn - p;
        float segLen = length(seg);
        float Hm = diskH(0.5 * (ra + rb));
        // A pixel that meets the disk at a shallow angle (the lensed arcs) is
        // smeared across a wide range of radii; filter for that, not just for
        // the pixel's size, or neighbouring pixels alias into combs.
        float graze = min(length(v) / max(abs(v.y), 1e-3), 14.0);

        float da = travel + segLen * ta;
        float db = travel + segLen * tb;
        // The lattice slides by a fraction of a cell each frame (uLatticePhase),
        // the same for every pixel, so accumulated frames cover the gaps between samples.
        float u = lodCoord(da) - uLatticePhase;
        float ub = lodCoord(db) - uLatticePhase;
        float dcur = da;
        float za = (p.y + dy * ta) / Hm;
        float ca = diskColumn(za);
        // Height (in half-thicknesses) gained per unit of distance along the ray.
        float zSlope = dy / (Hm * segLen);
        for (int k = 0; k < DISK_MAX_SAMPLES; k++) {
          // Advance to the next lattice point, or to the end of this stretch.
          float un = (k == DISK_MAX_SAMPLES - 1) ? ub : min(floor(u) + 1.0, ub);
          float dn = un >= ub ? db : lodDist(un + uLatticePhase);
          // Also stop at fixed height levels inside the slab. Density and
          // lighting change fastest with height (the lit skin is thin), and
          // these levels belong to the disk, not the camera: dust orbits
          // along them, so what each sample sees does not change as it turns.
          float zStop = 1e9;   // set when this span ends exactly on a height level
          if (k < DISK_MAX_SAMPLES - 1 && abs(zSlope) > 1e-4) {
            // Far from the camera a crossing covers only a few pixels, so it
            // gets every second or fourth level. Coarser sets are subsets of
            // the fine one, which keeps the levels fixed in the disk.
            float zStep = DISK_ZSTEP * (dcur < 4.0 ? 1.0 : (dcur < 9.0 ? 2.0 : 4.0));
            float level = zSlope > 0.0 ? (floor(za / zStep) + 1.0) * zStep
                                       : (ceil(za / zStep) - 1.0) * zStep;
            float dz = dcur + (level - za) / zSlope;
            if (dz < dn) { dn = max(dz, dcur); un = lodCoord(dn) - uLatticePhase; zStop = level; }
          }
          float len = dn - dcur;
          float dm = 0.5 * (dcur + dn);

          // Integrate the vertical falloff analytically across each span,
          // so a thin slab never bands however few samples cross it.
          // Land exactly on the level: a rounded neighbour would be found again
          // next iteration and burn the sample budget on zero-length spans.
          float zb = zStop < 1e8 ? zStop : (p.y + dy * (ta + (dn - da) / segLen)) / Hm;
          float cb = diskColumn(zb);
          float zm = 0.5 * (za + zb);
          float vert = abs(zb - za) > 1e-3 ? (cb - ca) / (zb - za) : exp(-DISK_FALL * zm * zm);

          // Detail is filtered by the lattice spacing at this distance, not by
          // the length of this particular span: spans cut short by a step or
          // slab boundary must not suddenly show finer noise than their neighbours.
          float pixFoot = dm * uPixAngle;
          float foot = max(clamp(dm * DISK_LOD, DISK_NEAR_SPACING, DISK_SPACING), pixFoot);
          // How much of the ray's travel here is towards or away from the hole,
          // which is the direction the gas's fine structure runs across. It is
          // taken at the sample itself. Taken once per step of the path, it
          // jumped from one step to the next, and the detail it lets through
          // jumped with it: terraces, plain to see once the gas is smooth.
          vec3 at = p + seg * (ta + (dm - da) / segLen);
          float inward = abs(dot(seg.xz, at.xz)) / max(length(at.xz), 1e-4);
          float radialPerLen = inward / max(segLen, 1e-4);
          float radialShare = inward / max(length(seg.xz), 1e-4);
          float footR = max(foot * radialPerLen, pixFoot * max(1.0, graze * radialShare));
          vec4 e = diskSample(at, v, vert, zm, footR, max(foot * uDustDetail, pixFoot * 2.0));
          // Images of the disk formed after two or more passes around the
          // hole are rings thinner than a pixel. Sampled one ray per pixel
          // they turn into a string of bright beads, so fade their emission.
          // Which pass that is is counted for the sample itself: how many
          // times the ray had gone through the plane by then, less one if the
          // sample lies beyond the plane on this same pass. Counted once per
          // step of the path, a pass changed over wherever a step happened to
          // end, and gas seen through other gas, as the maps see it, came out
          // in terraces.
          float along = ta + (dm - da) / segLen;
          float pass = orderIn + (along > crossAt ? 1.0 : 0.0) - ((p.y + dy * along) * dy > 0.0 ? 1.0 : 0.0);
          e.rgb *= pass < 0.5 ? 1.0 : (pass < 1.5 ? 0.35 : 0.06);
          float tr = exp(-e.a * len);
          col += T * e.rgb * (1.0 - tr) / max(e.a, 1e-3);
          // Coverage by dust close to the camera drives the depth-of-field blur.
          float nearW = smoothstep(DOF_FAR, DOF_NEAR, dm);
          nearDust += T * (1.0 - tr) * nearW;
          nearLight += T * dot(e.rgb, vec3(0.3, 0.6, 0.1)) * (1.0 - tr) / max(e.a, 1e-3) * nearW;
          T *= tr;
          u = un;
          dcur = dn;
          za = zb;
          ca = cb;
          if (T < DISK_CUTOFF || un >= ub) break;
        }
        if (T < DISK_CUTOFF) { T = 0.0; escaped = true; break; }
      }

      // Tenuous hot gas above and below the slab: a soft volumetric glow.
      float fall = smoothstep(DISK_OUT, DISK_IN * 1.4, rb) * smoothstep(1.3, DISK_IN, rb);
      haze += exp(-abs(pn.y) / (0.12 + 0.14 * rb)) * fall * dt * T / (rb * rb) * pow(max(1.0 - 1.0 / length(pn), 0.0), 1.5);
    }

    travel += length(pn - p);
    p = pn;
  }

  // Hot gas between the camera and the hole glows in front of the shadow
  // whether or not the ray goes on to fall in, so it is not masked out.
  col += uStarColor * starSeen * uPoint.y;
  if (uView == 0) col += CORE_LIGHT * vec3(1.0, 0.62, 0.36) * haze * 0.55;
  // Artistic licence: a faint cold shell at the photon sphere. Rays grazing it
  // travel furthest through it, so it gathers into a thin rim around the shadow.
  if (uView == 0) col += vec3(0.42, 0.60, 1.0) * rimGlow * uHorizonGlow * 0.016;
  // In X-rays the picture has a corona instead: see where it is gathered above.
  if (uView == 3) col += vec3(0.55, 0.85, 1.0) * corona * 0.05;
  // A ray still circling when the step budget runs out is at the photon
  // sphere. Treating it as captured keeps the shadow's edge clean; letting it
  // sample the sky scattered bright specks along the photon ring.
  if (!escaped) captured = true;
  // Blur a pixel only as far as near dust actually makes up what is seen
  // there. Thin dust in front of something bright must not smear that
  // background across the frame.
  nearDust *= saturate(nearLight / (dot(col, vec3(0.3, 0.6, 0.1)) + 1e-4));
  shadow = captured ? T : 0.0;
  if (captured) T = 0.0;
  dir = normalize(v);
}

// ---------------------------------------------------------------- main

// A view direction as seen from the still frame, given the same direction as
// the moving craft sees it (relativistic aberration). With `toCraft` true it
// goes the other way. Everything bunches towards the way the craft is going.
vec3 aberrate(vec3 d, vec3 vel, bool toCraft) {
  float b = length(vel);
  vec3 bh = vel / b;
  float gam = 1.0 / sqrt(1.0 - b * b);
  float along = dot(d, bh);
  float sgn = toCraft ? 1.0 : -1.0;
  return normalize((d + (gam - 1.0) * along * bh + sgn * gam * b * bh) / (gam * (1.0 + sgn * b * along)));
}

void main() {
  vec2 uv = ((gl_FragCoord.xy + uJitter) * 2.0 - uRes) / uRes.y;
  // Where this pixel looks through the lens. Things that travel with the
  // craft (the other craft) are placed with this direction.
  vec3 rdLens = normalize(uCam * vec3(uv * uTanFov, 1.0));
  vec3 rd = rdLens;
  if (dot(uCraftVel, uCraftVel) > 0.0) {
    // The craft is moving at a fifth of the speed of light, so the world it
    // looks at is squeezed towards its direction of travel and shifted in
    // colour. The lens is turned so that what sat at the centre of the frame
    // still does; what changes is everything around it.
    vec3 fwd = uCam[2];
    vec3 aim = aberrate(fwd, uCraftVel, true);
    vec3 axis = cross(fwd, aim);
    float c = dot(fwd, aim);
    vec3 turned = rdLens * c + cross(axis, rdLens) + axis * (dot(axis, rdLens) / (1.0 + c));
    rd = aberrate(turned, uCraftVel, false);
    float b = length(uCraftVel);
    gObs = (1.0 + dot(rd, uCraftVel)) / sqrt(1.0 - b * b);
  }
  vec3 ro = uCamPos;

  vec3 col = vec3(0.0);
  float T = 1.0;
  vec3 dir;
  float shadow;
  float nearDust;
  traceBlackHole(ro, rd, col, T, dir, shadow, nearDust);

  float calm = smoothstep(0.015, 0.4, 1.0 - dot(rd, dir));
  // The picture is drawn in the orbiting craft's frame: the sky has turned
  // about the disk's axis by as much as the craft has travelled.
  dir = vec3(dir.x * uSkyTurn.x - dir.z * uSkyTurn.y, dir.y, dir.x * uSkyTurn.y + dir.z * uSkyTurn.x);
  vec3 cu = cubeUv(dir);
  vec2 jx = dFdx(cu.xy);
  vec2 jy = dFdy(cu.xy);
  float solid = length(cross(dFdx(dir), dFdy(dir)));
  // Derivatives are taken above, outside the branch.
  if (T > 0.004) {
    vec3 stars = uSkyGain * sky(dir, cu, jx, jy, solid, calm);
    // The maps are of the disk; the sky stays as a faint grey reference.
    if (uView != 0) stars = vec3(dot(stars, vec3(0.3333))) * (uView == 3 ? 0.08 : 0.3);
    col += T * stars;
  }

  // The craft's motion brightens what it flies towards and dims what it
  // leaves behind, by the fourth power of the shift. The maps show measured
  // shift and temperature, so they carry it in their colours instead.
  if (uView == 0) col *= gObs * gObs * gObs * gObs;

  // The other craft is far too small to resolve at this range: all that
  // shows is a glint of disk light off its sheet, about a pixel across.
  if (uCraftColor.r + uCraftColor.g + uCraftColor.b > 0.0) {
    float off = acos(clamp(dot(rdLens, uCraftDir), -1.0, 1.0)) / (uPixAngle * uPoint.x);
    col += uCraftColor * exp(-1.4 * off * off) * uPoint.y;
  }

  // Alpha feeds the lens pass: positive = near-dust coverage (depth of
  // field), negative = looking into the hole's shadow (flare hold-back).
  fragColor = vec4(clamp(col, 0.0, 4000.0), shadow > 0.0 ? -shadow : nearDust);
}
