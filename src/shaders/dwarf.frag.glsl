// A third subject: a white dwarf taking gas from a red dwarf that goes round it.
// World units: the two stars' distance apart = 1. The picture's axes are fixed to the sky, with the point the
// pair turns about at the origin and the axis it turns about along y. Everything is worked in the pair's own
// frame, which turns with it: the white dwarf at the origin there, the red star at (1, 0, 0).
// Space here is as good as flat: the white dwarf bends light by a thousandth of a degree.
#include "lib/common.glsl"

uniform vec2 uRes;
uniform float uFrame;
uniform vec3 uCamPos;
uniform mat3 uCam;        // columns: right, up, forward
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
uniform vec2 uPair;       // cos, sin of how far the pair has turned
uniform float uMu;        // the red star's share of the pair's mass
uniform float uL1;        // where, along the line between them, neither star pulls harder
uniform float uPhi;       // the potential there: the red star's surface is where the potential has this value
uniform float uG0;        // gravity at the red star's pole
uniform vec3 uDisk;       // the disk's inner and outer edges, and how thick it is to light, looking straight down through it
uniform vec2 uDiskT;      // its temperature at the inner edge, in kelvin, and the power of the radius it falls off as
uniform float uWd;        // the white dwarf's radius
uniform vec3 uKelvin;     // temperatures: the white dwarf, the red star, the spot where the stream strikes the disk
uniform float uIrr;       // the fourth power of the temperature the white dwarf's light alone would raise a surface facing it to, at one separation
uniform vec3 uStream[STREAM_POINTS];  // the stream of gas from the red star to the disk, in the pair's frame
uniform float uRing[RING_COUNT];      // how far each ring of the disk has turned
uniform float uRingStep;  // each ring is wider than the one inside it by exp of this
uniform vec2 uFlicker;    // how bright the spot and the inner disk are just now, against their usual
uniform float uSpeedC;    // the pair's unit of speed, against light's
uniform float uGain;      // the exposure: what a surface at 9000 K comes out as
uniform float uThick;     // the disk's half-thickness against its radius, at the rim
uniform float uClock;     // seconds, wrapped: for what drifts
uniform sampler2D uFlow;  // where the gas lies and where it is struck, over the pair's plane: from a run of particles (tools/bake-flow.mjs)
uniform vec3 uFlowBox;    // the corner of the square that map covers (x, z), and its width

out vec4 fragColor;

#include "lib/sky.glsl"

const vec3 DONOR = vec3(1.0, 0.0, 0.0);
const float FAR = 1e9;

// The pair's field of gravity as felt by something turning with it (Roche's potential), and its slope.
float roche(vec3 p) {
  return -(1.0 - uMu) / length(p) - uMu / length(p - DONOR) - 0.5 * ((p.x - uMu) * (p.x - uMu) + p.z * p.z);
}
vec3 rocheGrad(vec3 p) {
  float r1 = length(p), r2 = length(p - DONOR);
  return (1.0 - uMu) * p / (r1 * r1 * r1) + uMu * (p - DONOR) / (r2 * r2 * r2) - vec3(p.x - uMu, 0.0, p.z);
}

// What a body at a given temperature gives the eye, against one at 9000 K: Planck's law at 550 nm for how
// bright, and the colour such a body has. The whole scene is lit by nothing else: every surface here shines.
float planck(float kelvin) { return 17.3 / (exp(26160.0 / max(kelvin, 600.0)) - 1.0); }
vec3 shine(float kelvin) { return blackbody(kelvin) * planck(kelvin); }

// The disk between outbursts: cool, nearly as warm at its rim as at its middle, and thin enough to see
// through (eclipse maps of such disks: Baptista 2004; Ribeiro and others 2007). It is a layer of gas, densest
// in its own plane, a little thicker in proportion towards its rim.
float diskHalf(float r) { return uThick * r * pow(r / uDisk.y, 0.125); }
float diskKelvin(float r) { return uDiskT.x * pow(r / uDisk.x, uDiskT.y); }

// The thermal imager's colours for a temperature, 2500 K to 8000 K.
vec3 heatMap(float kelvin) {
  float t = saturate((kelvin - 2500.0) / 5500.0);
  vec3 c = t < 0.35 ? mix(vec3(0.05, 0.0, 0.25), vec3(0.60, 0.05, 0.50), t / 0.35)
         : t < 0.65 ? mix(vec3(0.60, 0.05, 0.50), vec3(0.95, 0.45, 0.10), (t - 0.35) / 0.30)
         : t < 0.90 ? mix(vec3(0.95, 0.45, 0.10), vec3(1.0, 0.90, 0.40), (t - 0.65) / 0.25)
                    : mix(vec3(1.0, 0.90, 0.40), vec3(1.0), (t - 0.90) / 0.10);
  return c * (0.45 + 0.55 * t);
}

// The line-shift map's colours: grey at rest, blue coming towards the craft, red going away. `toward`: speed
// along the line of sight, in the pair's unit. Full colour at six thousandths of the speed of light.
vec3 shiftMap(float toward, float bright) {
  float s = clamp(toward * uSpeedC / 0.006, -1.0, 1.0);
  vec3 c = mix(vec3(0.40, 0.39, 0.38), s < 0.0 ? vec3(0.90, 0.14, 0.07) : vec3(0.08, 0.33, 1.0), abs(s));
  return c * (0.18 + 0.82 * pow(saturate(bright), 0.3));
}

// How the disk's gas is mottled at (r, angle), about zero. Each ring turns whole at its own rate, so the pattern
// is carried round without being wound up, and two neighbouring rings are mixed so that no ring shows an edge.
// The pattern itself is long along the flow and fine across it, as sheared gas is: broad patches, and over them
// thin streaks that run many times further round than they are wide.
float mottle(float r, float angle) {
  float lr = log(r / uDisk.x);
  float f = lr / uRingStep - 0.5;
  float i0 = clamp(floor(f), 0.0, float(RING_COUNT - 1));
  float i1 = min(i0 + 1.0, float(RING_COUNT - 1));
  float w = smoothstep(0.0, 1.0, saturate(f - i0));
  vec2 n = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    float i = k == 0 ? i0 : i1;
    // Gas goes round the white dwarf the way the pair turns: towards -z from +x.
    // The outer gas falls behind the inner, so whatever is in it is drawn out into arms that trail.
    float a = angle + uRing[int(i)] - 3.0 * lr;
    vec2 round_ = vec2(cos(a), sin(a));
    float patches = fbm(vec3(round_ * 1.6, lr * 1.6 + i * 0.37), 3);
    float streaks = fbm(vec3(round_ * 4.0, lr * 9.0), 4);
    float fine = fbm(vec3(vec2(cos(3.0 * a), sin(3.0 * a)) * 3.0, lr * 30.0 + 9.0), 3);
    n[k] = 0.7 * patches + 0.5 * streaks + 0.2 * fine;
  }
  return mix(n.x, n.y, w);
}

// What the run of particles found at a place in the pair's plane: how much gas stands over it, against the
// most anywhere, and how hard it is being struck, against the hardest anywhere.
// The run stops short of the white dwarf: within that, the gas is taken to go on in as it was.
vec2 flow(vec2 at) {
  float r = length(at);
  at *= max(1.0, 0.075 / max(r, 1e-4));
  vec2 uv = (at - uFlowBox.xy) / uFlowBox.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(0.0);
  vec2 f = texture(uFlow, uv).rg;
  return vec2(pow(10.0, (f.r - 1.0) * 3.0) * smoothstep(0.0, 0.06, f.r), f.g * f.g);
}

// How high the gas stands, the half: the disk's own height within its rim, and outside it the stream's.
float gasHalf(float r) {
  // The stream leaves the red star as wide as the gap it leaves by, and narrows as it falls and gathers speed.
  float fallen = saturate((uL1 - r) / (uL1 - uDisk.y));
  return mix(mix(0.05, 0.007, sqrt(fallen)), diskHalf(min(r, uDisk.y)), smoothstep(uDisk.y * 1.15, uDisk.y * 0.95, r));
}

// How fast the potential climbs away from the line between the stars, at the point between them: what holds
// the gas that leaves there to that line.
float lift() { return (1.0 - uMu) / (uL1 * uL1 * uL1) + uMu / pow(1.0 - uL1, 3.0); }
// How far aside the pair's turning has carried the gas that left there, by the time it has fallen `s` towards
// the white dwarf: fitted to the path worked out in scene/dwarf.ts.
float aside(float s) { return -0.39 * s * s / (s + 0.03); }
// The red star's body, and the neck of it that goes through the gap towards the white dwarf: below zero inside,
// and above it by as much potential as the place stands over the surface. The star fills its space and a little
// more, so its surface is not quite the one that closes to a point between the stars: it stays open there, a
// throat, and the body goes on through it as a horn that narrows as the gas in it gathers speed.
const float OVER = 0.02;   // how far over, in potential, at the throat
float body(vec3 q) {
  float s = uL1 - q.x;
  if (s < 0.0) {
    float near = smoothstep(0.3, 0.0, -s);
    return roche(q) - uPhi - OVER * near * near;
  }
  float hold = lift();
  float side = q.z - aside(s);
  return 0.5 * (hold * q.y * q.y + (hold - 1.0) * side * side) - OVER * exp(-s / 0.1) * smoothstep(0.17, 0.02, s);
}
// The grain of gas that is being drawn out towards the white dwarf: long threads along the way it goes, which go
// with it. `side`: how far it is from the middle of the flow, across.
float threads(float along, float up, float side) {
  return fbm(vec3(along * 4.0 + uClock * 0.04, up * 30.0, side * 30.0), 4)
       + 0.6 * fbm(vec3(along * 9.0 + uClock * 0.07, up * 80.0, side * 80.0), 3);
}
// The red star's own light, from gas of its kind at a given temperature: a glowing body's, less the green and
// blue that titanium oxide in its air takes out.
vec3 starShine(float kelvin) { return shine(kelvin) * vec3(1.0, 0.66, 0.38) * 1.3; }

void main() {
  vec2 uv = ((gl_FragCoord.xy + uJitter) * 2.0 - uRes) / uRes.y;
  vec3 rdSky = normalize(uCam * vec3(uv * uTanFov, 1.0));
  // The sky's derivatives are taken here, before anything branches.
  vec3 cu = cubeUv(rdSky);
  vec2 jx = dFdx(cu.xy);
  vec2 jy = dFdy(cu.xy);
  float solid = length(cross(dFdx(rdSky), dFdy(rdSky)));

  // Into the pair's frame: turned back by as much as the pair has turned, and moved so the white dwarf is at the origin.
  mat3 toPair = mat3(uPair.x, 0.0, uPair.y, 0.0, 1.0, 0.0, -uPair.y, 0.0, uPair.x);
  vec3 ro = toPair * uCamPos + vec3(uMu, 0.0, 0.0);
  vec3 rd = toPair * rdSky;

  // ---- the two stars: what the ray strikes first, if either
  float tHit = FAR;
  int what = 0;      // 1 the white dwarf, 4 the red star
  vec3 airCol = vec3(0.0);   // what the red star's air gives off along the ray
  float airThrough = 1.0;    // and how much of what is behind it that air lets through
  vec3 p = vec3(0.0);
  vec3 n = vec3(0.0);
  {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - uWd * uWd;
    float d = b * b - c;
    if (d > 0.0 && -b - sqrt(d) > 0.0) {
      tHit = -b - sqrt(d);
      what = 1;
      p = ro + rd * tHit;
      n = p / uWd;
    }
  }
  // The red star fills the space the pair's gravity leaves it, so its surface is a surface of equal potential,
  // drawn out to a point towards the white dwarf. Found by stepping across the ball that holds it, and what
  // has come away from it.
  {
    vec3 oc = ro - DONOR;
    float b = dot(oc, rd);
    float c = dot(oc, oc) - 0.75 * 0.75;
    float d = b * b - c;
    if (d > 0.0) {
      const int STAR_STEPS = 96;
      const float AIR = 0.006;   // the height of the star's air, as a step of potential
      float t0 = max(-b - sqrt(d), 0.0);
      float t1 = min(-b + sqrt(d), tHit);
      float dt = (t1 - t0) / float(STAR_STEPS);
      t0 -= dt * ign(gl_FragCoord.xy, uFrame + 7.0);
      float last = t0;
      for (int i = 1; i <= STAR_STEPS && dt > 0.0; i++) {
        float t = t0 + dt * float(i);
        vec3 q = ro + rd * t;
        float over = body(q);
        float s = uL1 - q.x;
        if (over < 0.0) {
          // Between `last` and `t` the ray went in: close on the place by halving.
          float lo = last, hi = t;
          for (int k = 0; k < 9; k++) {
            float mid = 0.5 * (lo + hi);
            if (body(ro + rd * mid) < 0.0) hi = mid; else lo = mid;
          }
          tHit = hi;
          what = 4;
          p = ro + rd * hi;
          const vec2 h = vec2(0.002, 0.0);
          n = normalize(vec3(body(p + h.xyy), body(p + h.yxy), body(p + h.yyx)) - body(p));
          break;
        }
        // A star has no hard edge. Above the surface its air thins out as fast as the pull is strong; and
        // towards the white dwarf, where the pull falls to nothing, it hardly thins at all. Past the gap nothing
        // holds it: it falls away, drawn thinner as it goes, and that is the stream.
        float side = s > 0.0 ? q.z - aside(s) : q.z;
        float near = smoothstep(0.3, 0.0, -s);
        float e = s > 0.0 ? exp(-over / (AIR * (0.12 + 0.88 * exp(-s / 0.11)))) * exp(-s / 0.2)
                          : exp(-over / (AIR * mix(0.25, 1.0, near * near))) * smoothstep(0.26, 0.05, -s);
        if (e > 0.003) {
          // Drawn out along the way it is going, in threads, and the threads go with it.
          float drawn = threads(q.x, q.y, side);
          e *= exp(1.8 * drawn);
          // It is the top of the star's air, and glows as the star's edge does, where one sees no deeper than
          // this: cooler than its face, and a little hotter in the threads. Once it has left it is all there is.
          vec3 glow = starShine(uKelvin.y * (mix(0.85, 0.95, smoothstep(0.03, 0.2, s)) + 0.14 * drawn));
          float stop = 1.0 - exp(-e * mix(70.0, 300.0, smoothstep(-0.12, 0.04, s)) * dt);
          airCol += airThrough * stop * glow;
          airThrough *= 1.0 - stop;
        }
        last = t;
      }
      // Where the ray comes through it without being stopped, the gas is too thin to glow as a surface does:
      // it gives little but the lines of hydrogen, which are red and, fainter, blue-green.
      float stopped = 1.0 - airThrough;
      airCol = mix(vec3(1.0, 0.2, 0.3) * 0.5 * planck(uKelvin.y) * stopped, airCol, smoothstep(0.15, 0.75, stopped));
    }
  }

  // ---- what that star gives off there
  vec3 solidCol = vec3(0.0);
  float solidK = 0.0;
  float solidToward = 0.0;
  float mu = abs(dot(n, rd));
  // Everything turns with the pair about the axis through (uMu, 0, 0): a place's own speed is y × (p - that).
  vec3 wdSpeed = vec3(0.0, 0.0, uMu);
  if (what == 1) {
    // The white dwarf, and round its middle the belt where the disk's gas is braked from its orbit to the star's
    // slow turning: the only thing here that shines in X-rays.
    float belt = exp(-pow(p.y / (0.3 * uWd), 2.0));
    solidK = uKelvin.x * (1.0 + 0.08 * belt);
    solidCol = shine(solidK) * (0.55 + 0.45 * mu);
    solidToward = dot(wdSpeed, -rd);
    if (uView == 3) solidCol = vec3(0.2, 0.9, 1.0) * (0.25 + 6.0 * belt * uFlicker.y);
  } else if (what == 4) {
    // The red star. A little cooler where its gravity is weaker (its skin boils, which evens it out). Its skin is
    // fixed to it and it keeps one face to the white dwarf, so what is on it stays where it is.
    float g = length(rocheGrad(p)) + uG0 * smoothstep(0.1, -0.05, p.x - uL1);
    vec3 out_ = p - DONOR;
    vec3 skin = out_ * 9.0;
    // Towards the white dwarf the skin is on its way out: whatever is on it is drawn along, long and thin.
    // Its cells and spots give way to the threads of gas on the move.
    float going = smoothstep(0.42, 0.0, p.x - uL1);
    skin.x *= mix(1.0, 0.25, going * going);
    float drawn = threads(p.x, p.y, p.x < uL1 ? p.z - aside(uL1 - p.x) : p.z);
    // A star turning this fast is spotted, and more so towards its poles (Roche tomography of such stars:
    // Watson and others 2006). The spots come in groups, where the star's field breaks through its skin: each
    // a small dark core in a paler surround.
    float lat = abs(out_.y) / length(out_);
    float group = fbm(skin * 0.7 + 7.0, 3) + 0.22 * smoothstep(0.45, 0.95, lat);
    float field = fbm(skin * 5.0 + 3.0, 4) + 0.9 * group - 0.28;
    float dark = smoothstep(0.16, 0.34, field);
    float core = smoothstep(0.3, 0.42, field);
    // Round the groups, brighter ground. And everywhere the boiling of the skin: hot gas wells up in the
    // middle of each cell and sinks, cooler, in the lanes between. The cells are drawn far larger than a real
    // star's, which no picture this size could show.
    float bright = smoothstep(0.0, 0.14, field) * (1.0 - dark);
    vec3 cell = skin * 9.0 + 1.5 * vec3(fbm(skin * 4.0, 2), fbm(skin * 4.0 + 5.0, 2), fbm(skin * 4.0 + 9.0, 2));
    float lanes = smoothstep(0.0, 0.3, abs(gnoise(cell))) * smoothstep(0.0, 0.3, abs(gnoise(cell * 0.53 + 4.0)));
    float boil = (lanes - 0.6) * smoothstep(0.12, 0.55, mu);
    float broad = fbm(skin * 1.8 + 11.0, 3);
    solidK = uKelvin.y * pow(max(g / uG0, 0.02), 0.08)
           * (1.0 + (-0.035 * dark - 0.05 * core + 0.02 * bright + 0.03 * boil) * (1.0 - going * going) + 0.03 * broad + 0.2 * drawn * going);
    // The face it turns to the white dwarf is warmed a little by the white dwarf's light, except in the band the
    // disk's rim keeps in shadow. Between outbursts it is a matter of a few per cent.
    float d2 = dot(p, p);
    float facing = max(dot(n, -p / sqrt(d2)), 0.0);
    float lit = smoothstep(0.03, 0.08, abs(p.y) / sqrt(d2));
    solidK = pow(pow(solidK, 4.0) + uIrr * facing * lit / d2, 0.25);
    // Looking straight down one sees deep, to hotter gas; looking across the edge, only the cool top. So the
    // edge is both darker and redder (the grey atmosphere's rule: the fourth power of the temperature seen goes
    // as the cosine of the slant plus two thirds).
    float seen = solidK * pow(0.75 * (mu + 0.6667), 0.25);
    // A star this cool is redder than a glowing body of its temperature: titanium oxide in its air takes the
    // green and blue out of its light.
    solidCol = starShine(seen);
    solidToward = dot(vec3(p.z, 0.0, -(p.x - uMu)), -rd);
    if (uView == 3) solidCol = vec3(0.0);
  }

  // ---- the disk: a thin layer of glowing gas, stepped through from its near side to its far side, or to the
  // star behind it. Where it is thin the star, or the sky, shows through.
  vec3 gasCol = vec3(0.0);
  float through = 1.0;      // how much of what is behind still gets through
  float gasK = 0.0, gasToward = 0.0, gasWeight = 0.0;
  {
    // The stretch of the ray inside the disk: within its rim, and within a few of its thicknesses of its plane.
    // The layer is far thinner near the white dwarf than at the rim, so "a few thicknesses" is taken where the
    // ray goes through the plane: that keeps the steps as fine as the layer is there.
    float cross_ = abs(rd.y) > 1e-6 ? -ro.y / rd.y : 0.0;
    float reach = 3.0 * gasHalf(max(length((ro + rd * cross_).xz), uDisk.x * 3.0)) * 2.4;
    float a = dot(rd.xz, rd.xz);
    float b = dot(ro.xz, rd.xz);
    float c = dot(ro.xz, ro.xz) - 0.64 * 0.64;
    float d = b * b - a * c;
    float t0 = 0.0, t1 = -1.0;
    if (d > 0.0 && a > 1e-9) {
      t0 = (-b - sqrt(d)) / a;
      t1 = (-b + sqrt(d)) / a;
      if (abs(rd.y) > 1e-6) {
        float ya = (reach - ro.y) / rd.y, yb = (-reach - ro.y) / rd.y;
        t0 = max(t0, min(ya, yb));
        t1 = min(t1, max(ya, yb));
      } else if (abs(ro.y) > reach) {
        t1 = -1.0;
      }
      t0 = max(t0, 0.0);
      t1 = min(t1, tHit);
    }
    if (t1 > t0) {
      const int STEPS = 36;
      float dt = (t1 - t0) / float(STEPS);
      float start = ign(gl_FragCoord.xy, uFrame);
      for (int i = 0; i < STEPS; i++) {
        vec3 q = ro + rd * (t0 + dt * (float(i) + start));
        float r = length(q.xz);
        if (r < uDisk.x * 1.05) continue;
        vec2 f = flow(q.xz);
        if (f.x <= 0.0) continue;
        // Where it is struck it is heated, and it stands higher: struck gas has nowhere to go but up.
        float heat = 0.42 * pow(smoothstep(0.08, 1.0, f.y), 2.0);
        float inDisk = smoothstep(uDisk.y * 1.15, uDisk.y * 0.95, r);
        float half_ = gasHalf(r) * (1.0 + 0.2 * heat * inDisk);
        float up = q.y / half_;
        if (abs(up) > 3.0) continue;
        // The run of particles gives where the gas is, not its grain. In the disk that is the stirring of gas that
        // shears, clumped the way a log-normal is, a few dense threads in a thin haze; in the stream, clots
        // carried down its length.
        float m = inDisk > 0.0 ? mottle(min(r, uDisk.y), atan(q.z, q.x)) : 0.0;
        float clots = fbm(vec3(q.xz * 26.0 + vec2(uClock * 0.05, 0.0), q.y * 40.0), 3);
        float grain = exp(mix(1.1 * clots, 1.7 * m - 0.25, inDisk));
        // The stream is far narrower than the map can hold, and so far denser than it shows.
        float dense = uDisk.z * 1.5 * f.x * grain * (1.0 + 1.0 * heat) * mix(7.0, 1.0, inDisk) * smoothstep(uDisk.x, uDisk.x * 2.5, r) / (half_ * 1.7725) * exp(-up * up);
        float stop = 1.0 - exp(-max(dense, 0.0) * dt);
        float cool = diskKelvin(clamp(r, uDisk.x, uDisk.y));
        float kelvin = mix(cool * (1.0 + 0.05 * m), uKelvin.z, heat);
        // Thin gas gives off little but the lines of hydrogen, which are red and, fainter, blue-green: rose,
        // together. Where it is gathered thick enough to be opaque to itself it glows with the colour of its heat.
        float thick = saturate(dense * half_ * 1.2);
        vec3 glow = shine(kelvin) * mix(uFlicker.y, uFlicker.x, heat) * mix(0.35, 1.3, max(thick, heat))
                  + vec3(1.0, 0.2, 0.3) * 0.5 * planck(cool) * (1.0 - thick) * (1.0 - heat);
        // The stream is the red star's gas still: it leaves glowing as the star does, and only as it thins and
        // falls does it come to look like the disk's.
        float fresh = (1.0 - inDisk) * smoothstep(0.34, 0.06, uL1 - q.x) * (1.0 - heat);
        glow = mix(glow, mix(vec3(1.0, 0.2, 0.3) * 0.5 * planck(uKelvin.y), starShine(uKelvin.y * 0.95), max(thick, 0.35)), fresh);
        kelvin = mix(kelvin, uKelvin.y, fresh);
        // And past where it strikes, the rim carries it on round, still the red star's colour, until it is mixed in.
        vec3 spot = uStream[STREAM_POINTS - 1];
        float downstream = mod(atan(spot.z, spot.x) - atan(q.z, q.x) + 0.25, 6.2832);
        float carried = inDisk * (1.0 - heat) * exp(-downstream / 2.4) * smoothstep(0.0, 0.25, downstream) * smoothstep(0.35, 0.85, r / uDisk.y);
        vec3 hue = blackbody(uKelvin.y) * vec3(1.0, 0.66, 0.38);
        glow = mix(glow, hue * dot(glow, vec3(1.0)) / dot(hue, vec3(1.0)), carried);
        float w = through * stop;
        gasCol += w * glow;
        gasK += w * kelvin;
        gasToward += w * dot(wdSpeed + sqrt((1.0 - uMu) / r) * vec3(q.z, 0.0, -q.x) / r, -rd);
        gasWeight += w;
        through *= 1.0 - stop;
        if (through < 0.01) break;
      }
    }
  }

  // ---- put together: the gas in front, and through it the star or the sky
  // The red star's air stands between the two: behind the disk's gas, before the star.
  gasCol += through * airCol;
  {
    float w = through * (1.0 - airThrough);
    gasK += w * uKelvin.y;
    gasToward += w * dot(vec3(0.0, 0.0, -(uL1 - uMu)), -rd);
    gasWeight += w;
  }
  through *= airThrough;
  vec3 col;
  float seenGas = 1.0 - through;
  float kelvin = seenGas > 0.5 || what == 0 ? gasK / max(gasWeight, 1e-5) : solidK;
  float toward = seenGas > 0.5 || what == 0 ? gasToward / max(gasWeight, 1e-5) : solidToward;
  if (uView == 0) {
    col = gasCol + through * solidCol;
  } else if (uView == 3) {
    // X-rays go through gas this thin.
    col = solidCol;
  } else {
    float shown = what == 0 ? seenGas : 1.0;
    float bright = dot(gasCol + through * solidCol, vec3(0.3333)) * 8.0;
    col = (uView == 1 ? shiftMap(toward, bright) : heatMap(kelvin) * (0.5 + 0.5 * (what != 0 && seenGas < 0.5 ? mu : 1.0))) * shown;
  }
  float clear = what == 0 ? through : 0.0;

  if (uView == 0) {
    // No lens brings a point to a point: round anything very bright it leaves a faint skirt of light, falling
    // off as the cube of the angle. The white dwarf has one, and the spot a lesser one, unless the red star
    // stands in front.
    for (int k = 0; k < 2; k++) {
      vec3 at = k == 0 ? vec3(0.0) : uStream[STREAM_POINTS - 1];
      vec3 to = at - ro;
      float far_ = length(to);
      to /= far_;
      vec3 oc = ro - DONOR;
      float bq = dot(oc, to), dq = bq * bq - dot(oc, oc) + 0.3 * 0.3;
      float hid = dq > 0.0 && -bq - sqrt(dq) > 0.0 && -bq - sqrt(dq) < far_ ? smoothstep(0.0, 0.004, 0.3 * 0.3 - dq) : 1.0;
      float off = length(cross(to, rd)) / uPixAngle;
      float power = k == 0 ? planck(uKelvin.x) * uWd * uWd : planck(uKelvin.z) * 0.002 * 0.002 * uFlicker.x;
      vec3 tint = k == 0 ? blackbody(uKelvin.x) : blackbody(uKelvin.z);
      col += tint * power / (far_ * far_ * uPixAngle * uPixAngle) * hid * 0.12 / pow(1.0 + off * off / 4.0, 1.5);
    }
    // The white dwarf is a thousand times brighter, area for area, than the red star. The picture is stretched
    // the way survey pictures of the sky are (Lupton and others 2004): by the inverse hyperbolic sine of the
    // brightness, which is even-handed for what is faint and gentle with what is bright, and keeps every colour.
    float light = max(col.r, max(col.g, col.b));
    col *= uGain * (asinh(light / 0.03) / max(light, 1e-6) * 0.03 + 0.06);
  }

  // ---- the sky, where nothing is in the way, and dimly through the gas
  if (clear > 0.0) {
    vec3 stars = uSkyGain * sky(rdSky, cu, jx, jy, solid, 0.0);
    // The maps are measurements: the sky is only there to place them.
    if (uView != 0) stars = vec3(dot(stars, vec3(0.3333))) * (uView == 3 ? 0.08 : 0.3);
    col += stars * clear;
  }
  fragColor = vec4(clamp(col, 0.0, 4000.0), 0.0);
}
