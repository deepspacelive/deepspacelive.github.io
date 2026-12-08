// The sky behind the picture: procedural stars over the baked nebula cubemap.
// The including shader declares uPoint, uPixAngle, uEnv, uEnvTexel, uNebula and uStars.

// Equi-angular cube parameterisation of a direction: near-uniform cell size.
vec3 cubeUv(vec3 d) {
  vec3 a = abs(d);
  vec2 uv;
  float face;
  if (a.x >= a.y && a.x >= a.z) { uv = d.yz / a.x; face = d.x > 0.0 ? 0.0 : 1.0; }
  else if (a.y >= a.z)          { uv = d.xz / a.y; face = d.y > 0.0 ? 2.0 : 3.0; }
  else                          { uv = d.xy / a.z; face = d.z > 0.0 ? 4.0 : 5.0; }
  return vec3(atan(uv) * (4.0 / PI), face);
}

// One hashed star per cell. `toPixels` maps a sky-space offset back to screen
// pixels, so stars stay point-like even where lensing stretches the sky.
vec3 starLayer(vec3 cu, mat2 toPixels, float cells, float gain, float power, float fill, float seed) {
  vec2 g = (cu.xy * 0.5 + 0.5) * cells;
  vec2 id = floor(g);
  vec2 f = g - id;
  vec3 h2 = hash33(vec3(id.yx + 7.0, cu.z * 5.0 + seed + 3.0));
  if (h2.z > fill) return vec3(0.0);
  vec3 h = hash33(vec3(id, cu.z * 13.0 + seed));

  vec2 px = toPixels * ((f - (0.2 + 0.6 * h.xy)) * (2.0 / cells));
  float I = exp(-0.5 * dot(px, px) / (0.64 * uPoint.x * uPoint.x)) * uPoint.y;
  vec3 tint = mix(vec3(1.0, 0.62, 0.38), vec3(0.55, 0.74, 1.0), h2.x);
  tint = mix(tint, vec3(1.0), 0.35);
  return tint * (pow(h.z, power) * gain * I);
}

// cu: cubeUv of the escape direction, jx/jy: its screen-space derivatives.
// `solid`: how much sky this pixel covers, as length(cross(dFdx(d), dFdy(d))).
// `calm` (0..1) is how strongly the ray was bent: lensed sky is blurred and
// dimmed so the warped nebula reads as a soft glow instead of busy smears.
vec3 sky(vec3 d, vec3 cu, vec2 jx, vec2 jy, float solid, float calm) {
  float det = jx.x * jy.y - jx.y * jy.x;
  float nominal = uPixAngle * (4.0 / PI);
  float area = abs(det) / (nominal * nominal);   // sky area per pixel, 1 = unlensed
  // How blurred a copy of the nebula to read follows the sky this pixel covers. That is measured on the
  // direction itself, which runs unbroken over the cube's edges: `area` above does not, and a nebula read by it
  // shows every edge of the cube as a thin line of its blurriest copy.
  float lod = clamp(0.5 * log2(max(solid / (uPixAngle * uPixAngle), 1e-6)) + log2(uPixAngle / uEnvTexel), 0.0, 7.0);
  vec4 neb = textureLod(uEnv, d, min(lod + calm * 5.0, 7.0));
  // A camera exposed for the disk would hardly record a nebula at all, so its
  // glow is turned well down; its dust still dims the stars behind it (neb.a).
  neb.rgb *= mix(1.0, 0.16, calm) * uNebula;

  // Derivatives are meaningless across cube-face seams and occlusion edges.
  if (area < 0.02 || area > 40.0) return neb.rgb;
  mat2 toPixels = mat2(jy.y, -jx.y, -jy.x, jx.x) / det;
  float flux = min(1.0 / area, 2.5);             // lensing magnification brightens point sources

  vec3 st = starLayer(cu, toPixels, 26.0, 20.0, 5.0, 0.5, 1.0);
  st += starLayer(cu, toPixels, 64.0, 1.8, 6.0, 0.45, 17.0);
#if STAR_LAYERS > 2
  st += starLayer(cu, toPixels, 110.0, 0.32, 4.0, 0.7, 41.0);
#endif
  return neb.rgb + st * uStars * flux * mix(0.1, 1.0, neb.a) * mix(1.0, 0.55, calm);
}
