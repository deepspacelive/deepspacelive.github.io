import { Program } from '../gl/program';
import type { QualityPreset, Theme } from '../config';
import { normalize, type Vec3 } from '../scene/layout';

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TILES = 4; // per face edge

/**
 * Ray-marches the volumetric nebula once into an HDR cubemap. The march is
 * far too expensive per frame, but the nebula is effectively at infinity, so
 * the realtime pass only needs one cubemap fetch along the (lensed) ray.
 * Baking is sliced into tiles across frames to avoid a start-up stall.
 */
export class NebulaBaker {
  readonly texture: WebGLTexture;
  readonly size: number;
  done = false;

  private readonly fbo: WebGLFramebuffer;
  private readonly program: Program;
  private readonly down: Program;
  private readonly levels: number;
  private readonly format: number;
  private cursor = 0;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    preset: QualityPreset,
    internalFormat: number,
    theme: Theme,
    seed: number,
    /** Whether the nebula's glow will be shown. Without it the map only says where dust dims the stars, and a small one does. */
    glow: boolean,
  ) {
    this.size = glow ? preset.cubeSize : 256;
    this.format = internalFormat;
    const levels = (this.levels = Math.floor(Math.log2(this.size)) + 1);
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.texture);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, internalFormat, this.size, this.size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.fbo = gl.createFramebuffer()!;

    this.program = new Program(gl, 'fullscreen.vert.glsl', 'nebula.frag.glsl', { NEB_STEPS: preset.nebulaSteps });
    this.down = new Program(gl, 'fullscreen.vert.glsl', 'cube_down.frag.glsl');

    const r = rng(seed);
    const dir = (): Vec3 => normalize([r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]);
    const lightPos = new Float32Array(9);
    const lightCol = new Float32Array(9);
    const tints: Vec3[] = [theme.nebulaCore, [0.55, 0.75, 1.0], [1.0, 0.85, 0.8]];
    for (let i = 0; i < 3; i++) {
      const d = dir();
      const dist = 1.3 + r() * 0.8;
      lightPos.set([d[0] * dist, d[1] * dist, d[2] * dist], i * 3);
      const power = 0.5 + r() * 0.7;
      lightCol.set(tints[i].map((c) => c * power), i * 3);
    }

    this.program
      .use()
      .f1('uSize', this.size)
      .f3('uSeed', [r() * 50, r() * 50, r() * 50])
      .f3('uColA', theme.nebulaA)
      .f3('uColB', theme.nebulaB)
      .f3('uColC', theme.nebulaCore)
      .f3v('uLightPos', lightPos)
      .f3v('uLightCol', lightCol)
      .f3('uGalaxyN', normalize([0.35, 0.9, 0.2]));
  }

  get progress(): number {
    return this.cursor / (6 * TILES * TILES);
  }

  /** How many tiles to bake in one frame: about a megapixel's worth, so the start-up wait is a few frames and no frame stalls. */
  get tilesPerFrame(): number {
    const tile = this.size / TILES;
    return Math.max(1, Math.round(1.0e6 / (tile * tile)));
  }

  /** Bakes up to `tiles` tiles. Returns true once the cubemap is complete. */
  step(tiles: number): boolean {
    if (this.done) return true;
    const gl = this.gl;
    const total = 6 * TILES * TILES;
    const tile = this.size / TILES;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.size, this.size);
    gl.enable(gl.SCISSOR_TEST);
    this.program.use();
    for (let n = 0; n < tiles && this.cursor < total; n++, this.cursor++) {
      const face = Math.floor(this.cursor / (TILES * TILES));
      const k = this.cursor % (TILES * TILES);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, this.texture, 0);
      gl.scissor((k % TILES) * tile, Math.floor(k / TILES) * tile, tile, tile);
      this.program.i1('uFace', face);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (this.cursor >= total) {
      this.blurDown();
      this.done = true;
    }
    return this.done;
  }

  /**
   * Makes the chain of ever-blurrier copies the picture reads the nebula from, level by level, each from the
   * one above (see cube_down.frag.glsl for why not the built-in way). Each face of a level is drawn into a spare
   * and copied in, not drawn straight into its place: reading one level of a texture while drawing into another
   * is allowed, but Android's web view refuses any draw that reads the texture it draws into, and the levels
   * stayed black there.
   */
  private blurDown(): void {
    const gl = this.gl;
    const spare = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, spare);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, this.levels - 1, this.format, this.size >> 1, this.size >> 1);
    const into = gl.createFramebuffer()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.texture);
    this.down.use().i1('uSrc', 0);
    for (let level = 1; level < this.levels; level++) {
      const size = this.size >> level;
      // Only the level above is read.
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_BASE_LEVEL, level - 1);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAX_LEVEL, level - 1);
      gl.viewport(0, 0, size, size);
      this.down.f1('uSize', size);
      for (let face = 0; face < 6; face++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, spare, level - 1);
        this.down.i1('uFace', face);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, into);
        gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, this.texture, level);
        gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
    }
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_BASE_LEVEL, 0);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAX_LEVEL, this.levels - 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(into);
    gl.deleteTexture(spare);
  }

  dispose(): void {
    this.gl.deleteTexture(this.texture);
    this.gl.deleteFramebuffer(this.fbo);
    this.program.dispose();
    this.down.dispose();
  }
}
