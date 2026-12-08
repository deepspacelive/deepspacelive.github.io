// A second subject: a slow, strongly magnetised pulsar, seen through a long lens.
// World units: the star's Schwarzschild radius = 1 (about 4 km), the star at the origin, its spin axis along y.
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
uniform vec2 uSkyTurn;
uniform float uNebula;
uniform float uStars;
uniform float uSkyGain;
uniform vec2 uJitter;
uniform int uView;        // which instrument's picture: 0 imager, 1 polarimeter, 2 radio array, 3 X-ray monitor
uniform mat3 uMag;        // the star's magnetic frame, turning with it: columns are two axes across the field's axis, then the axis itself
uniform float uFieldGlow; // the magnetosphere drawn in, as a diagram: it gives off no visible light, so the imager's own picture has none
uniform int uTurn;        // how many turns the star has made, as the craft sees it
uniform float uPhase;     // and how far through this one it is, 0..1
uniform float uPulseWidth; // how long a beam takes to cross the craft, as a share of a turn (one standard deviation)
uniform float uBeam;      // likewise the beams: radio, and seen only by whoever they sweep across
uniform float uDepth;     // > 0: the telescope's view. Its rays are parallel, as from very far off, and start this far ahead of the eye's plane
uniform float uBlur;      // how far the telescope's mirror smears a point, in pixels (one standard deviation)
uniform float uFar;       // > 0: the view through an ordinary lens from the craft's true distance, where the star is a point this bright

out vec4 fragColor;

#include "lib/sky.glsl"

// The star is 12 km across its radius and weighs 1.4 suns: 2.9 of its own Schwarzschild radii.
// That is outside the photon sphere (1.5), so there is no ring of light and no shadow, only a
// surface: but gravity bends its light enough that more than half of it shows at once.
const float STAR_R = 2.9;
const float FIELD_OUT = 22.0;   // the glow is followed this far out
const float POL_FREE = 20.0;    // seven star-radii: where visible light's polarisation comes free of the field (an estimate)
const float OPEN_L = 34.0;      // field lines reaching further than this do not close: they carry the beams

// What one point of the magnetosphere gives off: field lines traced by the plasma caught on them, and the two beams.
vec3 fieldGlow(vec3 p, float r) {
  vec3 q = p * uMag;              // into the magnetic frame
  float mu = q.z / r;
  float s2 = max(1.0 - mu * mu, 1e-4);
  float L = r / s2;               // how far out this point's field line reaches at its widest
  float fade = smoothstep(FIELD_OUT, FIELD_OUT * 0.6, r);
  vec3 c = vec3(0.0);

  if (uFieldGlow > 0.0 && L < OPEN_L) {
    // Closed lines. A dipole's lines are all one shape, so they are laid out evenly in log(L),
    // and evenly round the axis: bundles, each a tube that narrows towards the poles as the field does.
    float u = log(L / STAR_R) / 0.95;
    float shell = fract(u) - 0.5;
    float az = atan(q.y, q.x);   // the same meridians on every shell: the lines nest, as a dipole's do
    float tube = exp(-shell * shell / 0.0016) * pow(0.5 + 0.5 * cos(6.0 * az), 60.0);
    // And a thin haze between them, densest low down.
    float haze = 0.05 * s2;
    float fall = pow(STAR_R / r, 2.6) * smoothstep(OPEN_L, OPEN_L * 0.5, L);
    c += vec3(0.42, 0.50, 1.0) * (tube + haze) * fall * uFieldGlow;
  }
  if (uBeam > 0.0) {
    // Open lines over each pole: a cone that widens as the square root of the height.
    float open = smoothstep(OPEN_L * 0.8, OPEN_L * 2.2, L);
    float core = smoothstep(OPEN_L * 3.0, OPEN_L * 14.0, L);
    c += mix(vec3(0.30, 0.42, 1.0), vec3(0.75, 0.85, 1.0), core) * open * (0.35 + 0.65 * core) * pow(STAR_R / r, 1.15) * uBeam;
  }
  return c * fade;
}

// The surface. It is near a hundred thousand kelvin, so its light peaks in the far ultraviolet and the visible
// band catches only the long tail of that spectrum. Two things follow for the imager. The colour
// is nearly the same everywhere: the blue-white every very hot body tends to. And brightness rises
// little faster than temperature, not with its fourth power. Both are worked by Planck's law in
// three bands, since the belt is cool enough to fall a little short of that tail's simple rule.
// Nothing else shows. The atmosphere is centimetres deep and the crust's hills millimetres
// high: at this range the star is a smooth ball. Its spin is far too slow to flatten it or to
// shift its colour, and gravity's reddening (a quarter) dims this tail without tinting it.
//
// What does vary is heat, and the field decides it. Heat climbs through the crust along the
// field and hardly across it (Greenstein and Hartke, 1983): where the field stands upright, at
// the magnetic poles, the surface is warm; where it lies flat, round the magnetic equator, a
// dark belt. The other instruments read the same surface for the field itself.
vec3 surface(vec3 h, vec3 v, vec3 rd, vec3 hv, vec3 plP, vec3 plV) {
  vec3 n = h / STAR_R;
  vec3 q = n * uMag;
  float mu = q.z;
  float up2 = 4.0 * mu * mu / (1.0 + 3.0 * mu * mu);   // how upright the field stands here, squared
  float T = pow(up2 + 0.006 * (1.0 - up2), 0.25);      // 1 at the poles, 0.28 on the belt
  // The field near the crust is not a clean dipole: regions a little warmer and cooler.
  T *= 1.0 + 0.06 * fbm(q * 2.3 + 4.0, 3);
  // The polar caps proper, where the beams' currents come down, are forty metres across on a
  // star that turns this slowly: far smaller than a pixel. Each is spread over the pixel it falls in.
  float foot = uPixAngle * length(uCamPos) / STAR_R;
  float w2 = 1.1e-5 + 0.64 * foot * foot;
  float cap = (1.1e-5 / w2) * exp(-(q.x * q.x + q.y * q.y) / w2);
  // A hot atmosphere sends more of its light straight up than sideways.
  vec3 vh = normalize(v);
  float limb = 0.35 + 0.65 * pow(saturate(dot(n, -vh)), 0.7);

  if (uView == 1) {
    // Polarimeter. Light leaves a magnetised surface polarised across the field. But it does not
    // keep the angle it left with: in a field this strong the vacuum itself is birefringent, and
    // the polarisation turns with the field along the way until, some seven star-radii up, the
    // field is too weak to hold it. What the instrument reads is the field's direction there.
    vec3 qp = normalize(plP) * uMag;
    vec3 B = normalize(uMag * (3.0 * qp.z * qp - vec3(0.0, 0.0, 1.0)));
    vec3 vp = normalize(plV);
    vec3 Bp = B - dot(B, vp) * vp;          // the part across the line of sight: all that can be read
    // How strongly the light is polarised is set where it left: least where the field points along the ray.
    vec3 Bs0 = normalize(uMag * (3.0 * mu * q - vec3(0.0, 0.0, 1.0)));
    float deg = (1.0 - pow(dot(Bs0, vh), 2.0)) * saturate(dot(Bp, Bp) * 4.0);
    // Carried to the camera along the bent ray: its angle to the plane the ray bends in is kept.
    float hl = length(hv);
    vec3 nrm = hl > 1e-6 ? hv / hl : uCam[0];
    vec3 Bs = dot(Bp, nrm) * nrm + dot(Bp, cross(nrm, vp)) * cross(nrm, rd);
    float psi = atan(dot(Bs, uCam[1]), dot(Bs, uCam[0]));
    vec3 hue = 0.5 + 0.5 * cos(2.0 * psi - vec3(0.0, 2.094, 4.189));
    // A short bar in each cell of a grid, laid along the measured direction and as long as the light is polarised.
    vec2 cell = (fract(gl_FragCoord.xy / 22.0) - 0.5) * 22.0;
    vec2 along = vec2(cos(psi), sin(psi));
    float bar = smoothstep(1.6, 0.6, abs(dot(cell, vec2(-along.y, along.x)))) * smoothstep(9.0 * deg + 0.5, 9.0 * deg - 0.5, abs(dot(cell, along)));
    return (mix(vec3(0.12), hue, deg) * (0.5 + 0.5 * limb) * 0.55) * (1.0 - bar) + vec3(0.95) * bar;
  }
  if (uView == 3) {
    // X-ray monitor. Colour: the energy of the protons' cyclotron line, which is the field's
    // strength: twice as strong at the poles as on the belt. Brightness: the X-ray glow, and the two caps.
    // At a tenth of a keV this surface is far out on the dying end of its spectrum, where brightness
    // goes as exp(-E/kT) with E/kT near 11.6 at the poles: a tenth cooler is a quarter as bright, and
    // the belt gives nothing at all. Only the warm ground round each pole shows.
    float strength = sqrt(1.0 + 3.0 * mu * mu) - 1.0;
    vec3 line = mix(vec3(0.10, 0.012, 0.79), vec3(0.033, 0.79, 1.0), strength);
    return line * exp(-11.6 * (1.0 / T - 1.0)) * limb + vec3(min(cap * 600.0, 3.0));
  }
  // Planck's law at 650, 550 and 450 nm, against the poles: h nu / kT there is 0.22, 0.26 and 0.32.
  const vec3 X = vec3(0.221, 0.262, 0.320);
  vec3 glow = (exp(X) - 1.0) / (exp(X / T) - 1.0);
  return vec3(0.32, 0.45, 1.0) * (glow + 4.0 * cap) * limb * 0.6;
}

// How strong pulse number n is against the usual. The same sum as pulseGain in scene/pulsar.ts.
float pulseGain(int n) {
  uint s = uint(n) * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return exp((float((w >> 22u) ^ w) / 4294967295.0 - 0.5) * 0.9);
}

// The radio record. The craft has no radio picture to give: its receiver is the two whiskers on its mast, and
// two wires make no image. What they give is the power coming in, moment by moment. It is drawn the way
// pulsar records have been since the first: one line for each turn of the star, the newest at the bottom and
// still being written, the older ones stacked behind it. Along each line, the turn from its start to its end;
// up from it, the power. The two spikes are the two poles' beams crossing the craft.
vec3 radio(vec2 px) {
  const int ROWS = 26;
  // Where the record lies in the frame: beside the card on a wide screen, across the middle on a tall one.
  float wide = step(1.0, uRes.x / uRes.y);
  vec2 lo = uRes * mix(vec2(0.07, 0.30), vec2(0.47, 0.20), wide);
  vec2 hi = uRes * mix(vec2(0.93, 0.74), vec2(0.95, 0.78), wide);
  float x = (px.x - lo.x) / (hi.x - lo.x);
  if (x < 0.0 || x > 1.0) return vec3(0.0);
  float rise = (hi.y - lo.y) / float(ROWS + 3);
  // A pulse is far narrower than a pixel of this record: it is drawn a pixel and a half wide, and as much lower.
  float thin = uPulseWidth;
  float broad = max(thin, 1.5 / (hi.x - lo.x));
  vec3 col = vec3(0.0);
  float step_ = 1.0 / (hi.x - lo.x);
  for (int k = 0; k < ROWS; k++) {
    int turn = uTurn - k;
    // The line being written reaches only as far as the star has turned.
    if (k == 0 && x > uPhase) continue;
    // The line's height at this pixel's two edges: a spike is steep, and is drawn as far up as it goes between them.
    vec2 line;
    for (int e = 0; e < 2; e++) {
      float xe = x + (float(e) - 0.5) * step_;
      // The receiver's own noise: a new figure for each pixel of each line.
      float hiss = hash12(vec2(floor(px.x) + float(e), float(turn % 4096))) * 0.05;
      vec2 at = (vec2(xe) - vec2(0.25, 0.75)) / broad;
      float power = hiss + (thin / broad) * 6.0 * (pulseGain(2 * turn) * exp(-0.5 * at.x * at.x) + pulseGain(2 * turn + 1) * exp(-0.5 * at.y * at.y));
      line[e] = lo.y + (float(k) + min(power, 5.5)) * rise;
    }
    float top = max(line.x, line.y), foot = min(line.x, line.y);
    float age = float(k) / float(ROWS);
    vec3 ink = k == 0 ? vec3(0.93, 0.66, 0.42) * 1.25 : vec3(0.92, 0.88, 0.80) * (1.0 - 0.75 * age);
    col = max(col, ink * smoothstep(1.4, 0.4, max(px.y - top, foot - px.y)));
    // A nearer line hides what is behind and below it, as a ridge hides the ground beyond.
    if (px.y < top) break;
  }
  // Under the record, a mark at each quarter of the turn.
  vec2 tick = abs(vec2(fract(x * 4.0 + 0.5) - 0.5, px.y - (lo.y - 0.7 * rise)));
  col += vec3(0.5) * step(tick.x * (hi.x - lo.x) / 4.0, 0.6) * step(tick.y, 0.25 * rise);
  return col;
}

// What the telescope gets along one ray. `uv`: where in the frame, as the lens counts it.
vec3 telescope(vec2 uv, float dither) {
  // The telescope is so far off that the rays reaching it are parallel: each sets out square to the frame
  // from its own place in it. (A pinhole this near would see a little less of the star's far side.)
  vec3 p = uCamPos + uCam * vec3(uv * uTanFov * uDepth, 0.0);
  vec3 v = uCam[2];
  vec3 rd = v;
  vec3 hv = cross(p, v);
  float h2 = dot(hv, hv);
  // A ray that passes this wide of the star meets nothing: its disc, as seen, is 3.6 across the half.
  if (h2 > 16.0 && uFieldGlow == 0.0 && uBeam == 0.0) return vec3(0.0);

  vec3 col = vec3(0.0);
  bool hit = false;
  // Where the ray passes the height at which light's polarisation stops following the field.
  vec3 plP = p;
  vec3 plV = v;
  bool held = false;

  for (int i = 0; i < PULSAR_STEPS; i++) {
    float r2 = dot(p, p);
    float r = sqrt(r2);
    // Past the star there is nothing to draw: the field is a small part of a degree across and the exposure
    // is set for a surface at a hundred thousand kelvin, so no star behind it comes near to showing.
    if (dot(p, v) > 0.0 && r > FIELD_OUT) break;
    float dt = r > FIELD_OUT ? 0.16 * (r - 0.8) : min(0.16 * (r - 0.8), 0.22 + 0.035 * r);
    vec3 vh = v + (-1.5 * h2 / (r2 * r2 * r)) * p * (0.5 * dt);
    vec3 pn = p + vh * dt;
    float rn2 = dot(pn, pn);
    v = vh + (-1.5 * h2 / (rn2 * rn2 * sqrt(rn2))) * pn * (0.5 * dt);

    if (!held && rn2 < POL_FREE * POL_FREE) {
      plP = pn;
      plV = v;
      held = true;
    }
    vec3 seg = pn - p;
    float reach = 1.0;
    if (rn2 < STAR_R * STAR_R) {
      // Where along this step the ray meets the surface.
      float a = dot(seg, seg);
      float b = dot(p, seg);
      float c = r2 - STAR_R * STAR_R;
      reach = saturate((-b - sqrt(max(b * b - a * c, 0.0))) / a);
      hit = true;
    }
    if (uView == 0 && r < FIELD_OUT) {
      // Each pixel starts its samples of the glow at a different depth each frame; frames add up to cover the gaps.
      vec3 at = p + seg * (reach * dither);
      col += fieldGlow(at, length(at)) * length(seg) * reach;
    }
    if (hit) return col + surface(p + seg * reach, v, rd, hv, plP, plV);
    p = pn;
  }
  return col;
}

void main() {
  vec2 uv = ((gl_FragCoord.xy + uJitter) * 2.0 - uRes) / uRes.y;
  vec3 rd = normalize(uCam * vec3(uv * uTanFov, 1.0));
  if (uFar > 0.0) {
    // No disc to resolve and no bending worth drawing: the sky, and one point where the star is.
    vec3 away = vec3(rd.x * uSkyTurn.x - rd.z * uSkyTurn.y, rd.y, rd.x * uSkyTurn.y + rd.z * uSkyTurn.x);
    vec3 face = cubeUv(away);
    vec3 toStar = -normalize(uCamPos);
    float off = acos(clamp(dot(rd, toStar), -1.0, 1.0)) / (uPixAngle * uPoint.x);
    vec3 point = vec3(0.62, 0.76, 1.0) * uFar * exp(-1.4 * off * off) * uPoint.y;
    vec3 col = uSkyGain * sky(away, face, dFdx(face.xy), dFdy(face.xy), length(cross(dFdx(away), dFdy(away))), 0.0) + point;

    fragColor = vec4(col, 0.0);
    return;
  }
  if (uView == 2) {
    fragColor = vec4(radio(gl_FragCoord.xy), 0.0);
    return;
  }
  float dither = ign(gl_FragCoord.xy, uFrame);
  vec3 col;
  if (uBlur < 0.35) {
    col = telescope(uv, dither);
  } else {
    // The telescope cannot tell apart points closer than its mirror's width allows. Four rays a pixel, spread
    // as that blur is spread and turned differently in each pixel and frame: together they are the blur.
    col = vec3(0.0);
    float turn = 6.2832 * dither;
    for (int k = 0; k < 4; k++) {
      float u = fract(ign(gl_FragCoord.yx + 17.0, uFrame) + 0.25 * float(k)) * 0.98 + 0.01;
      float a = turn + 1.5708 * float(k);
      vec2 off = vec2(cos(a), sin(a)) * (uBlur * sqrt(-2.0 * log(u)));
      col += telescope(uv + off * 2.0 / uRes.y, dither);
    }
    col *= 0.25;
  }
  fragColor = vec4(clamp(col, 0.0, 4000.0), 0.0);
}
