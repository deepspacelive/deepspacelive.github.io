const sources = import.meta.glob('../shaders/**/*.glsl', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Loads a shader by path relative to src/shaders, expanding `#include "..."` once each. */
export function shaderSource(name: string, seen = new Set<string>()): string {
  const src = sources[`../shaders/${name}`];
  if (src === undefined) throw new Error(`shader not found: ${name}`);
  return src.replace(/^[ \t]*#include\s+"([^"]+)"[ \t]*$/gm, (_m, inc: string) => {
    if (seen.has(inc)) return '';
    seen.add(inc);
    return shaderSource(inc, seen);
  });
}

export type Defines = Record<string, string | number>;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp samplerCube;
precision highp sampler3D;
`;

function compile(gl: WebGL2RenderingContext, type: number, body: string, defines: Defines, label: string): WebGLShader {
  const defs = Object.entries(defines)
    .map(([k, v]) => `#define ${k} ${v}\n`)
    .join('');
  const src = HEADER + defs + body;
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(sh) ?? '';
    const numbered = src
      .split('\n')
      .map((l, i) => `${String(i + 1).padStart(4)}  ${l}`)
      .join('\n');
    console.error(`${label}\n${log}\n${numbered}`);
    gl.deleteShader(sh);
    throw new Error(`shader compile failed (${label}): ${log}`);
  }
  return sh;
}

export class Program {
  readonly handle: WebGLProgram;
  private readonly locs = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    vertName: string,
    fragName: string,
    defines: Defines = {},
  ) {
    const vs = compile(gl, gl.VERTEX_SHADER, shaderSource(vertName), {}, vertName);
    const fs = compile(gl, gl.FRAGMENT_SHADER, shaderSource(fragName), defines, fragName);
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const log = gl.getProgramInfoLog(p) ?? '';
      gl.deleteProgram(p);
      throw new Error(`program link failed (${fragName}): ${log}`);
    }
    this.handle = p;
  }

  use(): this {
    this.gl.useProgram(this.handle);
    return this;
  }

  private loc(name: string): WebGLUniformLocation | null {
    let l = this.locs.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.handle, name);
      this.locs.set(name, l);
    }
    return l;
  }

  f1(name: string, x: number): this { this.gl.uniform1f(this.loc(name), x); return this; }
  f2(name: string, x: number, y: number): this { this.gl.uniform2f(this.loc(name), x, y); return this; }
  f3(name: string, v: ArrayLike<number>): this { this.gl.uniform3f(this.loc(name), v[0], v[1], v[2]); return this; }
  f4(name: string, v: ArrayLike<number>): this { this.gl.uniform4f(this.loc(name), v[0], v[1], v[2], v[3]); return this; }
  f1v(name: string, v: Float32Array): this { this.gl.uniform1fv(this.loc(name), v); return this; }
  f3v(name: string, v: Float32Array): this { this.gl.uniform3fv(this.loc(name), v); return this; }
  i1(name: string, x: number): this { this.gl.uniform1i(this.loc(name), x); return this; }
  m3(name: string, m: Float32Array): this { this.gl.uniformMatrix3fv(this.loc(name), false, m); return this; }

  /** Binds a texture to a unit and points the sampler uniform at it. */
  tex(name: string, unit: number, target: number, texture: WebGLTexture): this {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, texture);
    gl.uniform1i(this.loc(name), unit);
    return this;
  }

  dispose(): void {
    this.gl.deleteProgram(this.handle);
  }
}
