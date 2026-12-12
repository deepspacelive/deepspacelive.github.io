// A built thing: a ring round a star, turning, with a world on its inner face (see scene/ring.ts).
// Everything is worked from the craft outwards, in the craft's own level frame: x the way the ring turns, y up
// (towards the axis the ring turns about), z along that axis. Lengths are megametres. The ring is 150,000 of
// them in radius and the craft may be 40 from its floor, so nothing here is ever measured from the star: a
// number that large cannot also hold a detail that small.
#include "lib/common.glsl"

uniform vec2 uRes;
uniform float uFrame;
uniform mat3 uCam;        // columns: right, up, forward, in the picture's axes
uniform float uTanFov;
uniform float uPixAngle;  // radians per pixel
uniform vec2 uPoint;
uniform samplerCube uEnv;
uniform float uEnvTexel;
uniform float uNebula;
uniform float uStars;
uniform float uSkyGain;
uniform vec2 uJitter;
uniform int uView;        // which instrument's picture: 0 imager, 1 line shift, 2 thermal, 3 X-ray monitor
uniform sampler3D uNoise;
uniform mat3 uLevel;      // the craft's level frame, in the picture's axes: columns spinward, up, along the axis
uniform vec4 uCraft;      // the craft: its distance from the axis, how far along the axis it is from the ring's middle, and that distance squared less the ring's radius squared, and less the shades'
uniform vec4 uRing;       // the ring: its radius, half its width, the height of its rim walls, and how many of the terrain's broadest cells go to a megametre
uniform vec4 uShade;      // the shades: their radius, half their width, how many, and where the craft stands against their pattern (radians)
uniform float uPenumbra;  // half the width of a shadow's soft edge on the floor, in radians round the ring
uniform float uOffsets[OCTAVES];  // for each octave of the terrain, where the craft is over, in that octave's cells
uniform vec3 uSun;        // the star's radius, how bright its disc is drawn, and how much of it shows from the craft
uniform float uGain;      // the exposure
uniform vec3 uCraftVel;   // the craft's velocity, megametres a second, in its level frame
uniform vec2 uSpin;       // radians a second: the ring, and the shades
uniform float uDrift;     // how far the weather has moved along the ring, megametres
uniform vec4 uEngine;     // the engines along the rims: megametres from one to the next, how far past the last one the craft stands, how long a flame is; and starlight on the ring's back, against daylight

out vec4 fragColor;

#include "lib/sky.glsl"

const float FAR = 1e12;

// Baked gradient noise, smoothed between texels (as in scene.frag.glsl).
float tnoise(vec3 p) {
  vec3 t = p * (NOISE_INV_PERIOD * 128.0) - 0.5;
  vec3 i = floor(t);
  vec3 f = t - i;
  f = f * f * (3.0 - 2.0 * f);
  return texture(uNoise, (i + f + 0.5) / 128.0).r * 2.07;
}

// A sum of octaves `lo` to `hi` of noise over the floor, at `s` megametres round the ring from under the craft
// and `v` across it. Each octave is half the size of the one before, and each fades out before it is as small
// as `foot`, the stretch of floor one pixel covers: what a pixel cannot hold is left out, not sampled at random.
float layer(float s, float v, float foot, float seed, int lo, int hi, float persist) {
  float sum = 0.0, a = 1.0, all_ = 0.0;
  for (int i = lo; i <= hi; i++) {
    float f = exp2(float(i)) * uRing.w;
    // (A wave needs some three pixels to be drawn as a wave and not as blocks.)
    float w = smoothstep(2.6, 6.5, 1.0 / (f * foot));
    all_ += a;
    if (w > 0.0) sum += a * w * tnoise(vec3(uOffsets[i] + s * f, v * f, seed + float(i) * 1.37));
    a *= persist;
  }
  return sum / all_;
}

// The same, but weighed by the octaves a pixel can still hold, not by all of them: the pattern keeps its contrast
// as its finer sizes drop out, and is left with the coarser. `kept` says how much of it a pixel holds (0 when it
// can hold none of it, and the pattern should then give way to its mean).
float layerKept(float s, float v, float foot, float seed, int lo, int hi, float persist, out float kept) {
  float sum = 0.0, a = 1.0, all_ = 0.0, used = 0.0;
  for (int i = lo; i <= hi; i++) {
    float f = exp2(float(i)) * uRing.w;
    float w = smoothstep(2.6, 6.5, 1.0 / (f * foot));
    all_ += a;
    if (w > 0.0) { sum += a * w * tnoise(vec3(uOffsets[i] + s * f, v * f, seed + float(i) * 1.37)); used += a * w; }
    a *= persist;
  }
  kept = used / all_;
  return used > 0.0 ? sum / used : 0.0;
}

// The shades are not cut off square. The last part of each plate, at both ends, is glass that thins towards
// the edge, and glass of a kind that stops blue light before green and green before red: so what comes through
// it goes from white through gold to deep red as the plate thickens.
const float FEATHER = 0.075;                    // that part's length, as a share of one plate and one gap
const vec3 GLASS = vec3(0.5, 1.6, 4.0);       // how fast each colour is stopped
// Cloud seen close to, after the way it is done for films and games (Schneider and Vos 2015; Hillaire 2016).
// The weather's broad patterns say how much of the sky a place has under cloud (`cloudShare`).
float cloudBroad(float s, float v, float foot) {
  return layer(s, v, foot, 80.0, 9, 14, 0.7) * 1.12 + layer(s, v, foot, 50.0, 5, 8, 0.75) * 0.9 + layer(s, v, foot, 84.0, 15, 18, 0.8) * 0.45;
}
float cloudShare(float broadly) { return saturate(0.27 + 1.7 * broadly) * 0.85; }
// Cumulus is low cloud: its flat foot stands where rising air first cools enough to cloud over, a kilometre or two
// up (WMO International Cloud Atlas).
const float CLOUD_FOOT = 0.0015;   // megametres
// How much light a megametre of cloud takes out of a line of sight: a few per kilometre, which makes a heap a
// kilometre deep all but opaque. (True cumulus stops some tens per kilometre; this leaves its edges a little thin.)
const float CLOUD_STOPS = 6000.0;
// Light that goes on into a cloud is not lost where it is turned aside: water droplets turn it mostly forwards
// (their asymmetry is about 0.85), so what lights the inside falls off with depth only (1 - 0.85) as fast as what
// is seen through it.
const float CLOUD_DIMS = CLOUD_STOPS * 0.15;
// But how much of the star's light a heap as a whole sends back up, and how much it lets down to its shadow, go by
// the true cloud's depth: some sixty per kilometre, times that same 1 - 0.85. Light that has gone so many times
// further than that is spread like heat, and a layer x such ways deep sends back x / (2 + x) of it and lets the
// other 2 / (2 + x) through (Bohren 1987). So a heap a kilometre deep is nearly white and casts a deep shadow, and
// the smallest heaps, and every heap's thinning edge, are grey and cast a faint one.
// (That for a heap a kilometre deep. A heap's water grows with height over its foot, as the rising air cools, and
// its drops with it; so how much a heap holds back goes not as its depth but as its depth to the power five thirds
// (Brenguier et al. 2000): one twice as deep stops three times as much, one a fifth as deep, a fifteenth.)
const float CLOUD_SPREAD = 9.0;
// How many such ways deep a heap `tall` megametres deep is.
float spreadOf(float tall) { float k = max(tall, 0.0) * 1000.0; return CLOUD_SPREAD * k * pow(k, 0.6667); }
// What lies over `into` of a heap `tall` deep: the rest of its column, which holds more water the higher it goes,
// added up and given as the depth, megametres, of an even cloud as thick as a kilometre-deep heap's middle.
float overhead(float tall, float into) { return 0.001 * (pow(max(tall, 0.0) * 1000.0, 1.6667) - pow(max(into, 0.0) * 1000.0, 1.6667)); }

// Its shape is built the way a cumulus is (Bouthors and Neyret 2004): a dome, on it smaller domes, and on those
// smaller still. Each size is a grid of cells, one dome to a cell where a throw comes in under `chance`, put
// anywhere in its cell by chance: a dome kept near its cell's middle lines up with its neighbours, and a few of
// them together come out square. A dome's top is round, the square root of one less the distance squared. (Noise
// summed over sizes makes peaks and creases, and the distance itself makes cones: either looks like mountains.)
// Gives, for the four nearest domes of one size, the height of the tallest over the foot, megametres, and how
// near the middle of one the place is (1 at a middle, about 0.4 at its edge, 0 at 1.3 times its radius).
// (`alone`: the share of them that also stand on their own; the tallest of those is given third.)
// (`foot`: the smallest thing that can be drawn there. A dome narrower than two of it is drawn narrower still, and
// goes before it is narrower than one: drawn, it would be hit by one step of the line of sight and missed by the
// next, and come out as a sparkle or a comb.)
vec3 dome(float s, float v, int k, float chance, float salt, float rise, float alone, float foot) {
  float f = exp2(float(k)) * uRing.w;
  vec2 c = vec2(uOffsets[k] + s * f, v * f);
  vec2 base = floor(c - 0.5);
  float top = 0.0, mid = 0.0, own = 0.0;
  for (int j = 0; j < 4; j++) {
    vec2 id = base + vec2(float(j & 1), float(j >> 1));
    vec3 h = hash33(vec3(mod(id.x, 32.0), id.y, salt));
    // How cloudy the sky is changes from place to place, and so from one pixel to the next: a dome that is there
    // or not by a hard throw against it would be cut off along a line wherever the chance passes its throw. So a
    // dome near its throw is drawn smaller instead, and comes and goes by growing and shrinking.
    float grow = saturate((chance - h.z) * 30.0);
    float lone = saturate((alone - h.z) * 30.0);
    if (max(grow, lone) <= 0.0) continue;
    vec3 g = hash33(vec3(id.y, mod(id.x, 32.0), salt + 7.0));
    // (Off its cell's middle by up to 0.35 of a cell, and no wider than the four cells searched can then hold.)
    // Clouds come in every size, and the smaller the more of them: as many of each doubling of size as of the
    // next, within one size of cell, so that the sizes of cell together make one long run (Wood and Field 2011).
    float r0 = 0.16 * pow(3.875, g.x);
    r0 *= smoothstep(1.0, 2.0, r0 / (f * foot));
    vec2 d = c - id - 0.5 - (h.xy - 0.5) * 0.7;
    float q = dot(d, d);
    float tall = rise * (0.6 + 0.8 * g.y) / f;
    float r = r0 * sqrt(grow);
    // (Fuller than a ball's top: a heap stands on a flat foot with steep sides, and is rounded off at its crown.)
    if (q < r * r) {
      float e2 = q / (r * r);
      top = max(top, sqrt(1.0 - e2 * e2) * r * tall);
    }
    // How near the middle: reaching a little past the edge, so that the next size of dome can stand on the edge
    // and bulge out of it, as a heap's newer turrets do, and its outline comes out lobed and not round.
    if (r > 0.0) mid = max(mid, 1.0 - q / (1.69 * r * r));
    float rl = r0 * sqrt(lone);
    if (q < rl * rl) {
      float e2 = q / (rl * rl);
      own = max(own, sqrt(1.0 - e2 * e2) * rl * tall);
    }
  }
  return vec3(top, mid, own);
}
// Fair-weather cumulus seldom stands evenly. Satellites see it strewn like sugar least often; most often it is
// gravel, heaps strung along arcs where the cold air out of an earlier shower has spread and lifted the air ahead
// of it, or flowers, clumps tens of kilometres across with clear sky between (Stevens et al. 2020). Gives how many
// times the sky's share of cloud stands at (s, v): none in the clear, more than the share in the clumps, and
// about the share on the whole.
float gathering(float s, float v) {
  float fc = exp2(16.0) * uRing.w, fa = exp2(18.0) * uRing.w;
  float clumps = smoothstep(-0.12, 0.4, tnoise(vec3(uOffsets[16] + s * fc, v * fc, 71.0)));
  float arcs = 1.0 - abs(tnoise(vec3(uOffsets[18] + s * fa, v * fa, 73.0))) * 3.0;
  return clumps * (0.5 + 1.6 * smoothstep(0.2, 0.85, arcs)) * 1.6;
}
// The height of the cloud's top over its foot at (s, v), megametres; 0 where there is none. The sizes are the
// Earth's: heaps a few kilometres across and a kilometre or two deep, the fair-weather cumulus; where the sky is
// cloudier, heaps gathered into clusters ten or so across, the heaps standing up from them as turrets; and on all
// of them knobs of a few hundred metres. Each size is left out before a pixel is too coarse to hold it.
float cumulus(float s, float v, float foot, float share) {
  share *= gathering(s, v);
  if (share <= 0.01) return 0.0;
  // No cloud is drawn with compasses: the ground it stands on is bent first, by a kilometre or two, so that every
  // cluster comes out lopsided and no two alike. (Bent no further than the bends are long: ground bent further
  // than that folds over on itself, and draws a dome as a crescent or a splinter.)
  float fw = exp2(19.0) * uRing.w;
  vec2 bend = vec2(tnoise(vec3(uOffsets[19] + s * fw, v * fw, 61.0)), tnoise(vec3(uOffsets[19] + s * fw, v * fw, 67.0))) * 0.0018;
  s += bend.x;
  v += bend.y;
  float fb = exp2(23.0) * uRing.w, fc = exp2(25.0) * uRing.w;
  float wb = smoothstep(2.0, 5.0, 1.0 / (fb * foot)), wc = smoothstep(2.0, 5.0, 1.0 / (fc * foot));
  // And bent again, by a few hundred metres every kilometre or so, so that a heap's outline is lobed and not a
  // circle. (Again no further than the bends are long.)
  float fl = exp2(22.0) * uRing.w;
  float wl = smoothstep(2.0, 5.0, 1.0 / (fl * foot));
  if (wl > 0.0) {
    s += tnoise(vec3(uOffsets[22] + s * fl, v * fl, 63.0)) * 0.0003 * wl;
    v += tnoise(vec3(uOffsets[22] + s * fl, v * fl, 69.0)) * 0.0003 * wl;
  }
  // And again at half that, by half as much: a cloud's outline is as ragged at every size from a kilometre to a
  // thousand, its length going as the area to the power 0.68 and not 0.5 (Lovejoy 1982), so a heap two kilometres
  // across needs lobes a few hundred metres deep, not one bend round the whole of it, which only squashes the circle.
  float fm = exp2(23.0) * uRing.w;
  float wm = smoothstep(2.0, 5.0, 1.0 / (fm * foot));
  if (wm > 0.0) {
    s += tnoise(vec3(uOffsets[23] + s * fm, v * fm, 65.0)) * 0.00015 * wm;
    v += tnoise(vec3(uOffsets[23] + s * fm, v * fm, 66.0)) * 0.00015 * wm;
  }
  vec3 a = dome(s, v, 21, share, 51.0, 0.55, 0.0, foot);
  vec3 b = dome(s, v, 23, 0.8, 52.0, 0.9, 0.6 * share, foot) * wb;
  float top = max(a.x + b.x * smoothstep(0.1, 0.55, a.y), b.z);
  if (top <= 0.0) return 0.0;
  // (Knobs on the crown and the upper flanks, not on the rim, where they would stand out from the outline as spikes.)
  vec3 c = dome(s, v, 25, 0.7, 53.0, 0.45, 0.0, foot) * wc;
  return top + c.x * smoothstep(0.0002, 0.0008, top) * smoothstep(0.42, 0.6, max(a.y, b.y));
}
// How much of the star's light gets down through `depth` of cloud. In cloud, light is not simply stopped: it is
// turned aside, again and again, and most of it comes out somewhere. Summing the same loss three times over,
// each time half as strong and half as steep, stands in for that (Wrenninge 2013).
float cloudLight(float depth) { return (exp(-depth) + 0.5 * exp(-0.5 * depth) + 0.25 * exp(-0.25 * depth)) / 1.75; }

// How much of the star's light reaches the floor at angle `phi` against the shades' pattern, colour by colour:
// the plate's thinning end, blurred by the width of the star's disc.
vec3 daylight(float phi) {
  float pitch = TAU / uShade.z;
  float along = fract(phi / pitch);
  float edge = (along < 0.5 ? -min(along, 0.5 - along) : min(along - 0.5, 1.0 - along)) * pitch;
  float through = smoothstep(-FEATHER * pitch - uPenumbra, uPenumbra, edge);
  return pow(vec3(through), GLASS);
}

// The thermal imager's colours, 50 K to 350 K.
vec3 heatMap(float kelvin) {
  float t = saturate((kelvin - 50.0) / 300.0);
  vec3 c = t < 0.35 ? mix(vec3(0.05, 0.0, 0.25), vec3(0.60, 0.05, 0.50), t / 0.35)
         : t < 0.65 ? mix(vec3(0.60, 0.05, 0.50), vec3(0.95, 0.45, 0.10), (t - 0.35) / 0.30)
         : t < 0.90 ? mix(vec3(0.95, 0.45, 0.10), vec3(1.0, 0.90, 0.40), (t - 0.65) / 0.25)
                    : mix(vec3(1.0, 0.90, 0.40), vec3(1.0), (t - 0.90) / 0.10);
  return c * (0.45 + 0.55 * t);
}

// The line-shift map: grey at rest, blue coming towards the craft, red going away. Full colour at five
// thousandths of the speed of light. `toward` is in megametres a second.
vec3 shiftMap(float toward, float bright) {
  float s = clamp(toward / 299.792 / 0.005, -1.0, 1.0);
  vec3 c = mix(vec3(0.40, 0.39, 0.38), s < 0.0 ? vec3(0.90, 0.14, 0.07) : vec3(0.08, 0.33, 1.0), abs(s));
  return c * (0.18 + 0.82 * pow(saturate(bright), 0.3));
}

// Where a ray from the craft meets a cylinder about the ring's axis: both places, nearer first, or none.
// `k` is the craft's distance from the axis squared, less the cylinder's radius squared.
bool cylinder(vec3 rd, float k, out float near_, out float far_) {
  float a = dot(rd.xy, rd.xy);
  float b = uCraft.x * rd.y;
  float disc = b * b - a * k;
  if (disc < 0.0 || a < 1e-12) return false;
  float root = sqrt(disc);
  // Whichever of the two is found by adding is found exactly; the other comes from their product.
  float q = b >= 0.0 ? b + root : b - root;
  float t0 = q / a, t1 = abs(q) > 0.0 ? k / q : 0.0;
  near_ = min(t0, t1);
  far_ = max(t0, t1);
  return true;
}

// How far round the ring from the craft a place is, in radians, given where it is from the craft.
float round_(vec3 p) { return atan(p.x, uCraft.x - p.y); }

struct Seen {
  vec3 light;     // what the place gives the eye
  float kelvin;   // how warm it is
  float toward;   // how fast it is coming towards the craft, megametres a second
};

// The lights of one size of settlement, as pictures of the Earth's night side show them (NASA's Black Marble;
// photographs from the space station). Settlements are scattered one to a cell of the terrain's octave `k`, each
// where chance puts it in its cell, and there only if a throw comes in under `chance` (`town`). A few are large
// and most are small.
vec4 town(vec2 id, float chance, float salt) {
  vec3 h = hash33(vec3(mod(id.x, 32.0), id.y, salt));
  return vec4(id + 0.5 + (h.xy - 0.5) * 0.6, step(h.z, chance), 0.0);
}
// A city is brightest at its middle and falls off outwards, but it is not round: it has spread along the lie of
// the land, in arms and with gaps. Its middle is whiter than its edge in half of them, where white lamps have
// replaced the old yellow ones. Gives how bright, and how much of that is white.
vec2 townLight(float s, float v, int k, float foot, float chance, float salt) {
  float f = exp2(float(k)) * uRing.w;
  vec2 c = vec2(uOffsets[k] + s * f, v * f);
  vec2 base = floor(c - 0.5);
  float bright = 0.0, white = 0.0;
  for (int j = 0; j < 4; j++) {
    vec2 id = base + vec2(float(j & 1), float(j >> 1));
    vec4 t = town(id, chance, salt);
    if (t.z < 0.5) continue;
    vec3 h2 = hash33(vec3(id.y, mod(id.x, 32.0), salt) + 5.3);
    float size = 0.03 + 0.14 * h2.x * h2.x * h2.x;   // in cells
    vec2 q = (c - t.xy) / size;
    if (dot(q, q) > 49.0) continue;
    vec2 w = vec2(tnoise(vec3(q * 0.55, h2.y * 31.0)), tnoise(vec3(q * 0.55 + 7.3, h2.y * 31.0)))
           + 0.5 * vec2(tnoise(vec3(q * 1.3, h2.y * 31.0 + 11.0)), tnoise(vec3(q * 1.3 + 3.1, h2.y * 31.0 + 11.0)));
    float r = length(q + 1.1 * w);
    float glow = exp(-r) * (1.0 + 1.2 * exp(-3.0 * r));
    float one = glow * (0.6 + h2.z);
    bright += one;
    white += one * step(0.5, h2.y) * smoothstep(0.3, 1.2, glow);
  }
  // (A pixel too coarse to hold one settlement of this size holds a country's share of them.)
  return mix(vec2(0.045, 0.012) * chance, vec2(bright, white), smoothstep(2.0, 5.0, 1.0 / (f * foot)));
}
// The roads between neighbouring settlements of one size, as road networks are laid out by hand and by program
// (Galin and others 2011): from each settlement to the next one along, the next across and the next on one
// diagonal, where both stand and the way is not too long. Straight, but for a gentle wander; and lit not evenly
// but in beads, the towns and villages strung out along it. Gives its light.
float highways(float s, float v, int k, float foot, float chance, float salt) {
  float f = exp2(float(k)) * uRing.w;
  vec2 c = vec2(uOffsets[k] + s * f, v * f);
  // (The wander is worked at whole multiples of the cells, so that it does not jump when they wrap round.)
  vec2 g = c + 0.04 * vec2(tnoise(vec3(c * 3.0, salt)), tnoise(vec3(c * 3.0, salt + 5.0)));
  // A road from a settlement runs only into the cell along, the cell across and one diagonal neighbour, so the
  // roads through this cell can only come from it, the cells either side of it, and the three below.
  if (1.0 / (f * foot) < 1.0) return 0.0;
  vec2 base = floor(g) - 1.0;
  float near_ = 1e9, bead = 0.0;
  for (int y = 0; y < 2; y++) {
    for (int x = 0; x < 3; x++) {
      vec2 id = base + vec2(float(x), float(y));
      vec4 a = town(id, chance, salt);
      if (a.z < 0.5) continue;
      float diag = hash12(vec2(mod(id.x, 32.0), id.y) + salt + 9.1) < 0.5 ? -1.0 : 1.0;
      for (int n = 0; n < 3; n++) {
        vec2 o = n == 0 ? vec2(1.0, 0.0) : n == 1 ? vec2(0.0, 1.0) : vec2(diag, 1.0);
        vec4 b = town(id + o, chance, salt);
        if (b.z < 0.5) continue;
        vec2 ab = b.xy - a.xy;
        float len = length(ab);
        if (len > 1.35) continue;
        float t = clamp(dot(g - a.xy, ab) / (len * len), 0.0, 1.0);
        float d = length(g - a.xy - ab * t);
        if (d < near_) {
          near_ = d;
          bead = hash12(vec2(floor(t * len * 12.0) + float(n) * 17.0, mod(id.x, 32.0) + id.y * 7.0 + salt));
        }
      }
    }
  }
  // A lit corridor a kilometre or so wide; a pixel wider than that holds its share of the light.
  const float LANE = 0.0009;
  float wide = near_ / f;
  float spread = LANE * LANE + foot * foot;
  return exp(-wide * wide / spread) * LANE / sqrt(spread) * (0.3 + 1.4 * step(0.72, bead));
}

// The floor: land, sea and cloud under a star that never leaves the top of the sky.
Seen floor_(vec3 rd, float t, float s, float v, float dth) {
  // The floor's own slant to the line of sight: its up is towards the axis.
  vec2 up = vec2(-sin(dth), cos(dth));
  float mu = max(dot(up, -rd.xy), 0.0);
  // A pixel's patch of floor is drawn out along the line of sight, by one over the slant: `foot` is the side of a
  // square of the same area. But seen low enough, the finest wave of the country kept by that would fall within
  // two pixels along the line of sight, and come out as steps and crawl; so there it is the half-length of the patch.
  float footSq = t * uPixAngle * inversesqrt(max(mu, 0.02));
  float foot = max(footSq, t * uPixAngle * 0.5 / max(mu, 0.02));
  // How far the day has gone here: the lights are only worked out once it is going.
  float dusk = smoothstep(0.3, 0.03, daylight(dth + uShade.w).g);

  // --- the land. The floor is a hundred and twenty Earths wide and goes on for ever, so its country is of
  // Earth's own sizes, over and over: seas and continents a few tens of megametres across, gathered into
  // wetter and drier, higher and lower regions hundreds across, and those into provinces thousands across.
  float region = layer(s, v, foot, 5.0, 0, 3, 0.75);
  float broad = layer(s, v, foot, 7.0, 4, 6, 0.8);
  float wet = layer(s, v, foot, 9.0, 5, 9, 0.7);
  // Shores are bent by the country a few sizes up from them.
  vec2 bent = vec2(s, v) + 6.0 * vec2(layer(s, v, foot, 20.0, 8, 11, 0.6), layer(s, v, foot, 30.0, 8, 11, 0.6));
  float country = 0.36 * layer(bent.x, bent.y, foot, 1.0, 7, 25, 0.63);
  float lean = 0.36 * (0.5 * broad + 0.3 * region) - 0.004;
  float high = country + lean;
  // At the very foot of the walls the floor climbs to them.
  float rim = smoothstep(uRing.y - 0.06, uRing.y - 0.005, abs(v));
  high += 0.1 * rim;
  lean += 0.1 * rim;
  float ridge = 1.0 - abs(layer(bent.x, bent.y, foot, 40.0, 9, 16, 0.62)) * 6.0;
  float peak = high + 0.07 * max(ridge, 0.0) * smoothstep(0.02, 0.12, high);
  // How much of all that a pixel here can hold: none of it, far up the arch.
  float fine = smoothstep(1.5, 4.0, 1.0 / (exp2(8.0) * uRing.w * foot));

  vec3 albedo;
  vec3 lamps = vec3(0.0);   // the light of those who live there, once it is dark
  vec3 below = vec3(0.0);   // the same, as a cloud over it spreads it out
  float sea = smoothstep(0.002, -0.002, high);
  float kelvin = 288.0;
  float damp = 0.5 * wet + 0.25 * region + 0.2 * smoothstep(0.08, 0.0, high) + 0.12 * layer(s, v, foot, 13.0, 10, 16, 0.65) + 0.2 * layer(s, v, foot, 14.0, 15, 21, 0.7);
  if (high < 0.004) {
    // Water takes in nearly all the light that falls straight down on it. Only over a sandy bed a few metres down,
    // a narrow fringe along the shore, does it give much back, turquoise; over the shelves it is a dark
    // green-blue, and over the deep sea darker and bluer still. Nor is open water one colour: where it is rich in
    // plankton, or carries silt off the land, it is greener, and where it is poor, a clearer blue.
    float kept_;
    float bloom = layerKept(s, v, foot, 37.0, 12, 20, 0.62, kept_) * kept_;
    vec3 shelf = vec3(0.010, 0.032 + 0.010 * bloom, 0.042);
    vec3 open_ = vec3(0.004, 0.014 + 0.008 * bloom, 0.050 - 0.010 * bloom);
    albedo = mix(vec3(0.030, 0.125, 0.115), shelf, smoothstep(0.0, -0.007, high));
    albedo = mix(albedo, open_, smoothstep(-0.007, -0.035, high));
    // A beach is a few hundred metres wide: drawn as that share of a pixel, not as a pixel-wide line round every
    // coast, which from high up would outline the land like a map.
    albedo = mix(albedo, vec3(0.21, 0.19, 0.14), (1.0 - smoothstep(0.004, -0.001, high)) * min(1.0, 0.0004 / foot));
    // Out on the shallow seas, the fishing fleets: each boat a lamp hung over the water to draw the catch,
    // gathered a few hundred to a ground. Greenish white.
    float ground_ = townLight(s, v, 17, foot, 0.07 * smoothstep(-0.07, -0.01, high), 31.0).x * 2.2;
    float f23 = exp2(23.0) * uRing.w;
    vec2 boat = floor(vec2(uOffsets[23] + s * f23, v * f23));
    float lit1 = step(0.9, hash12(vec2(mod(boat.x, 32.0), boat.y) + 2.9));
    lamps = vec3(0.72, 1.0, 0.82) * ground_ * 5.0 * mix(0.1, lit1, smoothstep(1.5, 4.0, 1.0 / (f23 * foot)));
  } else {
    // Forest where it is wet, grass where it is less so, dun and bare where it is dry; rock higher up and snow
    // on top. Water runs down off the high ground in valleys, and they are green even through dry country.
    float mottle = layer(s, v, foot, 17.0, 10, 25, 0.72);
    vec3 forest = mix(vec3(0.050, 0.085, 0.028), vec3(0.020, 0.048, 0.015), saturate(0.5 + 2.5 * mottle));
    vec3 grass = mix(vec3(0.10, 0.125, 0.045), vec3(0.17, 0.155, 0.07), saturate(0.5 + 3.0 * mottle));
    vec3 dry = mix(vec3(0.24, 0.165, 0.09), vec3(0.36, 0.28, 0.17), saturate(0.5 + 3.0 * mottle));
    // Dry country is not one dun either: seas of pale sand, plains of darker gravel and rock, red ground where
    // the rock is rusted, at every size from a pixel up to a province.
    float keptD;
    float sand = layerKept(bent.x, bent.y, foot, 53.0, 13, 22, 0.65, keptD) * keptD;
    // Nor is a sea of sand one colour. Sand blown in from one source is pale yellow, from another rusted red by the
    // haematite on its grains, and a sand sea fed by both goes from the one to the other across a zone tens of
    // kilometres wide (White et al. 1997).
    float erg = smoothstep(0.08, 0.35, sand);
    if (erg > 0.0) {
      float rust = layer(bent.x, bent.y, foot, 57.0, 12, 19, 0.7);
      vec3 dune = mix(vec3(0.42, 0.34, 0.21), vec3(0.40, 0.235, 0.12), smoothstep(-0.12, 0.18, rust));
      dry = mix(dry, dune * (0.92 + 0.16 * saturate(0.5 + 2.0 * mottle)), erg);
    }
    dry = mix(dry, vec3(0.30, 0.17, 0.10), smoothstep(0.1, 0.3, -sand) * smoothstep(0.5, 0.25, -sand));
    dry = mix(dry, vec3(0.12, 0.095, 0.07), smoothstep(0.32, 0.55, -sand));
    albedo = mix(dry, grass, smoothstep(-0.075, -0.02, damp + 0.05 * sand));
    albedo = mix(albedo, forest, smoothstep(0.0, 0.07, damp));
    float valley = smoothstep(0.82, 0.97, 1.0 - abs(layer(bent.x, bent.y, foot, 45.0, 10, 14, 0.5)) * 4.0) * smoothstep(0.004, 0.03, high);
    albedo = mix(albedo, forest * 1.3, 0.7 * valley);
    float rough = smoothstep(0.004, 0.06, high);
    // The lie of the land: slopes take the star's light aslant and are darker for it, so hill country is
    // creased where plains are smooth.
    float hills = layer(bent.x, bent.y, foot, 1.0, 15, 25, 0.66);
    float step_ = max(1.2 * foot, 0.0015);
    float slope = (layer(bent.x + step_, bent.y + 0.7 * step_, foot, 1.0, 15, 25, 0.66) - hills) / step_;
    albedo *= 1.0 - saturate(abs(slope) * 0.012) * 0.5 * rough + 0.22 * clamp(slope * 0.012, -1.0, 1.0) * rough;
    // Rivers: thin, winding, running down to the sea, and green along both banks whatever country they cross.
    // And lakes in the low ground. Each is drawn no finer than a pixel can hold.
    float wind = abs(layer(bent.x, bent.y, foot, 47.0, 13, 19, 0.6));
    float lowland = smoothstep(0.075, 0.02, high);
    float river = smoothstep(0.02 + 9.0 * foot, 0.008 + 3.0 * foot, wind) * smoothstep(0.003, 0.012, high) * smoothstep(40.0, 6.0, foot * 1000.0);
    float banks_ = smoothstep(0.09, 0.02, wind) * lowland;
    albedo = mix(albedo, forest * 1.25, 0.55 * banks_ * smoothstep(40.0, 6.0, foot * 1000.0));
    float lake = smoothstep(0.105, 0.125, layer(bent.x, bent.y, foot, 63.0, 14, 20, 0.6) + 0.05 * damp) * lowland * smoothstep(0.004, 0.01, high) * smoothstep(60.0, 10.0, foot * 1000.0);
    float water = max(river * 0.9, lake);
    // Who lives here, and how thickly: on low ground that is neither desert nor ice, most of all by water;
    // gathered into settled provinces, and within them into towns.
    float province = layer(s, v, foot, 120.0, 8, 12, 0.7);
    float people = lowland * smoothstep(-0.11, -0.02, damp) * saturate(0.25 + 3.2 * province + 0.5 * banks_ + 0.4 * smoothstep(0.03, 0.004, high)) * (1.0 - water);
    // Close to, no country is all of one cover. Woods stand in patches and tongues from a few hundred metres to
    // tens of kilometres across, with ragged edges, thickest in wet country and on rough ground; between them
    // heath, meadow and open ground. And every stream, down to the smallest a pixel can hold, has a line of
    // trees along it, so that the country is veined with them, finer and finer the closer one looks.
    float near0, near1, near2;
    float patchy = layerKept(bent.x, bent.y, foot, 19.0, 13, 24, 0.66, near0);
    float brook = abs(layerKept(bent.x, bent.y, foot, 23.0, 17, 22, 0.58, near1));
    float crease = 1.0 - abs(layerKept(bent.x, bent.y, foot, 29.0, 17, 23, 0.6, near2)) * 2.2;
    // (Half the country wooded where it is wet and nobody farms it, more in the hills; where it is farmed, a tenth.)
    float woodsLeft = 0.2 + 0.3 * smoothstep(-0.06, 0.08, damp) + 0.3 * rough - 0.4 * smoothstep(0.1, 0.4, people);
    float wooded = smoothstep(-0.03, 0.03, patchy + 0.6 * (woodsLeft - 0.5)) * near0;
    float streamside = smoothstep(0.07, 0.02, brook) * near1 * smoothstep(-0.12, -0.04, damp);
    // (A canopy is not one green either: older and younger stands, broadleaf and conifer, clearings.)
    float nearC;
    float canopy = layerKept(bent.x, bent.y, foot, 31.0, 20, 25, 0.7, nearC);
    albedo = mix(albedo, forest * (0.9 + 0.5 * canopy * nearC), saturate(wooded + 0.8 * streamside) * 0.85);
    // In the hills and mountains the ground is creased into ridges and the valleys between: the ridges bare,
    // the valleys holding what grows.
    // (And from higher up the same, a size up: whole ranges, ridged and furrowed.)
    float near3;
    float range_ = 1.0 - abs(layerKept(bent.x, bent.y, foot, 33.0, 12, 16, 0.6, near3)) * 2.2;
    crease = mix(range_, crease, near2);
    near2 = max(near2, near3);
    float bare = smoothstep(0.55, 0.9, crease) * rough * near2;
    albedo = mix(albedo, vec3(0.16, 0.145, 0.12), 0.75 * bare);
    albedo = mix(albedo, forest * 0.9, 0.5 * smoothstep(-0.2, -0.7, crease) * rough * near2);
    // Their fields, where the land is settled and is not wood: the size fields are on the Earth, a few hundred
    // metres to a kilometre and more on a side (Lesiv et al. 2019). Blocks of a kilometre and three quarters,
    // between lanes that bend a little with the lie of the land; each block cut one to three ways along and one
    // to three across, each piece of its own crop: green, ripening gold, ploughed brown, or grass. Hedges and
    // lanes between them. A pixel too coarse to hold a piece sees the mean of them.
    // Nor does all the farmland run one way. Each stretch of it some ten kilometres across was laid out on its own,
    // along its road or river or the fall of its ground, and in its own time: its blocks lie at a slant of their
    // own and are larger or smaller than its neighbours', and the country is a patchwork of such stretches, each
    // ruled its own way, not one grid. (One grid over everything looks, from high up, like a picture's pixels.)
    float f23 = exp2(23.0) * uRing.w;
    float tilled = smoothstep(0.1, 0.35, people) * smoothstep(0.3, 1.0, 1.0 / (f23 * foot)) * (1.0 - wooded) * (1.0 - 0.7 * bare) * (1.0 - 0.8 * streamside);
    if (tilled > 0.0) {
      float fz = exp2(20.0) * uRing.w;
      vec2 dc = vec2(uOffsets[20] + bent.x * fz, bent.y * fz);
      // (Each stretch about one cell, its middle off its cell's by up to a quarter: the four cells round a place
      // then hold the stretch it is in, or nearly always.)
      vec2 dcell = floor(dc - 0.5);
      float d1 = 1e9, d2 = 1e9;
      vec2 tract = vec2(0.0), rel = vec2(0.0);
      for (int j = 0; j < 4; j++) {
        vec2 id = dcell + vec2(float(j & 1), float(j >> 1));
        vec3 o = hash33(vec3(mod(id.x, 32.0), id.y, 4.3));
        vec2 r = dc - id - 0.25 - 0.5 * o.xy;
        float q = dot(r, r);
        if (q < d1) { d2 = d1; d1 = q; tract = id; rel = r; } else if (q < d2) d2 = q;
      }
      vec3 way = hash33(vec3(mod(tract.x, 32.0), tract.y, 6.1));
      float turn = way.x * 1.5708;
      float size = 0.6 + 0.9 * way.y;
      vec2 lane = vec2(tnoise(vec3(uOffsets[20] + bent.x * fz, bent.y * fz, 41.0)), tnoise(vec3(uOffsets[20] + bent.x * fz, bent.y * fz, 43.0))) * 0.45;
      vec2 plot = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * rel * (f23 / fz) / size + lane + 40.0 * way.yz;
      vec2 block = floor(plot);
      vec2 tag = block + vec2(mod(tract.x, 32.0), tract.y) * 97.0;
      vec3 cut = hash33(vec3(tag, 5.1));
      vec2 ways = floor(vec2(1.0) + cut.xy * vec2(2.99, 2.99));
      vec2 inBlock = fract(plot) * ways;
      vec2 piece = floor(inBlock);
      float crop = hash12(tag * 3.0 + piece + 3.7);
      // (Drier country ripens and is ploughed more, wetter country stays green; and each district, some tens of
      // kilometres across, sows and reaps on its own calendar, so that from high up the farmland is mottled by
      // districts, green beside gold beside brown.)
      float f19 = exp2(19.0) * uRing.w;
      float sown = 0.25 * smoothstep(0.0, -0.1, damp) - 0.1 + 0.45 * tnoise(vec3(uOffsets[19] + bent.x * f19, bent.y * f19, 47.0));
      crop = saturate(crop + sown);
      vec3 field = crop < 0.42 ? mix(vec3(0.055, 0.10, 0.030), vec3(0.09, 0.14, 0.045), crop / 0.42)
                 : crop < 0.62 ? vec3(0.10, 0.12, 0.055)
                 : crop < 0.82 ? mix(vec3(0.19, 0.17, 0.08), vec3(0.24, 0.21, 0.11), (crop - 0.62) / 0.2)
                 : mix(vec3(0.13, 0.095, 0.065), vec3(0.17, 0.125, 0.085), (crop - 0.82) / 0.18);
      vec3 fieldMean = mix(vec3(0.075, 0.115, 0.04), vec3(0.19, 0.165, 0.085), saturate(0.45 + sown));
      // (Drawn down to about a pixel: the picture from the wall stands still and is gathered over many frames,
      // each shifted a little, which holds what a single frame could not.)
      float piecePer = size / (f23 * max(ways.x, ways.y));
      float heldPiece = smoothstep(0.6, 1.8, piecePer / foot);
      field = mix(fieldMean, field, heldPiece);
      // The hedge or lane round each piece, and the road round each stretch, some tens of metres wide: darker,
      // and its share of a pixel kept.
      vec2 toEdge = min(fract(inBlock), 1.0 - fract(inBlock)) / ways * (size / f23);
      float edge = min(min(toEdge.x, toEdge.y), (sqrt(d2) - sqrt(d1)) * 0.5 / fz);
      float hedge = (1.0 - smoothstep(0.0, max(foot, 0.00004), edge)) * min(1.0, 0.00004 / max(foot, 1e-6)) * 4.0;
      field *= 1.0 - 0.35 * saturate(hedge) * heldPiece;
      albedo = mix(albedo, field, 0.85 * tilled);
    }
    albedo *= 1.25;
    albedo = mix(albedo, vec3(0.012, 0.045, 0.07), water);
    sea = max(sea, water);
    // And their lights: cities of three sizes, the roads between them, a village here and there; and in the
    // dry country, far from anyone, the odd flare where gas is burnt off a well.
    // (Whether a city stands in its cell is a throw of its own; how thickly the country is peopled only dims it
    // or lets it shine, so that no city is cut off along the edge of a province.)
    float settled = smoothstep(0.03, 0.45, people);
    vec2 city = (townLight(s, v, 15, foot, 0.5, 1.0) * 2.4
               + townLight(s, v, 17, foot, 0.45, 2.0) * 1.3
               + townLight(s, v, 19, foot, 0.35, 3.0) * 0.7) * settled;
    // Close to, a city is not an even glow but a stipple of lit blocks, solid at its heart and broken at its
    // edge. (Each block lit or not by a throw against how built up it is there, and as bright as makes up for
    // the ones that are not: a pixel too coarse to tell them apart sees the same light.)
    float held = smoothstep(2.0, 5.0, 1.0 / (f23 * foot));   // whether a pixel can hold one block
    vec2 lot = floor(vec2(uOffsets[23] + s * f23, v * f23));
    float one = hash12(vec2(mod(lot.x, 32.0), lot.y) + 11.3);
    // Each lit place a round pool of light, off the middle of its block by chance and of its own brightness: not
    // the block's square. (Each pool spread no finer than a pixel, and its light kept the same whatever it is
    // spread over.)
    vec2 smooth_ = city;
    float share_ = saturate(0.12 + 0.55 * city.x);
    if (held > 0.0) {
      vec2 at = vec2(uOffsets[23] + s * f23, v * f23);
      vec2 base_ = floor(at - 0.5);
      float pools = 0.0;
      float px = foot * f23;
      for (int j = 0; j < 4; j++) {
        vec2 id = base_ + vec2(float(j & 1), float(j >> 1));
        vec3 h = hash33(vec3(mod(id.x, 32.0), id.y, 23.7));
        if (h.z > share_) continue;
        float rr = 0.12 + 0.16 * h.x;
        float spread = rr * rr + px * px * 0.3;
        vec2 d = at - id - 0.5 - (h.xy - 0.5) * 0.6;
        pools += exp(-dot(d, d) / spread) / (3.14159 * spread) * (0.4 + 1.2 * h.y);
      }
      city *= mix(1.0, pools / share_, held);
    }
    // Roads only after dark: by day they do not show from this far.
    float roads = dusk > 0.0 ? (highways(s, v, 15, foot, 0.5, 1.0) + 0.6 * highways(s, v, 17, foot, 0.45, 2.0)) * (0.25 + 0.75 * settled) : 0.0;
    float thin = people * mix(0.012, 0.7 * step(0.985, one), held) + 0.3 * roads;
    float flare = step(0.9992, one) * held * smoothstep(-0.06, -0.12, damp) * 3.0;
    float town_ = saturate(city.x * 0.6);
    vec3 near_ = mix(vec3(1.0, 0.62, 0.27), vec3(0.86, 0.93, 1.0), saturate(city.y / max(city.x, 1e-3))) * city.x
               + vec3(1.0, 0.66, 0.3) * thin + vec3(1.0, 0.45, 0.15) * flare;
    lamps = near_ * (1.0 - water);
    below = mix(vec3(1.0, 0.62, 0.27), vec3(0.86, 0.93, 1.0), saturate(smooth_.y / max(smooth_.x, 1e-3))) * smooth_.x * (1.0 - water);
    // Towns show by day too, a little: grey.
    albedo = mix(albedo, vec3(0.16, 0.155, 0.15), 0.6 * town_ * town_ * people * smoothstep(20.0, 4.0, foot * 1000.0));
    albedo = mix(albedo, vec3(0.15, 0.13, 0.115) * (0.8 + 0.5 * max(ridge, 0.0)), smoothstep(0.075, 0.125, peak));
    albedo = mix(albedo, vec3(0.80, 0.83, 0.86), smoothstep(0.125, 0.15, peak + 0.03 * wet));
    kelvin = 295.0 - 240.0 * max(peak - 0.05, 0.0) + 12.0 * smoothstep(0.03, -0.12, damp);
  }
  // Too far off to tell sea from land, a pixel holds a mixture of both: more land where the country leans high.
  float landShare = smoothstep(-0.05, 0.05, lean);
  float moist = 0.25 * region + 0.5 * wet;
  vec3 mixture = mix(vec3(0.012, 0.045, 0.085), mix(vec3(0.20, 0.15, 0.085), vec3(0.045, 0.07, 0.025), smoothstep(-0.1, 0.1, moist)), landShare);
  albedo = mix(mixture, albedo, fine);
  sea = mix(1.0 - landShare, sea, fine);
  // And too far off to tell one town from another, a settled province is a faint glow.
  lamps = mix(vec3(1.0, 0.66, 0.3) * 0.07 * landShare * saturate(0.3 + 3.0 * layer(s, v, foot, 120.0, 8, 12, 0.7)), lamps, fine);

  // --- the weather. (Taken at the square's side, not the half-length: cloud is a share cut off at a level, and
  // the smoother the share it is cut from, the more of the floor it covers. Low down the line of sight, the cloud
  // would come out as a white band.)
  foot = footSq;
  // No storm turns here: the floor's turning pushes what moves along the ring up or down, not
  // aside, so the air has no reason to wind into spirals. Cloud comes in banks, streets and cells.
  // The weather is carried along the ring; the country under it stays.
  float ws = s + uDrift;
  float fronts = layer(ws, v, foot, 50.0, 5, 8, 0.75);
  vec2 blown = vec2(ws, v) + 2.5 * vec2(layer(ws, v, foot, 60.0, 10, 13, 0.6), layer(ws, v, foot, 70.0, 10, 13, 0.6));
  float banks = layer(blown.x, blown.y, foot, 80.0, 9, 17, 0.7);
  float streets = layer(blown.x * 0.7, blown.y * 1.3, foot, 85.0, 12, 17, 0.75);
  float cells = 1.0 - abs(layer(blown.x, blown.y, foot, 90.0, 13, 17, 0.7)) * 5.0;
  float cover = banks * 1.25 + fronts * 0.9 + 0.22 * streets + 0.04 * cells + 0.10 * wet + 0.04 * sea - 0.045;
  // A cloud's edge, cut at a level, is not drawn sharper than a pixel can hold: far off, where the cover changes by
  // more than the cut's width from one pixel to the next, the cut widens to that, and the edge of a bank comes out
  // soft rather than in steps. (Taken across the pixel's neighbours, which at the floor's outline may not be on the
  // floor at all: so no wider than the cut itself, and nothing where that comes out as no number.)
  float edge_ = fwidth(cover);
  edge_ = isnan(edge_) ? 0.0 : min(edge_, 0.13);
  float cloud = smoothstep(-edge_, 0.13 + edge_, cover);
  float thick = smoothstep(0.03, 0.34, cover);
  // Over open water and warm ground, fields of small heaped cloud; and high over everything, thin streaks of ice.
  float heaps = smoothstep(0.0, 0.45, layer(blown.x, blown.y, foot * 2.0, 100.0, 13, 16, 0.75)) * smoothstep(-0.06, 0.06, layer(ws, v, foot, 105.0, 8, 11, 0.7) + 0.03 * sea);
  float ice = smoothstep(0.0, 0.22, layer(blown.x + 0.3 * blown.y, blown.y - 0.3 * blown.x, foot, 110.0, 10, 16, 0.72) + 0.6 * fronts - 0.03);
  thick = max(thick * cloud, 0.45 * heaps);
  // Seen aslant, a field of heaps hides more of the ground than it covers: the line of sight meets their sides as
  // well as their tops, and the gaps between them close up towards the horizon. (Satellites looking aslant find
  // more of the sky under cumulus than those looking straight down: Zhao and Di Girolamo 2004.) For heaps standing
  // anywhere, rounded, about a third as deep as they are wide, the ground shows through as the clear share raised
  // to the power one plus three tenths of the slant's tangent.
  float sides = 1.0 + 0.3 * sqrt(max(1.0 - mu * mu, 0.0)) / max(mu, 0.02);
  cloud = 1.0 - (1.0 - cloud) * pow(1.0 - 0.4 * heaps, sides) * (1.0 - 0.22 * ice);
  thick = cloud > 0.0 ? thick / max(cloud, 0.05) : 0.0;
  thick = saturate(thick);
  // Thin cloud is grey and lets the ground through; thick cloud is white, and lumpy: its tops stand at different heights.
  vec3 white = mix(vec3(0.46, 0.50, 0.57), vec3(0.80, 0.85, 0.94), thick) * (0.84 + 0.16 * saturate(0.5 + 2.5 * streets + 0.4 * cells));
  // And far off, the share of the floor under cloud. The provinces have climates of their own, as the Earth's
  // belts do: some are under cloud most days, and some, the deserts and the calm belts over the sea, hardly ever.
  // A pixel there spans several Earths' breadth of weather, but not a climate's: so the arch is mottled white,
  // blue and dun, not grey.
  float climate = moist + 0.6 * layer(ws, v, foot, 52.0, 2, 6, 0.85) + 0.3 * fronts + 0.05 * (1.0 - landShare);
  cloud = mix(0.06 + 0.8 * smoothstep(-0.12, 0.12, climate), cloud, fine);
  white = mix(vec3(0.62, 0.64, 0.68), white, fine);
  thick = mix(0.5, thick, fine);

  // --- the light. All of it comes straight down.
  vec3 lit = daylight(dth + uShade.w);
  // The air: thin, and blue in what it scatters (Rayleigh), with a grey haze in it.
  const vec3 AIR = vec3(0.042, 0.098, 0.235);
  const float HAZE = 0.04;
  // --- near enough, the cloud is not a pattern on the floor but a thing standing over it: with a foot and a
  // top, lit from straight above, so that its top is bright and its sides and underneath are not, and with its
  // shadow on the ground straight below. The line of sight is stepped through the ten kilometres the weather is
  // in.
  float solid = smoothstep(0.006, 0.0025, foot);
  // Further off than the heaps can be drawn one by one, the floor under them is a share of cloud: the share they
  // would cover, so that where they end only the detail changes.
  float heapsFar = smoothstep(0.03, 0.004, foot);
  float share = heapsFar > 0.0 ? cloudShare(cloudBroad(ws, v, foot)) : 0.0;
  // (No more than all of it: in the thickest clumps the heaps stand edge to edge. And seen aslant, more, by their
  // sides; which, lit aslant by the star overhead, are dimmer than their tops.)
  float spread_ = min(1.0, 0.55 * share * (heapsFar > 0.0 ? gathering(ws, v) : 1.0));
  float seen = 1.0 - pow(1.0 - spread_, sides);
  cloud = mix(cloud, seen, heapsFar);
  white *= 1.0 - 0.3 * heapsFar * (seen - spread_) / max(seen, 1e-3);
  thick = mix(thick, 0.8, heapsFar);
  vec3 heaped = vec3(0.0);
  float past = 1.0, shadow = 1.0;
  if (solid > 0.0) {
    // (Nothing stands higher than the tallest a big dome with its turrets and knobs can reach.)
    const float DEEP = CLOUD_FOOT + 0.005;
    float tn, tf;
    cylinder(rd, uCraft.z + 2.0 * uRing.x * DEEP - DEEP * DEEP, tn, tf);
    const int STEPS = 22;
    float dt = (t - tf) / float(STEPS);
    float aa = dot(rd.xy, rd.xy);
    float start = ign(gl_FragCoord.xy, uFrame + 3.0);
    float fine_ = exp2(23.0) * uRing.w;
    if (share > 0.01) {
      // Seen from above with the star above, a cloud sends light back the way it came: less than it sends on,
      // and evenly.
      float back = mix(hg(-mu, 0.6), hg(-mu, -0.35), 0.45) * 4.0 * PI * 1.7;
      // What reaches a cloud's sides and underneath without coming through it: the blue of the sky over it,
      // and the ground's own brightness from below.
      vec3 fromSky = lit * vec3(0.16, 0.20, 0.28);
      // (And by night, from below, by the lamps of whatever city is under it.)
      vec3 fromGround = lit * (albedo * 0.5 + 0.04) + 0.014 * lamps * dusk * 0.5;
      // (Each size of dome is left out once it is smaller than a step along the line of sight, as well as a pixel:
      // a step that jumps a knob draws it as a comb.)
      float grain = max(foot, dt * 0.5);
      float last = tf + dt * (start - 1.0);
      float tt = last;
      bool wasIn = false;
      float form = 1.0;
      for (int i = 0; i < STEPS; i++) {
        tt += dt;
        float up_ = -(uCraft.z + tt * tt * aa - 2.0 * tt * uCraft.x * rd.y) / (2.0 * uRing.x);
        if (up_ < CLOUD_FOOT) break;
        float ss = round_(rd * tt) * uRing.x + uDrift, vv = uCraft.y + tt * rd.z;
        float tall = cumulus(ss, vv, grain, share);
        float into = up_ - CLOUD_FOOT;
        if (tall <= 0.0 || into > tall) { wasIn = false; form = 1.0; last = tt; continue; }
        float from = tt - dt;
        if (!wasIn) {
          // The line of sight has just gone into a cloud, somewhere since the last step. Where exactly is found by
          // halving, and the cloud is lit as it is there, at its surface: a step that happens to land a little
          // way in or a long way in would otherwise light each pixel differently (as relief maps are drawn).
          float lo = last, hi = tt;
          for (int k = 0; k < 4; k++) {
            float mid = 0.5 * (lo + hi);
            float upm = -(uCraft.z + mid * mid * aa - 2.0 * mid * uCraft.x * rd.y) / (2.0 * uRing.x) - CLOUD_FOOT;
            float tm = cumulus(round_(rd * mid) * uRing.x + uDrift, uCraft.y + mid * rd.z, grain, share);
            if (tm > 0.0 && upm <= tm) hi = mid; else lo = mid;
          }
          from = hi;
          up_ = -(uCraft.z + hi * hi * aa - 2.0 * hi * uCraft.x * rd.y) / (2.0 * uRing.x);
          ss = round_(rd * hi) * uRing.x + uDrift;
          vv = uCraft.y + hi * rd.z;
          into = max(up_ - CLOUD_FOOT, 0.0);
          tall = max(cumulus(ss, vv, grain, share), into);
          // Thick cloud takes the light that falls on it as a matt wall does, by how square to the light its face
          // is: so a dome's crown is brightest and its flanks, and the clefts between its turrets, are dimmer. (Not
          // all the way: light let in at the crown comes out at the flanks too.) The face's slant is found from the
          // height of the cloud a little way off along and across the ring, at the pixel's own grain and not the
          // steps': so a heap's turrets and knobs show in its light, crowns bright and clefts dim, even where the
          // line of sight is stepped too coarsely to find them in its outline (as a bump map shows what a mesh is
          // too coarse to hold). Without them a heap seen from far up is one smooth lit dome, a pebble.
          float e = max(foot, 0.00025);
          float here = cumulus(ss, vv, foot, share);
          vec2 slope = (vec2(cumulus(ss + e, vv, foot, share), cumulus(ss, vv + e, foot, share)) - here) / e;
          form = mix(1.0, inversesqrt(1.0 + dot(slope, slope)), 0.7);
          // And a thin cloud sends back less than a thick one (`CLOUD_SPREAD`), against a heap two kilometres deep.
          float x = spreadOf(tall);
          form *= min(1.0, x / (2.0 + x) / 0.93);
          // From the surface on, the steps are counted from it, not from where the dither put them: two pixels side
          // by side then see the inside of a cloud alike, and the dither leaves no weave on its face.
          tt = hi + dt;
        }
        wasIn = true;
        last = tt;
        float h = into / max(tall, 1e-5);
        // Flat underneath, where the air first cools enough to cloud over; thinned a little at its edge by the
        // drier air round it.
        float eaten = tnoise(vec3(uOffsets[23] + ss * fine_, vv * fine_, 7.0));
        float dense = smoothstep(0.0, 0.05, h) * saturate(0.85 + 0.35 * eaten);
        if (dense <= 0.0) continue;
        // The star is straight overhead, so the cloud above a place is the rest of its own column.
        float above = CLOUD_DIMS * overhead(tall, into);
        // (By night the light from above is the arch's, and it comes down through the cloud as the star's does.)
        vec3 glow = (lit * vec3(0.93, 0.95, 0.98) + vec3(0.0011, 0.0014, 0.0018) * 2.0) * cloudLight(above) * back * form + mix(fromGround, fromSky, saturate(h));
        float stop = 1.0 - exp(-CLOUD_STOPS * dense * (tt - from));
        heaped += past * stop * glow;
        past *= 1.0 - stop;
        if (past < 0.02) break;
      }
      // The ground's own share of the star's light, under whatever stands over it (`CLOUD_SPREAD`). A shadow's
      // edge is soft: a cloud's edge is thin, and lets a good deal through.
      shadow = 2.0 / (2.0 + spreadOf(cumulus(ws, v, foot, share)));
    }
    cloud = mix(cloud, 0.0, solid);
  }
  // Cloud tops stand above the haze and half the air.
  float above = 1.0 - 0.55 * mix(cloud * thick, 1.0 - past, solid);
  vec3 depth = (AIR + HAZE * above) * above;
  float slant = max(mu, 0.012);
  vec3 down = exp(-depth);
  vec3 out_ = exp(-depth / slant);
  // Light that leaves a cloud top sideways has been through the air many times over: it comes out dimmer, not redder.
  out_ = mix(out_, vec3(dot(out_, vec3(0.3333))), 0.75 * max(cloud, solid * (1.0 - past)));
  // The star in the water: seen only from nearly straight above, spread by the waves.
  vec3 h = normalize(vec3(up, 0.0) - rd);
  float ch = dot(h.xy, up);
  float glint = sea * (1.0 - cloud) * 0.02 * exp(-(1.0 - ch * ch) / (ch * ch * 0.035)) / (0.035 * pow(ch, 4.0) * 4.0 * max(mu, 0.05));
  // By night the floor is lit by the rest of the ring: the lit stretches of the arch overhead. About a
  // seven-hundredth of daylight, bluish.
  const vec3 RINGSHINE = vec3(0.0011, 0.0014, 0.0018);
  vec3 ground = mix(albedo, white, cloud);
  vec3 falling = lit * (down + 0.12 * AIR / depth) + RINGSHINE;
  // Under a cloud the ground still has the light of the sky round it.
  // In a cloud's shadow the ground is not dark: the whole sky still lights it, and that light is blue.
  falling *= mix(vec3(1.0), mix(vec3(0.34, 0.40, 0.50), vec3(1.0), shadow), solid);
  // Water is a mirror, a poor one seen from above and a good one seen along it: what it shows is the sky over
  // it, which from down there is blue, the air's own scattered light, brighter towards the horizon. So the sea
  // takes on a blue sheen that strengthens with distance, and keeps some of it in a cloud's shadow, where the
  // sky is still overhead.
  float mirror = min(0.02 + 0.98 * pow(1.0 - mu, 5.0), 0.55);
  vec3 skyAbove = lit * 0.32 * (AIR * 1.6 + HAZE * 0.5) / (AIR + HAZE) * (1.0 - exp(-(AIR + HAZE) / max(mu, 0.06)));
  vec3 sheen = sea * (1.0 - cloud) * mirror * skyAbove * mix(1.0, 0.62 + 0.38 * shadow, solid);
  // The lights come on as the day goes: sodium yellow, mostly.
  // A city under cloud is not put out: its light comes up through the cloud, spread into a glow.
  vec3 lit_ = 0.014 * dusk * (lamps * (1.0 - cloud) + below * cloud * 0.35);
  vec3 light = ((ground * falling + glint * lit * down * shadow + sheen + lit_) * mix(1.0, past, solid) + heaped * solid
              + 0.014 * dusk * below * (0.15 + 0.45 * shadow) * (1.0 - past) * solid) * out_;
  // What the air itself sends back: all of its light scattered once, from straight above towards the eye.
  vec3 scatter = (AIR * above * 0.75 * (1.0 + mu * mu) * 1.15 + HAZE * above * above * 0.35) / depth;
  // (Air in a cloud's shadow has less light to scatter: nearly half the air is below the cloud's foot.)
  light += (lit * mix(1.0, 0.58 + 0.42 * shadow, solid) + RINGSHINE.b * 4.0) * 0.25 * scatter * (1.0 - exp(-depth * (1.0 + 1.0 / slant))) / (1.0 + mu) * 1.25;

  Seen o;
  o.light = light;
  // Night is cooler than day, cloud tops colder than either.
  o.kelvin = mix(kelvin - 9.0 * (1.0 - lit.g), 245.0, max(cloud * thick, solid * (1.0 - past)));
  // The floor goes round with the ring.
  o.toward = dot(vec3(cos(dth), sin(dth), 0.0) * uSpin.x * uRing.x - uCraftVel, -rd);
  return o;
}

// How near a place `s` megametres round the ring from the craft is to an engine: megametres along the rim to
// the nearest one.
float toEngine(float s) {
  float along = mod(s + uEngine.y, uEngine.x);
  return min(along, uEngine.x - along);
}

// The ring's back. It never sees the star: what falls on it is starlight, and near the rims the light of the
// engines. The floor is a skin, pressed into the shape of its country, so the back is that country inside out:
// sea beds stand out as blisters and mountain ranges are furrows. Over it runs what holds it: ribs across,
// from rim to rim, and cables along.
Seen back_(vec3 rd, float t, float s, float v, float dth) {
  vec2 out_ = vec2(sin(dth), -cos(dth));
  float mu = max(dot(out_, -rd.xy), 0.0);
  float foot = t * uPixAngle / sqrt(max(mu, 0.02));
  float broad = layer(s, v, foot, 7.0, 4, 6, 0.8);
  float region = layer(s, v, foot, 5.0, 0, 3, 0.75);
  vec2 bent = vec2(s, v) + 6.0 * vec2(layer(s, v, foot, 20.0, 8, 11, 0.6), layer(s, v, foot, 30.0, 8, 11, 0.6));
  float lean = 0.5 * broad + 0.3 * region;
  float high = 0.36 * (layer(bent.x, bent.y, foot, 1.0, 7, 19, 0.63) + lean) - 0.004;
  // Starlight comes from every side, but not evenly: more of it from the band of the galaxy than from elsewhere.
  // So what stands out catches more than what is sunk in, and a slope turned to the galaxy more than one turned away.
  float step_ = max(1.5 * foot, 0.6);
  float beside = 0.36 * (layer(bent.x + step_, bent.y + 0.6 * step_, foot, 1.0, 7, 19, 0.63) + lean) - 0.004;
  float slope = clamp((high - beside) / step_ * 9.0, -1.0, 1.0) * smoothstep(30.0, 3.0, foot);
  float relief = saturate(0.5 - 4.0 * high + 0.8 * slope);
  // What is built on it is built in lengths, one to each engine, and every length is the same: so it is
  // counted from the last engine, and goes round with the ring.
  float along = mod(s + uEngine.y, uEngine.x);
  float edge = uRing.y - abs(v);
  // Ribs across, cables along; and at each engine a spine, a great beam from rim to rim that carries its push.
  float rib = abs(fract(along / 250.0 + 0.5) - 0.5) * 250.0;
  float cable = abs(fract(v / 100.0 + 0.5) - 0.5) * 100.0;
  float spine = min(along, uEngine.x - along);
  float beam = smoothstep(34.0 + foot, 26.0, spine);
  float lines = max(smoothstep(3.0 + foot, 1.2, rib) * 0.3, smoothstep(1.2 + foot, 0.4, cable) * 0.16) * smoothstep(40.0, 4.0, foot);
  float plates = 0.85 + 0.15 * hash12(floor(vec2(along / 250.0, v / 100.0 + 0.5)));
  // Along both rims, a belt of plant a hundred and fifty thousand kilometres wide: blocks of it, each some
  // tens of thousands of kilometres long and of its own height, with dark gaps between; and among them the
  // radiators, black to the eye, which are where the ring sheds its heat.
  float belt = smoothstep(165.0, 140.0, edge);
  vec2 lot = vec2(along / 30.0, edge / 15.0);
  vec2 id = floor(lot);
  vec2 in_ = abs(fract(lot) - 0.5);
  float tall = hash12(id + 17.0);
  float seen_ = smoothstep(40.0, 8.0, foot);   // whether a pixel can hold one block
  float gap = max(smoothstep(0.42, 0.47, in_.x), smoothstep(0.40, 0.47, in_.y)) * seen_;
  float radiator = step(0.74, hash12(id + 41.0)) * belt;
  vec3 skin = vec3(0.085, 0.09, 0.10) * (0.35 + 0.9 * relief) * plates;
  skin = mix(skin, vec3(0.20, 0.19, 0.17), lines);
  skin = mix(skin, vec3(0.115, 0.12, 0.13) * mix(0.9, 0.45 + 1.1 * tall, seen_) * (1.0 - 0.75 * gap), belt);
  skin = mix(skin, vec3(0.018, 0.018, 0.02) * (1.0 + 2.0 * step(0.3, fract(lot.x * 6.0)) * seen_), radiator * (1.0 - gap));
  skin = mix(skin, vec3(0.19, 0.185, 0.175) * (0.75 + 0.25 * step(0.5, fract(v / 40.0))), beam);
  // The engines stand at the rims: their light falls off across the back as the square of the distance, and
  // rakes the plant beside them.
  float e = spine;
  vec3 fire = vec3(0.55, 0.75, 1.0) * uEngine.w * 25.0 / (1.0 + (e * e + edge * edge) / (45.0 * 45.0)) * mix(1.0, 0.6 + 0.8 * tall, belt * seen_);
  Seen o;
  o.light = skin * uEngine.w + skin * fire;
  // The back is near the cold of space, but for the radiators, which are as warm as the floor's ground.
  o.kelvin = mix(55.0 + 25.0 * saturate(0.5 - 5.0 * high), 270.0, radiator * (1.0 - gap));
  o.toward = dot(vec3(cos(dth), sin(dth), 0.0) * uSpin.x * uRing.x - uCraftVel, -rd);
  return o;
}

void main() {
  vec2 uv = ((gl_FragCoord.xy + uJitter) * 2.0 - uRes) / uRes.y;
  vec3 rdSky = normalize(uCam * vec3(uv * uTanFov, 1.0));
  // The sky's derivatives are taken here, before anything branches.
  vec3 cu = cubeUv(rdSky);
  vec2 jx = dFdx(cu.xy);
  vec2 jy = dFdy(cu.xy);
  float solid = length(cross(dFdx(rdSky), dFdy(rdSky)));
  vec3 rd = rdSky * uLevel;   // into the craft's level frame

  float rho = uCraft.x, zc = uCraft.y;
  float tHit = FAR;
  int what = 0;       // 1 the star, 2 the floor, 3 a rim wall, 4 the ring's back, 5 a shade's lit face, 6 its dark face
  float cover = 1.0;  // how much of the pixel it fills, at an edge
  float dth = 0.0, across = 0.0;
  float back = 0.0;   // 1 where the ring's back is its outer face, not the outside of a wall

  // ---- the star, at the middle of everything
  vec3 star = vec3(0.0, rho, -zc);
  float starMu = 0.0;
  {
    float b = dot(star, rd);
    float d = b * b - dot(star, star) + uSun.x * uSun.x;
    if (d > 0.0 && b - sqrt(d) > 0.0) {
      tHit = b - sqrt(d);
      what = 1;
      starMu = sqrt(d) / uSun.x;
    }
  }

  // ---- the ring: its floor from inside, its back from outside
  {
    float t0, t1;
    if (cylinder(rd, uCraft.z, t0, t1)) {
      // The edge of the floor is softened over the pixel it falls in.
      float z0 = zc + t0 * rd.z, z1 = zc + t1 * rd.z;
      if (t0 > 0.0 && abs(z0) < uRing.y && t0 < tHit) { tHit = t0; what = 4; dth = round_(rd * t0); across = z0; back = 1.0; }
      else if (t1 > 0.0 && t1 < tHit) {
        float edge = (uRing.y - abs(z1)) / (t1 * uPixAngle) + 0.5;
        if (edge > 0.0) {
          tHit = t1;
          what = 2;
          cover = saturate(edge);
          vec3 p = rd * t1;
          dth = round_(p);
          across = z1;
        }
      }
    }
    // The rim walls: flat rings standing in from both edges of the floor.
    if (abs(rd.z) > 1e-9) {
      for (int k = 0; k < 2; k++) {
        float side = k == 0 ? uRing.y : -uRing.y;
        float t = (side - zc) / rd.z;
        if (t <= 0.0 || t >= tHit) continue;
        // How far in from the floor the place is: (R^2 - rho^2) / (R + rho), with rho^2 worked from the craft's.
        float fall = -(uCraft.z + t * t * dot(rd.xy, rd.xy) - 2.0 * t * rho * rd.y);
        float up = fall / (2.0 * uRing.x);
        if (up > 0.0 && up < uRing.z) {
          tHit = t;
          // From outside the ring it is its back that is seen.
          what = (zc - side) * side > 0.0 ? 4 : 3;
          cover = 1.0;
          dth = round_(rd * t);
          across = up;
        }
      }
    }
  }

  // ---- the shades: plates on a smaller ring, each as long as the gap to the next
  vec3 tint = vec3(1.0);
  {
    float t0, t1;
    if (cylinder(rd, uCraft.w, t0, t1)) {
      for (int k = 0; k < 2; k++) {
        float t = k == 0 ? t0 : t1;
        if (t <= 0.0 || t >= tHit) continue;
        if (abs(zc + t * rd.z) > uShade.y) continue;
        vec3 p = rd * t;
        float a = round_(p);
        float along = fract((a + uShade.w) * uShade.z / TAU);
        if (along > 0.5) continue;
        // Through a plate's thinning end, what is behind shows, coloured by the glass.
        float glass = 1.0 - smoothstep(0.0, FEATHER, min(along, 0.5 - along));
        if (glass > 0.03) { tint *= pow(vec3(glass), GLASS); continue; }
        tHit = t;
        // The side towards the star is the one the ray comes out through.
        vec2 out_ = vec2(p.x, p.y - rho);
        what = dot(out_, rd.xy) > 0.0 ? 5 : 6;
        cover = 1.0;
        dth = a;
      }
    }
  }

  // ---- what is seen there
  vec3 light = vec3(0.0);
  float kelvin = 3.0, toward = 0.0;
  if (what == 1) {
    // The star's disc: darker and redder towards its edge.
    light = blackbody(5772.0) * uSun.y * (0.4 + 0.6 * starMu) * vec3(1.0, 0.55 + 0.45 * starMu, 0.35 + 0.65 * starMu);
    kelvin = 5772.0;
    toward = dot(-uCraftVel, -rd);
  } else if (what == 2) {
    Seen f = floor_(rd, tHit, dth * uRing.x, across, dth);
    light = f.light;
    kelvin = f.kelvin;
    toward = f.toward;
  } else if (what == 3) {
    // A wall's inner face: bare rock, a thousand kilometres of it, lit along its length by a star that stands
    // in its own plane, and by the floor below.
    vec3 lit = daylight(dth + uShade.w);
    float grain = 0.5 + 0.5 * layer(dth * uRing.x, across * 40.0, tHit * uPixAngle, 44.0, 8, 15, 0.6) * 3.0;
    light = vec3(0.17, 0.15, 0.13) * (0.5 + 0.5 * grain) * (0.3 * lit + 0.004);
    // Far off it is seen through the whole depth of the air that lies against it, and takes the air's colour.
    light = mix(light, lit * vec3(0.62, 0.80, 1.0) * 0.75, smoothstep(30.0, 300.0, tHit));
    kelvin = 250.0;
    toward = dot(vec3(cos(dth), sin(dth), 0.0) * uSpin.x * uRing.x - uCraftVel, -rd);
  } else if (what == 4) {
    if (back > 0.5) {
      Seen b = back_(rd, tHit, dth * uRing.x, across, dth);
      light = b.light;
      kelvin = b.kelvin;
      toward = b.toward;
    } else {
      // The outside of a rim wall: the same skin, edge on.
      light = vec3(0.07) * uEngine.w;
      kelvin = 60.0;
      toward = dot(vec3(cos(dth), sin(dth), 0.0) * uSpin.x * uRing.x - uCraftVel, -rd);
    }
  } else if (what >= 5) {
    // A shade. Its lit face takes fourteen times the sunlight the floor does, and is black: even so it shows.
    // Its dark face has only the ring's light. Black at fourteen suns, a thin plate comes to some 640 K, and sheds
    // that heat from both faces alike: the dark one is as hot as the lit one.
    float nearer = uRing.x / uShade.x;
    light = what == 5 ? vec3(0.02, 0.02, 0.022) * nearer * nearer : vec3(0.0009, 0.0011, 0.0014);
    kelvin = 640.0;
    toward = dot(vec3(cos(dth), sin(dth), 0.0) * uSpin.y * uShade.x - uCraftVel, -rd);
  }

  // ---- the engines: a row along each rim, outside, each with a flame standing straight out from the star.
  // A flame is thin and gives its light in every direction, so it is found where the ray crosses the flat sheet
  // through the rim that the flames lie in.
  vec3 flames = vec3(0.0);
  if (abs(rd.z) > 1e-6) {
    for (int k = 0; k < 2; k++) {
      float side = k == 0 ? uRing.y + 6.0 : -uRing.y - 6.0;
      float t = (side - zc) / rd.z;
      if (t <= 0.0 || t >= tHit) continue;
      // How far out from the ring's back the place is: (rho^2 - R^2) / 2R.
      float out_ = (uCraft.z + t * t * dot(rd.xy, rd.xy) - 2.0 * t * rho * rd.y) / (2.0 * uRing.x);
      if (out_ < 0.0 || out_ > uEngine.z * 1.6) continue;
      float e = toEngine(round_(rd * t) * uRing.x);
      float wide = 7.0 + 0.05 * out_ + t * uPixAngle;
      float core = exp(-e * e / (wide * wide)) * exp(-out_ / (0.4 * uEngine.z)) * 7.0 / wide;
      flames += vec3(0.50, 0.72, 1.0) * core * abs(rd.z) * 0.3;
    }
  }

  // ---- the air, edge on. Along both rims the air stands against the black of space, lit from above: a line of
  // blue, white at its foot where the air is thick and deep blue where it thins out, as round the edge of the
  // Earth. True to scale it would be a hundredth of a pixel deep: the air is a hundred kilometres high and the
  // rims are hundreds of thousands away. It is drawn a few pixels deep, so that it can be seen.
  vec3 limb = vec3(0.0);
  if (abs(rd.z) > 1e-6) {
    for (int k = 0; k < 2; k++) {
      float side = k == 0 ? uRing.y : -uRing.y;
      float t = (side - zc) / rd.z;
      if (t <= 0.0 || t >= tHit) continue;
      // How far in from the floor the line of sight is, where it crosses over the rim.
      float up = -(uCraft.z + t * t * dot(rd.xy, rd.xy) - 2.0 * t * rho * rd.y) / (2.0 * uRing.x);
      if (up < uRing.z) continue;
      float deep = max(0.012, 5.0 * uPixAngle * t);
      float x = (up - uRing.z) / deep;
      if (x > 8.0) continue;
      vec3 day = daylight(round_(rd * t) + uShade.w);
      limb += day * mix(vec3(0.62, 0.80, 1.0), vec3(0.10, 0.26, 0.85), saturate(x * 0.5)) * exp(-0.8 * x) * 0.75;
    }
  }

  vec3 col;
  float clear = what == 0 ? 1.0 : 1.0 - cover;
  if (uView == 0) {
    col = (light * cover + limb * clear + flames * uEngine.w * 30.0) * tint;
    // No lens brings a point to a point: round the star it leaves a skirt of light, falling off as the cube of
    // the angle. Less of it when a shade stands across the star.
    vec3 to = normalize(star);
    float off = length(cross(to, rd)) / uPixAngle;
    float disc = uSun.x / length(star) / uPixAngle;
    col += blackbody(5772.0) * uSun.y * uSun.z * disc * disc * 0.02 / pow(1.0 + off * off / (4.0 + disc * disc), 1.5);
    col *= uGain;
  } else if (uView == 3) {
    // X-rays: nothing here gives any but the star's thin hot air, brightest just off its edge.
    vec3 to = normalize(star);
    float off = length(cross(to, rd)) * length(star) / uSun.x;
    col = vec3(0.2, 0.9, 1.0) * (what == 1 ? 0.35 : what == 0 ? 0.9 * exp(-(off - 1.0) / 0.25) * step(1.0, off) : 0.0);
    clear = what == 0 ? 1.0 : 0.0;
  } else {
    float bright = dot(light, vec3(0.3333)) * 3.0;
    col = (uView == 1 ? shiftMap(toward, what == 1 ? 1.0 : bright) : heatMap(kelvin)) * (what == 0 ? 0.0 : cover);
  }

  // ---- the sky, where nothing is in the way
  if (clear > 0.0) {
    vec3 stars = uSkyGain * sky(rdSky, cu, jx, jy, solid, 0.0);
    // The maps are measurements: the sky is only there to place them.
    if (uView != 0) stars = vec3(dot(stars, vec3(0.3333))) * (uView == 3 ? 0.08 : 0.3);
    col += stars * clear * (uView == 0 ? tint : vec3(1.0));
  }
  fragColor = vec4(clamp(col, 0.0, 4000.0), 0.0);
}
