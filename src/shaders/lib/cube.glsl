// The direction a place on one face of a cubemap looks along: `ab` runs -1..1 across the face.
// A place past the face's edge is a direction on the face next to it.
vec3 faceDir(int f, vec2 ab) {
  float a = ab.x;
  float b = ab.y;
  if (f == 0) return vec3(1.0, -b, -a);
  if (f == 1) return vec3(-1.0, -b, a);
  if (f == 2) return vec3(a, 1.0, b);
  if (f == 3) return vec3(a, -1.0, -b);
  if (f == 4) return vec3(a, -b, 1.0);
  return vec3(-a, -b, -1.0);
}
