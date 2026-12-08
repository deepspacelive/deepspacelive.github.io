// Bakes the volumetric nebula into one cubemap face (tile by tile).
// rgb = in-scattered + emitted radiance, a = transmittance (used to dim stars behind dust).
#include "lib/common.glsl"
#include "lib/cube.glsl"

uniform int uFace;
uniform float uSize;
uniform vec3 uSeed;
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;
uniform vec3 uLightPos[3];
uniform vec3 uLightCol[3];
uniform vec3 uGalaxyN;

out vec4 fragColor;

float cloudMask(vec3 p, int octaves) {
  float m = smoothstep(-0.1, 0.4, fbm(p * 0.42 + uSeed.zxy, octaves));
  return m * sqrt(m);
}

// x: density, y: hue field (low frequency, so whole regions share a colour)
vec2 density(vec3 p) {
  vec3 q = p * 1.25 + uSeed;
  vec3 w = vec3(
    fbm(q * 0.8 + vec3(3.1, 0.0, 0.0), 3),
    fbm(q * 0.8 + vec3(0.0, 7.7, 0.0), 3),
    fbm(q * 0.8 + vec3(0.0, 0.0, 13.3), 3));
  q += w * 0.9;
  float b = fbm(q, 6);
  float rid = saturate(1.0 - abs(fbm(q * 1.9 + 5.0, 4)) * 2.2);
  rid *= rid;
  float d = max(0.0, b * 1.3 + rid * 0.45 - 0.02) * cloudMask(p, 3);
  float t = length(p);
  d *= smoothstep(0.5, 0.95, t) * smoothstep(3.0, 2.2, t);
  return vec2(d, fbm(p * 0.55 + uSeed.yzx, 2) + w.x * 0.35);
}

float densityLo(vec3 p) {
  return max(0.0, fbm(p * 1.25 + uSeed, 3) * 1.3 - 0.02) * cloudMask(p, 2);
}

void main() {
  vec2 ab = gl_FragCoord.xy / uSize * 2.0 - 1.0;
  vec3 d = normalize(faceDir(uFace, ab));

  const float T0 = 0.5;
  const float T1 = 3.0;
  float dt = (T1 - T0) / float(NEB_STEPS);
  float t = T0 + dt * ign(gl_FragCoord.xy, float(uFace) * 7.0);

  vec3 col = vec3(0.0);
  float trans = 1.0;

  for (int i = 0; i < NEB_STEPS; i++) {
    vec3 p = d * t;
    vec2 dn = density(p);
    float den = dn.x;
    if (den > 0.002) {
      // Emission: two-tone gas, hot cores where the gas is dense.
      vec3 gas = mix(uColA, uColB, smoothstep(-0.12, 0.12, dn.y));
      vec3 emis = gas * den * (0.25 + 2.2 * den) + uColC * pow(den, 3.0) * 2.5;

      // In-scattering from embedded stars, with one cheap occlusion tap each.
      vec3 scat = vec3(0.0);
      for (int k = 0; k < 3; k++) {
        vec3 lv = uLightPos[k] - p;
        float l2 = dot(lv, lv);
        float occ = exp(-densityLo(p + lv * 0.35) * 2.2 * sqrt(l2));
        scat += uLightCol[k] * occ / (l2 * 6.0 + 0.05);
      }

      col += trans * (emis * 2.4 + scat * den * 1.6) * dt;
      trans *= exp(-den * 4.5 * dt);
      if (trans < 0.01) break;
    }
    t += dt;
  }

  // Faint band of unresolved stars along the galactic plane.
  float band = exp(-pow(dot(d, uGalaxyN), 2.0) * 22.0);
  float bandTex = 0.6 + 0.5 * fbm(d * 3.0 + uSeed, 3);
  col += trans * band * bandTex * vec3(0.060, 0.052, 0.050) * 0.55;

  fragColor = vec4(col, trans);
}
