// One step of the nebula cubemap's chain of ever-blurrier copies: a face of the next level down, from the
// level above it.
//
// The usual way halves each face by itself. Then the texels along an edge know nothing of the face across
// it, the two sides of every edge drift apart a little more with each halving, and the blurriest levels show
// the cube's twelve edges as steps in the sky. Here each texel is gathered by direction, not by place on its
// face, and from a little wider than its own footprint: at an edge it reaches round onto the next face, so the
// two sides of an edge are made from the same sky.
precision highp float;
#include "lib/cube.glsl"

uniform samplerCube uSrc;
uniform int uFace;
uniform float uSize;   // this level's width, in texels

out vec4 fragColor;

void main() {
  vec2 ab = gl_FragCoord.xy / uSize * 2.0 - 1.0;
  // Four taps each way, at the centres of the source texels under and beside this one, weighted 1 3 3 1.
  vec4 sum = vec4(0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      vec2 k = vec2(float(i), float(j)) - 1.5;
      vec2 w = 2.0 - abs(k);
      sum += texture(uSrc, faceDir(uFace, ab + k / uSize)) * (w.x * w.y);
    }
  }
  fragColor = sum / 16.0;
}
