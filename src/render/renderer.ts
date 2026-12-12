import { PRESETS, THEMES, resolveQuality, type Config, type QualityName, type QualityPreset } from '../config';
import { Program } from '../gl/program';
import { createTarget, destroyTarget, pickFormats, type HdrFormats, type Target } from '../gl/target';
import { computeCamera, dwarfCamera, holeShot, pulsarCamera, type CameraState } from '../scene/camera';
import { ENGINES, isRingPost, OCTAVES, PENUMBRA, STARLIGHT, RING, ringCamera, ringState, SHADE_RATE, SHADES, SPIN_RATE, SUN, BROADEST, type RingState } from '../scene/ring';
import { FLOW_MAP } from '../scene/flowMap';
import { DISK, DONOR_POLE_GRAVITY, dwarfState, L1, MU, PAIR, PAIR_SPEED, RING_COUNT, RING_STEP, ROCHE_SURFACE, SEPARATION_KM, STREAM, STREAM_POINTS, WATTS, WD_RADIUS, type DwarfState } from '../scene/dwarf';
import type { Vec3 } from '../scene/layout';
import { CRAFT_RANGE, PULSE_SIGMA, pulsarState, SEEN_PERIOD, TELESCOPE, type PulsarState } from '../scene/pulsar';
import { companionPosition, CRAFT_RADIUS, craftPhase, missionSeconds, orbitSpeed, starState } from '../scene/orbit';
import { INSTRUMENTS } from '../config';
import { DynRes } from './dynres';
import { NebulaBaker } from './nebula';
import { createNoiseTexture, NOISE_PERIOD } from './noiseTexture';
import { createCraftLayer, type CraftLayer } from '../craftSolid';
import { TILT } from '../craft3d';

/** The craft's light against the picture's: set so its lit white parts sit with the middle of the disk. */
const CRAFT_GAIN = 0.5;

/** HDR canvas API (WebGL drawing buffer storage + tone mapping); not in lib.dom yet. */
interface HdrCanvasApi {
  drawingBufferStorage?: (internalFormat: number, width: number, height: number) => void;
  drawingBufferToneMapping?: (options: { mode: 'standard' | 'extended' }) => void;
}

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

export interface Stats {
  quality: QualityName;
  canvasW: number;
  canvasH: number;
  sceneW: number;
  sceneH: number;
  scale: number;
  gpuMs: number | null;
  bakeProgress: number;
  hdrOutput: boolean;
}

/** The line-shift map's colours, as in the scene shader: grey at no shift, blue towards, red away. */
function linePalette(shift: number): [number, number, number] {
  const s = Math.max(-1, Math.min(1, (shift - 1) / 0.3));
  const to = s < 0 ? [0.9, 0.14, 0.07] : [0.08, 0.33, 1.0];
  const k = Math.abs(s);
  return [0.4 + (to[0] - 0.4) * k, 0.39 + (to[1] - 0.39) * k, 0.38 + (to[2] - 0.38) * k];
}

/** The thermal map's colours, as in the scene shader, for a temperature in kelvin. */
function heatPalette(kelvin: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, (kelvin - 1500) / 5000));
  const stops: [number, number[]][] = [[0, [0.05, 0, 0.25]], [0.35, [0.6, 0.05, 0.5]], [0.65, [0.95, 0.45, 0.1]], [0.9, [1, 0.9, 0.4]], [1, [1, 1, 1]]];
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const [t0, a] = stops[i];
  const [t1, b] = stops[i + 1];
  const k = (t - t0) / (t1 - t0);
  const gain = 0.45 + 0.55 * t;
  return [0, 1, 2].map((j) => (a[j] + (b[j] - a[j]) * k) * gain) as [number, number, number];
}


/** Sub-pixel offsets (Halton 2,3), one per frame, for temporal anti-aliasing. */
const JITTER: [number, number][] = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
/** Shift of the dust sampling lattice per frame, ordered to cover a cell evenly. */
const LATTICE_PHASE = [0, 4, 2, 6, 1, 5, 3, 7].map((k) => k / 8);

function halton(index: number, base: number): number {
  let f = 1;
  let r = 0;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    f /= base;
    r += f * (i % base);
  }
  return r;
}

export class Renderer {
  readonly quality: QualityName;

  private readonly gl: WebGL2RenderingContext;
  private readonly preset: QualityPreset;
  private readonly formats: HdrFormats;
  private readonly vao: WebGLVertexArrayObject;
  private readonly baker: NebulaBaker;
  private readonly noise: WebGLTexture;
  /** Where the white dwarf's pair keeps its gas: empty until the map is unpacked, and anywhere but at the pair. */
  private readonly flow: WebGLTexture;
  private readonly scene: Program;
  private readonly down: Program;
  private readonly up: Program;
  private readonly streak: Program;
  private readonly composite: Program;
  private readonly taa: Program;
  private readonly fringe: Program;
  private readonly dynres: DynRes;

  private sceneTarget: Target | null = null;
  /** Ping-pong pair holding the temporally accumulated scene. */
  private history: Target[] = [];
  private historyValid = false;
  private prevCam: number[] | null = null;
  /** Smoothed frame time, used to scale temporal effects with the real frame rate. */
  private frameMs = 16.7;
  private bloom: Target[] = [];
  private streakA: Target | null = null;
  private streakB: Target | null = null;
  private fringed: Target | null = null;
  /** Scene scale implied by the pixel cap, before dynamic resolution. */
  private capScale = 1;

  private readonly timerExt: TimerExt | null;
  private activeQuery: WebGLQuery | null = null;
  private pendingQuery: WebGLQuery | null = null;
  private gpuMs: number | null = null;

  /** True when the backbuffer is float and the display shows values above SDR white. */
  private readonly hdrOutput: boolean;

  private frame = 0;
  private fadeClock = 0;
  /** True once a frame of the picture has been drawn (the sky is baked and the shaders are in). */
  started = false;

  /**
   * True once the picture has faded in and the frames it blends over time have filled: from here on a frame is
   * as good as any, for an app that keeps one as a still.
   */
  get settled(): boolean {
    return this.started && this.fadeClock >= this.cfg.fadeIn && this.frame - this.startFrame >= 2 * JITTER.length;
  }

  /** The frame the picture was first drawn on. */
  private startFrame = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly cfg: Config,
  ) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is not available on this device.');
    this.gl = gl;

    this.quality = resolveQuality(cfg, gl);
    this.preset = { ...PRESETS[this.quality], ...cfg.presetOverrides };
    this.formats = pickFormats(gl);
    this.timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
    this.hdrOutput = this.enableHdrOutput();

    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    const theme = THEMES[cfg.theme] ?? THEMES.abyss;
    const p = this.preset;
    // The pulsar's sky shows its nebula whatever the setting, in the view of the craft from outside.
    this.baker = new NebulaBaker(gl, p, this.formats.scene, theme, cfg.seed, cfg.nebula > 0 || cfg.scene !== 'hole');

    performance.mark('dsl:noise-start');
    this.noise = createNoiseTexture(gl);
    performance.mark('dsl:noise-end');
    this.flow = gl.createTexture()!;
    const lay = (size: number, bytes: Uint8Array): void => {
      gl.bindTexture(gl.TEXTURE_2D, this.flow);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, size, size, 0, gl.RG, gl.UNSIGNED_BYTE, bytes);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    };
    lay(1, new Uint8Array(2));
    if (cfg.scene === 'dwarf') {
      const packed = Uint8Array.from(atob(FLOW_MAP.data), (c) => c.charCodeAt(0));
      void new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then((raw) => {
        if (!gl.isContextLost()) lay(FLOW_MAP.size, new Uint8Array(raw));
        this.historyValid = false;
      });
    }

    const vs = 'fullscreen.vert.glsl';
    this.scene = new Program(gl, vs, cfg.scene === 'pulsar' ? 'pulsar.frag.glsl' : cfg.scene === 'dwarf' ? 'dwarf.frag.glsl' : cfg.scene === 'ring' ? 'ring.frag.glsl' : 'scene.frag.glsl', {
      OCTAVES,
      RING_COUNT,
      STREAM_POINTS,
      BH_STEPS: p.bhSteps,
      PULSAR_STEPS: Math.round(p.bhSteps * 1.6),
      DISK_OCT: p.diskOctaves,
      DISK_MAX_SAMPLES: p.diskMaxSamples,
      DISK_NEAR_SPACING: p.diskNearSpacing.toFixed(4),
      DISK_SPACING: p.diskSpacing.toFixed(4),
      DISK_LOD: p.diskLod.toFixed(4),
      DISK_ZSTEP: p.diskZStep.toFixed(4),
      DISK_CUTOFF: p.diskCutoff.toFixed(4),
      DISK_CLUMP_OCT: p.diskClumpOctaves,
      NOISE_INV_PERIOD: (1 / NOISE_PERIOD).toFixed(6),
      STAR_LAYERS: p.starLayers,
    });
    this.down = new Program(gl, vs, 'bloom_down.frag.glsl');
    this.up = new Program(gl, vs, 'bloom_up.frag.glsl');
    this.streak = new Program(gl, vs, 'streak.frag.glsl');
    this.composite = new Program(gl, vs, 'composite.frag.glsl');
    this.taa = new Program(gl, vs, 'taa.frag.glsl');
    this.fringe = new Program(gl, vs, 'fringe.frag.glsl');

    this.scene
      .use()
      .f1('uStarReach', 0.35)
      .f1('uEnvTexel', Math.PI / 2 / this.baker.size);

    this.dynres = new DynRes(this.budgetMs());
  }

  /**
   * Switches the canvas to extended-range output where the browser exposes it
   * and the display has HDR headroom. Otherwise the SDR path is unchanged.
   */
  private enableHdrOutput(): boolean {
    const api = this.gl as WebGL2RenderingContext & HdrCanvasApi;
    if (this.cfg.hdr === 'off' || !this.formats.hdr) return false;
    if (!api.drawingBufferStorage || !api.drawingBufferToneMapping) return false;
    if (this.cfg.hdr === 'auto' && !matchMedia('(dynamic-range: high)').matches) return false;
    try {
      api.drawingBufferToneMapping({ mode: 'extended' });
      return true;
    } catch {
      return false;
    }
  }

  private budgetMs(): number {
    return 1000 / (this.cfg.fps > 0 ? Math.min(this.cfg.fps, 60) : 60);
  }

  /** Mean brightness of the picture (linear, before exposure); null until first read. */
  light: number | null = null;
  /** Set while something is showing `light`; the reading is skipped otherwise. */
  measureLight = false;
  private lightPbo: WebGLBuffer | null = null;
  private lightSync: WebGLSync | null = null;
  private lightSize = 0;
  private lightFrame = 0;

  /**
   * The other craft, when it is in this picture: where it falls on screen
   * (-1..1 across and up) and how far away it is.
   */
  companion: { x: number; y: number; range: number } | null = null;
  /** The other craft that are in the frame, for their markers: where each shows (-1..1 each way) and how far off it is. */
  craft: { name: string; x: number; y: number; range: number }[] = [];
  /** Where Vesper, the orbiting star, shows in the frame (-1..1 each way), or null when it is hidden or out of it. */
  vesper: { x: number; y: number } | null = null;
  /**
   * Where the pulsar shows (-1..1 each way) when the craft is looked at from outside: through that lens it is one
   * point among the stars, and wants picking out. Null in the craft's own picture, which it fills, and when it
   * is behind the eye or out of the frame.
   */
  pulsarAt: { x: number; y: number } | null = null;

  /** How far round its orbit the craft on screen has gone, in radians. */
  orbitPhase = 0;

  /** The camera of the last rendered frame. */
  camera: CameraState | null = null;
  /** Where the pulsar's field stood in the last rendered frame; null at the hole. */
  pulsar: PulsarState | null = null;
  /** Where the white dwarf's pair and the craft stood in the last rendered frame; null anywhere else. */
  dwarf: DwarfState | null = null;
  /** Where the ring and the craft stood in the last rendered frame; null anywhere else. */
  ring: RingState | null = null;
  /** Set to look at the craft from outside: where the eye stands round it. Null for the craft's own picture. */
  chase: { yaw: number; pitch: number; metres: number } | null = null;
  private craftLayer: CraftLayer | null = null;
  /** The frame with the craft laid into it, when it is looked at from outside. */
  private staged: Target | null = null;

  get stats(): Stats {
    return {
      quality: this.quality,
      canvasW: this.canvas.width,
      canvasH: this.canvas.height,
      sceneW: this.sceneTarget?.w ?? 0,
      sceneH: this.sceneTarget?.h ?? 0,
      scale: this.sceneScale(),
      gpuMs: this.gpuMs,
      bakeProgress: this.baker.progress,
      hdrOutput: this.hdrOutput,
    };
  }

  private sceneScale(): number {
    return this.capScale * (this.cfg.scale > 0 ? this.cfg.scale : this.dynres.scale);
  }

  /** Call when the canvas CSS size or device pixel ratio changes. */
  resize(cssW: number, cssH: number, dpr: number): void {
    let w = Math.max(1, Math.floor(cssW * dpr));
    let h = Math.max(1, Math.floor(cssH * dpr));
    const k = Math.min(1, Math.sqrt(this.preset.maxCanvasPx / (w * h)));
    w = Math.max(1, Math.floor(w * k));
    h = Math.max(1, Math.floor(h * k));
    if (this.canvas.width === w && this.canvas.height === h && this.sceneTarget) return;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.hdrOutput) (this.gl as WebGL2RenderingContext & HdrCanvasApi).drawingBufferStorage!(this.gl.RGBA16F, w, h);
    this.capScale = Math.min(1, Math.sqrt(this.preset.maxScenePx / (w * h)));
    this.allocate();
  }

  private allocate(): void {
    const gl = this.gl;
    this.freeTargets();
    const s = this.sceneScale();
    const w = Math.max(8, Math.round(this.canvas.width * s));
    const h = Math.max(8, Math.round(this.canvas.height * s));
    this.sceneTarget = createTarget(gl, w, h, this.formats.scene);
    this.history = [createTarget(gl, w, h, this.formats.scene), createTarget(gl, w, h, this.formats.scene)];
    this.historyValid = false;

    let bw = w >> 1;
    let bh = h >> 1;
    for (let i = 0; i < this.preset.bloomMips && bw >= 4 && bh >= 4; i++) {
      this.bloom.push(createTarget(gl, bw, bh, this.formats.bloom));
      bw >>= 1;
      bh >>= 1;
    }
    const src = this.bloom[Math.min(2, this.bloom.length - 1)];
    this.streakA = createTarget(gl, src.w, src.h, this.formats.bloom);
    this.streakB = createTarget(gl, src.w, src.h, this.formats.bloom);
    this.fringed = createTarget(gl, w, h, this.formats.scene);
    this.staged = createTarget(gl, w, h, this.formats.scene);
  }

  private freeTargets(): void {
    const gl = this.gl;
    for (const t of [this.sceneTarget, this.streakA, this.streakB, this.fringed, this.staged, ...this.bloom, ...this.history]) {
      if (t) destroyTarget(gl, t);
    }
    this.sceneTarget = this.streakA = this.streakB = this.fringed = this.staged = null;
    this.history = [];
    this.bloom = [];
    // A reading in flight belongs to the targets just destroyed.
    if (this.lightSync) gl.deleteSync(this.lightSync);
    this.lightSync = null;
  }

  /**
   * Where the star's image falls in the frame, for the marker that names it.
   * The picture finds the star along bent rays; this follows the same three
   * steps in closed form, well enough to put a bracket round it: the hole
   * pushes the image of anything behind it outwards (the point-lens formula),
   * the craft's speed shifts it towards the way the craft is going, and the
   * lens is turned to keep the centre of the frame where it was.
   */
  private locateStar(cam: CameraState, star: Vec3, vel: Vec3, hideInShadow = true): { x: number; y: number } | null {
    const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const scaled = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
    const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a: Vec3): Vec3 => scaled(a, 1 / Math.hypot(a[0], a[1], a[2]));

    const toStar: Vec3 = [star[0] - cam.pos[0], star[1] - cam.pos[1], star[2] - cam.pos[2]];
    // On the far side of the disk's plane, with gas on the line of sight: hidden.
    if (cam.pos[1] * star[1] < 0) {
      const t = cam.pos[1] / (cam.pos[1] - star[1]);
      const r = Math.hypot(cam.pos[0] + toStar[0] * t, cam.pos[2] + toStar[2] * t);
      if (r > 3 && r < 15) return null;
    }
    const range = Math.hypot(toStar[0], toStar[1], toStar[2]);
    const holeRange = Math.hypot(cam.pos[0], cam.pos[1], cam.pos[2]);
    const hole = scaled(cam.pos, -1 / holeRange);
    let dir = scaled(toStar, 1 / range);
    const cosOff = Math.max(-1, Math.min(1, dot(dir, hole)));
    let off = Math.acos(cosOff);   // angle between the star and the hole's centre
    const beyond = range * cosOff - holeRange;
    if (beyond > 0 && off > 1e-4) {
      const ring = (2 * beyond) / (holeRange * (holeRange + beyond));   // Einstein angle, squared
      const seen = (off + Math.sqrt(off * off + 4 * ring)) / 2;
      const side = unit(plus(dir, scaled(hole, -cosOff)));
      dir = plus(scaled(hole, Math.cos(seen)), scaled(side, Math.sin(seen)));
      off = seen;
      // Inside the shadow's edge the image is smeared along the photon ring: nothing to point at.
      if (hideInShadow && seen < 2.9 / holeRange) return null;
    }
    const speed = Math.hypot(vel[0], vel[1], vel[2]);
    if (speed > 0) {
      const toCraft = (d: Vec3): Vec3 => {
        const way = scaled(vel, 1 / speed);
        const gam = 1 / Math.sqrt(1 - speed * speed);
        const along = dot(d, way);
        return unit(scaled(plus(d, scaled(way, (gam - 1) * along + gam * speed)), 1 / (gam * (1 + speed * along))));
      };
      const fwd: Vec3 = [cam.mat[6], cam.mat[7], cam.mat[8]];
      const aim = toCraft(fwd);
      // The scene turns the lens from `fwd` to `aim`; this is that turn undone.
      const axis = cross(aim, fwd);
      const c = dot(fwd, aim);
      const d = toCraft(dir);
      dir = plus(plus(scaled(d, c), cross(axis, d)), scaled(axis, dot(axis, d) / (1 + c)));
    }
    const m = cam.mat;
    const depth = dir[0] * m[6] + dir[1] * m[7] + dir[2] * m[8];
    if (depth <= 0) return null;
    const x = (dir[0] * m[0] + dir[1] * m[1] + dir[2] * m[2]) / (depth * cam.tanFov * (this.canvas.width / this.canvas.height));
    const y = (dir[0] * m[3] + dir[1] * m[4] + dir[2] * m[5]) / (depth * cam.tanFov);
    return Math.abs(x) < 1 && Math.abs(y) < 1 ? { x, y } : null;
  }

  private draw(target: Target | null): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private pollTimer(): void {
    const gl = this.gl;
    if (!this.timerExt || !this.pendingQuery) return;
    if (!gl.getQueryParameter(this.pendingQuery, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(this.timerExt.GPU_DISJOINT_EXT)) {
      this.gpuMs = (gl.getQueryParameter(this.pendingQuery, gl.QUERY_RESULT) as number) / 1e6;
    }
    gl.deleteQuery(this.pendingQuery);
    this.pendingQuery = null;
  }

  /**
   * Draws a frame. `time` is the picture's clock (sped up or slowed by the settings), `wall` seconds on the wall clock,
   * slowed only while the picture comes to rest.
   */
  render(time: number, dtMs: number, pointerX: number, pointerY: number, wall = performance.now() / 1000): void {
    // Where the craft is on its orbit follows the real clock, counted from
    // deployment and not sped up: the same for everyone, whenever they look
    // (but for a wallpaper its host has paused: see holdClock).
    // A frozen capture uses the given starting position alone, to be repeatable.
    const mission = missionSeconds();
    const start = (this.cfg.orbitStart * Math.PI) / 180;
    this.orbitPhase = !this.cfg.orbit ? 0 : this.cfg.still ? start : (start + craftPhase(holeShot(this.cfg.shot), mission)) % (2 * Math.PI);

    const gl = this.gl;
    if (gl.isContextLost() || !this.sceneTarget) return;
    gl.bindVertexArray(this.vao);

    // Bake first: nothing else is worth drawing until the sky exists.
    if (!this.baker.done) {
      const tiles = this.cfg.syncBake ? 1e6 : this.baker.tilesPerFrame;
      this.baker.step(tiles);
      if (!this.baker.done) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
    }

    if (!this.started) {
      this.started = true;
      this.startFrame = this.frame;
      performance.mark('dsl:first-frame');
    }
    this.pollTimer();
    if (this.cfg.scale === 0 && this.fadeClock > 1) {
      this.dynres.setBudget(this.budgetMs());
      if (this.dynres.update(dtMs, this.timerExt ? this.gpuMs : null)) this.allocate();
    }
    const timing = this.timerExt && !this.pendingQuery;
    if (timing) {
      this.activeQuery = gl.createQuery();
      gl.beginQuery(this.timerExt!.TIME_ELAPSED_EXT, this.activeQuery!);
    }

    this.fadeClock += dtMs / 1000;
    this.frame++;
    const rawScene = this.sceneTarget;
    const still = this.cfg.still;
    // Temporal accumulation works in frames, but what the eye sees is time.
    // At low frame rates there are too few frames per second to hide the
    // per-frame sample shifts, so they are faded out below about 45 fps and
    // gone by 20 fps, where they would otherwise show as a slow pulse.
    this.frameMs += (Math.min(dtMs, 200) - this.frameMs) * 0.1;
    const temporal = still ? 0 : Math.min(1, Math.max(0, (1000 / this.frameMs - 20) / 25));
    const j = JITTER[this.frame % JITTER.length];
    const jitter = [j[0] * temporal, j[1] * temporal];
    const phase = still ? this.cfg.phase : LATTICE_PHASE[this.frame % LATTICE_PHASE.length] * temporal;
    const star = starState(mission, this.orbitPhase);
    const pulsar = this.cfg.scene === 'pulsar';
    const aspect = this.canvas.width / this.canvas.height;
    const dwarf = this.cfg.scene === 'dwarf';
    // The pair and the craft go round on the real clock; a frozen capture reads the given time instead.
    const pair = (this.dwarf = dwarf ? dwarfState(still ? time : mission) : null);
    if (pair) this.orbitPhase = pair.orbit;
    const built = (this.ring = this.cfg.scene === 'ring' ? ringState(still ? time : mission, isRingPost(this.cfg.shot) ? this.cfg.shot : 'floor') : null);
    if (built) this.orbitPhase = built.orbit;
    const away = pulsar || pair !== null || built !== null;   // anywhere but at the hole
    const cam = (this.camera = built ? ringCamera(built, aspect, this.cfg.zoom) : pair ? dwarfCamera(pair, aspect, this.cfg.zoom) : pulsar ? pulsarCamera(aspect, this.cfg.zoom) : computeCamera(time, pointerX, pointerY, aspect, this.cfg.shot, this.cfg.look, this.cfg.zoom, star.pos));
    // The star turns, and the craft goes round it, on the real clock; a frozen capture reads the given time instead.
    // (Read before the eye is turned to look at the craft: the craft is where the picture is taken from.)
    const field = (this.pulsar = pulsar ? pulsarState(still ? time : mission, cam.pos, !still) : null);
    if (field) this.orbitPhase = field.orbit;
    const eyeRange = Math.hypot(...cam.pos);
    const flatRange = Math.hypot(cam.pos[0], cam.pos[2]);
    // Step outside: the eye stands a few craft-lengths off and looks back at the craft. At the picture's scale
    // that is no distance at all, so the eye stays where the craft is and only the way it looks changes: turned
    // by `yaw` about the vertical and tipped by `pitch`.
    const craftTurn = new Float32Array(9);
    const craftEye: [number, number, number] = [0, 0, 0];
    if (this.chase) {
      const m = cam.mat;
      // The eye turns about the true vertical, square to the disk, and is counted from the way the picture itself
      // looks, levelled: stepping outside begins from behind the craft's own view.
      const U = [0, 1, 0];
      const flat = Math.hypot(m[6], m[8]) || 1;
      const F = [m[6] / flat, 0, m[8] / flat];
      const R = [F[1] * U[2] - F[2] * U[1], F[2] * U[0] - F[0] * U[2], F[0] * U[1] - F[1] * U[0]];
      const cy = Math.cos(this.chase.yaw), sy = Math.sin(this.chase.yaw);
      const cp = Math.cos(this.chase.pitch), sp = Math.sin(this.chase.pitch);
      const vf = [0, 1, 2].map((i) => cp * (cy * F[i] + sy * R[i]) - sp * U[i]);
      const vr = [0, 1, 2].map((i) => -sy * F[i] + cy * R[i]);
      const vu = [0, 1, 2].map((i) => sp * (cy * F[i] + sy * R[i]) + cp * U[i]);
      // The craft's own axes, in the picture's: it hangs behind its shield, which faces down at the disk and
      // leans towards the hole (see TILT in craft3d.ts).
      const st = Math.sin(TILT), ct = Math.cos(TILT);
      const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      // The craft itself faces the hole, not the middle of its picture, which is aimed a little to one side:
      // its belt then lies along its orbit, an engine at each end of the line it flies.
      const H = [-cam.pos[0] / flatRange, 0, -cam.pos[2] / flatRange];
      let axes = [[0, 1, 2].map((i) => st * H[i] - ct * U[i]), [0, 1, 2].map((i) => ct * H[i] + st * U[i]), [-H[2], 0, H[0]]];
      if (away) {
        // Away from the hole it flies as it does there, with the star where the hole was: the two cameras in
        // its belt look at the star along the same line of sight, fifteen degrees below the belt, the belt
        // lies along the way it is going, and the cap looks at the sky a quarter-turn away from the star.
        // A ball of mirror does not mind which side the heat is on.
        const S = cam.pos.map((v) => -v / eyeRange);
        // The way it goes: with the star's turning at the pulsar, along its own tilted orbit at the pair.
        const way = pair ? pair.heading : built ? built.frame[0] : [cam.pos[2] / flatRange, 0, -cam.pos[0] / flatRange];
        const slip = dot(way, S);
        const right = way.map((v, i) => v - slip * S[i]);
        const rl = Math.hypot(right[0], right[1], right[2]);
        for (let i = 0; i < 3; i++) right[i] /= rl;
        const up = [right[1] * S[2] - right[2] * S[1], right[2] * S[0] - right[0] * S[2], right[0] * S[1] - right[1] * S[0]];
        axes = [[0, 1, 2].map((i) => st * S[i] - ct * up[i]), [0, 1, 2].map((i) => ct * S[i] + st * up[i]), right];
      }
      for (let j = 0; j < 3; j++) {
        craftTurn[3 * j] = dot(vr, axes[j]);
        craftTurn[3 * j + 1] = dot(vu, axes[j]);
        craftTurn[3 * j + 2] = -dot(vf, axes[j]);
        craftEye[j] = -dot(vf, axes[j]) * this.chase.metres;
      }
      for (let i = 0; i < 3; i++) {
        m[i] = vr[i];
        m[3 + i] = vu[i];
        m[6 + i] = vf[i];
      }
    }

    // The instrument maps are measurements, not photographs: no lens effects on them.
    // Seen from outside, the picture behind the craft is the plain one.
    const view = this.cfg.view === 'chase' ? 0 : INSTRUMENTS.indexOf(this.cfg.view);
    const mapView = view > 0;
    // A mirror telescope has no colour fringes and no streaking lens: the pulsar's picture is taken without them.
    // Nor is the white dwarf's: its disk is small and very bright, and a streaking lens draws a bar across the frame from it.
    const plainLens = mapView || ((pulsar || pair !== null || built !== null) && !this.chase);

    // The craft the picture is taken from is itself in orbit, going the same
    // way round as the gas, at the speed of its radius.
    let craftVel: [number, number, number] = [0, 0, 0];
    // (Not when the craft is looked at from outside. Its speed, a fifth of light's, drags everything in the
    // picture a dozen degrees towards the way it is going: the hole is then not where the craft's bridge points,
    // nor the disk square under its shield, and the craft looks askew against its own surroundings.)
    if (this.cfg.motion && this.cfg.orbit && !this.chase && !away) {
      const flat = Math.hypot(cam.pos[0], cam.pos[2]);
      const v = orbitSpeed(CRAFT_RADIUS[holeShot(this.cfg.shot)]);
      craftVel = [(-cam.pos[2] / flat) * v, 0, (cam.pos[0] / flat) * v];
    }

    // The orbiting star. Its light is shifted by its own motion and by the
    // hole's gravity, the same way the disk's is: brighter and bluer coming
    // towards the camera, dimmer and redder going away.
    const toCam = [cam.pos[0] - star.pos[0], cam.pos[1] - star.pos[1], cam.pos[2] - star.pos[2]];
    const toCamLen = Math.hypot(toCam[0], toCam[1], toCam[2]);
    const closing = (star.heading[0] * toCam[0] + star.heading[1] * toCam[1] + star.heading[2] * toCam[2]) / toCamLen;
    const starShift = (Math.sqrt(1 - star.speed * star.speed) / (1 - star.speed * closing)) * Math.sqrt(1 - 1 / Math.hypot(...star.pos));
    let starColor: [number, number, number] = [0, 0, 0];
    if (view === 0) {
      // A sun-like star here outshines the dust deck about a hundredfold in its
      // one pixel. The picture carries only a few times white: any more and the
      // clipped core spreads into a flat disc that the upscale and the lens
      // passes then dent. The faint skirt round the core carries the rest.
      const power = Math.min(6, 4 * Math.pow(starShift, 4));
      const warm = Math.max(0, Math.min(1, (starShift - 0.6) / 0.7)); // 0 reddened, 1 blued
      starColor = [power, power * (0.74 + 0.16 * warm), power * (0.5 + 0.5 * warm)];
    } else if (view === 1) {
      starColor = linePalette(starShift).map((c) => c * 1.6) as [number, number, number];
    } else if (view === 2) {
      starColor = heatPalette(5800 * starShift).map((c) => c * 1.6) as [number, number, number];
    }
    // The X-ray monitor sees nothing: a star's own X-rays are a millionth of its light.

    // Twice an orbit the star goes through the disk. The gas it strikes is
    // shock-heated and flares, brightest in X-rays, then fades over an hour or
    // two as the patch spreads; it is carried round under the star, which
    // goes round at the same rate as the gas at its radius.
    const struck = star.sinceCrossing;
    const flash = Math.min(1, struck / 90) * Math.exp(-struck / 2400);
    const flashSize = 0.3 + 1.1 * (1 - Math.exp(-struck / 2400));
    const flat = Math.hypot(star.pos[0], star.pos[2]) || 1;
    const starRadius = Math.hypot(star.pos[0], star.pos[1], star.pos[2]);
    const flashAt = [(star.pos[0] / flat) * starRadius, 0, (star.pos[2] / flat) * starRadius];

    // SLV-2 (limb) can see SLV-1 go by on the inner orbit.
    let craftDir: [number, number, number] = [0, 0, 1];
    let craftColor: [number, number, number] = [0, 0, 0];
    this.companion = null;
    if (this.cfg.shot === 'limb' && this.cfg.orbit && !away) {
      const p = companionPosition(mission);
      const v = [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
      const range = Math.hypot(v[0], v[1], v[2]);
      craftDir = [v[0] / range, v[1] / range, v[2] / range];
      // Disk light glancing off the other craft's sheet. By the arithmetic it
      // would be far too faint to see; it is shown on purpose as a small star,
      // about as bright as the brightest real one in the frame when it is far
      // off and a few times brighter as it passes, with a slow shimmer as the
      // sheet turns in the light.
      const shimmer = 1 + 0.2 * Math.sin(time * 0.9);
      const glint = Math.min(0.45, Math.max(0.1, 3.5 / (range * range))) * shimmer;
      // Each instrument sees the other craft in its own way.
      if (view === 0) {
        // The imager: disk light glancing off the sheet.
        craftColor = [glint, glint * 0.9, glint * 0.78];
      } else if (view === 1) {
        // The line-shift map: that same reflected light, moved by how fast the
        // two craft are closing or parting along the line between them.
        const tangent = (q: ArrayLike<number>): [number, number] => {
          const r = Math.hypot(q[0], q[2]);
          const speed = orbitSpeed(Math.hypot(q[0], q[1], q[2]));
          return [(-q[2] / r) * speed, (q[0] / r) * speed];
        };
        const [ax, az] = tangent(p);
        const [bx, bz] = tangent(cam.pos);
        const parting = (ax - bx) * craftDir[0] + (az - bz) * craftDir[2];
        craftColor = linePalette(1 - parting).map((c) => c * glint * 1.6) as [number, number, number];
      } else if (view === 2) {
        // The thermal map: the sheet sits at a few hundred kelvin, colder than
        // anything else in the frame, so it is a faint point at the cold end.
        craftColor = [0.05 * glint, 0, 0.25 * glint];
      }
      // The X-ray monitor: nothing. The craft neither shines nor reflects there.
      const m = cam.mat;
      const depth = v[0] * m[6] + v[1] * m[7] + v[2] * m[8];
      if (depth > 0) {
        const aspect = this.canvas.width / this.canvas.height;
        const x = (v[0] * m[0] + v[1] * m[1] + v[2] * m[2]) / (depth * cam.tanFov * aspect);
        const y = (v[0] * m[3] + v[1] * m[4] + v[2] * m[5]) / (depth * cam.tanFov);
        if (Math.abs(x) < 1 && Math.abs(y) < 1) this.companion = { x, y, range };
      }
    }

    // Stars and glints are points: their size is set in display pixels, not in
    // the scene's own. Drawn a fixed number of scene pixels wide, they doubled
    // in width, and quadrupled in light, each time dynamic resolution halved
    // the scene. Below about two thirds of full resolution a point cannot be
    // drawn any narrower without falling between samples, so from there it
    // keeps its width in scene pixels and is dimmed to carry the same light.
    const sceneScale = Math.min(1, rawScene.w / this.canvas.width);
    const pointWidth = Math.max(sceneScale, 0.6875);
    const pointGain = (sceneScale / pointWidth) ** 2;

    this.vesper = away ? null : this.locateStar(cam, star.pos, craftVel);
    // Which other craft to mark: SLV-2 sees SLV-1 close by, as a glint.
    this.pulsarAt = null;
    if (pulsar && this.chase) {
      const m = cam.mat;
      const along = (i: number): number => -(m[i] * cam.pos[0] + m[i + 1] * cam.pos[1] + m[i + 2] * cam.pos[2]) / eyeRange;
      const ahead = along(6);
      const x = along(0) / (ahead * cam.tanFov * aspect), y = along(3) / (ahead * cam.tanFov);
      if (ahead > 0 && Math.abs(x) < 1 && Math.abs(y) < 1) this.pulsarAt = { x, y };
    }
    this.craft = [];
    if (this.companion) this.craft.push({ name: 'SLV-1', ...this.companion });

    // --- scene (HDR, scaled resolution)
    this.scene
      .use()
      .f2('uRes', rawScene.w, rawScene.h)
      .f1('uTime', time)
      .f1('uFrame', this.cfg.still ? 0 : this.frame)
      .f3('uCamPos', cam.pos)
      .m3('uCam', cam.mat)
      .f1('uTanFov', cam.tanFov)
      .i1('uView', view)
      .f4('uFlash', [flashAt[0], flashAt[1], flashAt[2], flash])
      .f1('uFlashSize', flashSize)
      .f3('uCraftDir', craftDir)
      .f3('uCraftColor', craftColor)
      .f3('uStarPos', star.pos)
      .f3('uStarColor', starColor)
      .f2('uSkyTurn', Math.cos(this.orbitPhase), Math.sin(this.orbitPhase))
      .f1('uNebula', this.cfg.nebula)
      .f1('uStars', this.cfg.stars)
      .f1('uSkyGain', cam.skyGain)
      .f1('uDoppler', this.cfg.doppler)
      .f1('uAmber', this.cfg.amber)
      .f1('uStreaks', this.cfg.streaks)
      .f1('uThick', this.cfg.thick)
      .f1('uOrbitR', CRAFT_RADIUS[holeShot(this.cfg.shot)])
      .f3('uCraftVel', craftVel)
      .f1('uHorizonGlow', this.cfg.horizonGlow)
      .f2('uJitter', jitter[0], jitter[1])
      .f1('uLatticePhase', phase)
      .f1('uDustDetail', this.cfg.dustDetail)
      .f1('uPixAngle', (2 * cam.tanFov) / rawScene.h)
      .f2('uPoint', pointWidth, pointGain)
      .tex('uEnv', 0, gl.TEXTURE_CUBE_MAP, this.baker.texture)
      .tex('uNoise', 1, gl.TEXTURE_3D, this.noise);
    if (pair) {
      // What the white dwarf's light, and the belt's, would heat a surface that faces it to, one separation
      // off, if half of it is soaked up.
      const warming = (0.5 * (WATTS.dwarf + WATTS.belt)) / (4 * Math.PI * 5.670374e-8 * (SEPARATION_KM * 1000) ** 2);
      this.scene
        .f2('uPair', Math.cos(pair.turn), Math.sin(pair.turn))
        .f1('uMu', MU)
        .f1('uL1', L1)
        .f1('uPhi', ROCHE_SURFACE)
        .f1('uG0', DONOR_POLE_GRAVITY)
        .f3('uDisk', [DISK.in, DISK.out, 0.3])
        .f2('uDiskT', PAIR.diskKelvin[0], Math.log(PAIR.diskKelvin[1] / PAIR.diskKelvin[0]) / Math.log(DISK.out / DISK.in))
        .f1('uWd', WD_RADIUS)
        .f3('uKelvin', [PAIR.wdKelvin, PAIR.donorKelvin, PAIR.spotKelvin])
        .f1('uIrr', warming)
        .f3v('uStream', STREAM)
        .f1v('uRing', pair.rings)
        .f1('uRingStep', RING_STEP)
        .f2('uFlicker', pair.flicker[0], pair.flicker[1])
        .f1('uSpeedC', PAIR_SPEED / 299792458)
        .f1('uGain', 20)
        .f1('uThick', DISK.thick)
        .tex('uFlow', 2, gl.TEXTURE_2D, this.flow)
        .f3('uFlowBox', [FLOW_MAP.x0, FLOW_MAP.z0, FLOW_MAP.span])
        .f1('uClock', (still ? time : mission) % 4000)
        .f1('uStars', 0.5)
        .f1('uNebula', 0.03);
    }
    if (built) {
      this.scene
        .m3('uLevel', new Float32Array([...built.frame[0], ...built.frame[1], ...built.frame[2]]))
        .f4('uCraft', [built.rho, built.axial, built.k, built.kShade])
        .f4('uRing', [RING.radius, RING.width / 2, RING.wall, 1 / BROADEST])
        .f4('uShade', [SHADES.radius, SHADES.width / 2, SHADES.count, built.shade])
        .f1('uPenumbra', PENUMBRA)
        .f1v('uOffsets', built.offsets)
        // The star's disc is drawn a few times white and no more: the lens's skirt and the bloom carry the rest.
        .f3('uSun', [SUN.radius, 60, built.post === 'under' ? 0 : built.lit])
        .f4('uEngine', [ENGINES.spacing, built.engine, ENGINES.flame, STARLIGHT])
        .f1('uGain', 0.5 * built.open)
        .f1('uDrift', built.drift)
        .f3('uCraftVel', built.velocity)
        .f2('uSpin', SPIN_RATE, SHADE_RATE)
        // In the ring's shadow the exposure is long, and the sky comes out as a long exposure shows it.
        .f1('uStars', built.post === 'under' ? 1 : 0.5)
        .f1('uNebula', built.post === 'under' ? 0.22 : 0.03);
    }
    if (field) {
      const { axis } = field;
      const depth = -(cam.mat[6] * cam.pos[0] + cam.mat[7] * cam.pos[1] + cam.mat[8] * cam.pos[2]);
      const c = Math.cos(field.spin), s = Math.sin(field.spin);
      // The radio beam leaves along the magnetic axis, a degree and a half wide: the craft is in it only
      // while a pole points at it, a tenth of a second in each turn.
      // Columns: two axes across the magnetic axis, then the axis, each turned about y by the spin.
      const sa = Math.hypot(axis[0], axis[2]), ca = axis[1];
      this.scene
        .i1('uTurn', field.turn)
        .f1('uPhase', field.phase)
        .f1('uPulseWidth', PULSE_SIGMA / SEEN_PERIOD)
        .m3('uMag', new Float32Array([ca * c, -sa, -ca * s, s, 0, c, sa * c, ca, -sa * s]))
        .f1('uFieldGlow', 0.22 * this.cfg.field)
        .f1('uBeam', 0.012 * this.cfg.beam)
        // Seen from outside the craft, through an ordinary lens, the star is a point: far too small to show
        // a disc from where the craft really is, and far brighter than anything the craft is lit to.
        .f1('uFar', this.chase ? 600 : 0)
        // The telescope's own picture is taken from so far that its rays are parallel: they are started from a
        // plane through the eye, scaled so that the star keeps the size the lens gives it.
        .f1('uDepth', depth)
        // What its mirror's width smears a point into, as so many of this frame's pixels across the star.
        .f1('uBlur', this.chase ? 0 : (TELESCOPE.blur * CRAFT_RANGE) / (((2 * cam.tanFov) / rawScene.h) * depth))

        .f1('uStars', 0.5)
        .f1('uNebula', 0.07);
    }
    this.draw(rawScene);

    // --- temporal accumulation
    const camNow = [...cam.pos, cam.mat[6], cam.mat[7], cam.mat[8], cam.tanFov];
    let motion = 0;
    if (this.prevCam) for (let i = 0; i < camNow.length; i++) motion += Math.abs(camNow[i] - this.prevCam[i]);
    this.prevCam = camNow;
    // History is not reprojected, so lean on the new frame while the camera travels.
    // The history weight is set by elapsed time, not by frame count: a fixed
    // per-frame weight that is right at 60 fps makes the image trail behind by
    // most of a second at 15 fps, and motion then advances in visible lurches.
    const settle = 1 - Math.exp(-Math.min(dtMs, 200) / 190);
    // The pulsar's field turns a degree a frame, and history is not turned with it: lean on the new frame there,
    // or every field line trails a smear behind it.
    // (At the ring the floor runs past every craft in orbit, and history would smear it; the craft on the wall
    // goes round with the floor, its picture stands still but for the weather, and it can lean on history as at the hole.)
    const blend = still || !this.historyValid ? 1 : Math.min(0.7, Math.max(pulsar ? 0.4 : pair ? 0.25 : built ? (built.post === 'wall' ? 0 : 0.45) : 0, settle + motion * 12));
    const sceneT = this.history[this.frame & 1];
    this.taa
      .use()
      .tex('uCurrent', 0, gl.TEXTURE_2D, rawScene.tex)
      .tex('uHistory', 1, gl.TEXTURE_2D, this.history[(this.frame + 1) & 1].tex)
      .f2('uTexel', 1 / rawScene.w, 1 / rawScene.h)
      .f1('uBlend', blend);
    this.draw(sceneT);
    this.historyValid = true;

    // --- the craft, when it is looked at from outside. It goes into the frame as light, before the lens and
    // the film, so that everything after this falls on the craft and the picture alike. The accumulated frame
    // itself stays clean: it is next frame's history.
    let shown = sceneT;
    // (Development builds only, for now: a release build leaves the craft's model out altogether.)
    if (this.chase && this.staged) {
      this.craftLayer ??= createCraftLayer(gl, this.formats.scene, pulsar ? 'SLV-03' : pair ? 'SLV-04' : built ? 'SLV-05' : undefined);
      // From the craft the star is a point. Its glint in a mirror is as wide as the mirror is uneven.
      const star = pulsar ? 0.03 : pair ? 0.06 : built ? 0.05 : undefined;
      // In the ring the craft is lit as the floor is, and opened up for the dark by as much as the picture is.
      const ring = built
        ? {
            rho: built.rho,
            k: -built.k,
            halfWidth: RING.width / 2,
            axial: built.axial,
            // In a shade's shadow, or outside in the ring's own, no sunlight; the floor under it is in the same.
            sun: built.post === 'under' ? 0 : built.lit,
            shade: built.shade,
            // By night the lit stretches of the arch (ring.frag.glsl's RINGSHINE). Outside, the ring's back, which
            // fills half the sky there: starlight, and more than that the glow of its engines' flames along the rims.
            ambient: built.post === 'under' ? STARLIGHT * 0.7 : 0.0014,
          }
        : undefined;
      this.craftLayer.lay({ turn: craftTurn, eye: craftEye, metres: this.chase.metres, tanFov: cam.tanFov, craft: away || this.cfg.shot !== 'arc' ? 2 : 1, time: wall % 3600, star, track: pulsar ? 0.3 : pair ? 0.5 : 0.8, ring, open: built ? built.open : 1 }, sceneT, this.staged, CRAFT_GAIN);
      gl.bindVertexArray(this.vao);
      shown = this.staged;
    }

    // --- bloom: progressive downsample, then additive tent upsample
    this.down.use();
    let src = shown;
    this.bloom.forEach((dst, i) => {
      this.down.tex('uTex', 0, gl.TEXTURE_2D, src.tex).f2('uTexel', 1 / src.w, 1 / src.h).f1('uKaris', i === 0 ? 1 : 0);
      this.draw(dst);
      src = dst;
    });

    // --- anamorphic streak from a mid mip (read before the upsample pass overwrites it)
    const mid = this.bloom[Math.min(2, this.bloom.length - 1)];
    this.streak.use().tex('uTex', 0, gl.TEXTURE_2D, mid.tex).f2('uStep', 1.6 / mid.w, 0).f1('uThreshold', 2.2);
    this.draw(this.streakA);
    this.streak.tex('uTex', 0, gl.TEXTURE_2D, this.streakA!.tex).f2('uStep', 5.5 / mid.w, 0).f1('uThreshold', 0);
    this.draw(this.streakB);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.up.use();
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const from = this.bloom[i];
      this.up.tex('uTex', 0, gl.TEXTURE_2D, from.tex).f2('uTexel', 1 / from.w, 1 / from.h);
      this.draw(this.bloom[i - 1]);
    }
    gl.disable(gl.BLEND);

    // --- the lens's colour fringes, at scene resolution. The accumulated
    // frame itself stays clean: it is next frame's history.
    const chroma = plainLens ? 0 : this.cfg.chroma;
    let graded = shown;
    if (chroma > 0 && this.fringed) {
      this.fringe
        .use()
        .tex('uTex', 0, gl.TEXTURE_2D, shown.tex)
        .f1('uAspect', this.canvas.width / this.canvas.height)
        .f1('uChroma', chroma);
      this.draw(this.fringed);
      graded = this.fringed;
    }

    // --- composite to the backbuffer at display resolution
    const fade = this.cfg.still || this.cfg.fadeIn === 0 ? 1 : smooth(this.fadeClock / this.cfg.fadeIn);
    this.composite
      .use()
      .tex('uScene', 0, gl.TEXTURE_2D, graded.tex)
      .tex('uBloom', 1, gl.TEXTURE_2D, this.bloom[0].tex)
      .tex('uStreak', 2, gl.TEXTURE_2D, this.streakB!.tex)
      .tex('uVeil', 3, gl.TEXTURE_2D, this.bloom[this.bloom.length - 1].tex)
      .f1('uFlareAmt', plainLens ? 0 : this.cfg.flare)
      .f1('uShadowHold', this.cfg.shadowHold)
      .f1('uDof', this.cfg.dof)
      .f1('uGrain', mapView ? this.cfg.grain * 0.3 : this.cfg.grain)
      .f2('uSceneTexel', 1 / sceneT.w, 1 / sceneT.h)
      .f2('uRes', this.canvas.width, this.canvas.height)
      .f1('uFrame', this.cfg.still ? 0 : this.frame)
      .f1('uExposure', mapView ? 1.15 : this.cfg.exposure)
      .f1('uFade', fade)
      .f1('uHdrPeak', this.hdrOutput ? this.cfg.hdrPeak : 1)
      .f1('uBloomAmt', mapView ? 0 : 0.032 * (6 / this.bloom.length))
      .f1('uStreakAmt', plainLens ? 0 : 0.13)
      .f1('uSharpen', sceneT.w < this.canvas.width ? 0.22 : 0);
    this.draw(null);
    if (this.measureLight) this.sampleLight();

    if (timing) {
      gl.endQuery(this.timerExt!.TIME_ELAPSED_EXT);
      this.pendingQuery = this.activeQuery;
      this.activeQuery = null;
    }
  }

  /**
   * Reads the mean brightness of the frame from the smallest bloom level,
   * every sixth frame. The pixels go to a buffer on the GPU and are fetched a
   * few frames later, once a fence says they are ready, so the read never
   * stalls the pipeline the way a direct readPixels would.
   */
  private sampleLight(): void {
    const gl = this.gl;
    const t = this.bloom[this.bloom.length - 1];
    if (!t) return;
    if (this.lightSync) {
      const state = gl.clientWaitSync(this.lightSync, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(this.lightSync);
      this.lightSync = null;
      if (state === gl.WAIT_FAILED || !this.lightPbo) return;
      const px = new Float32Array(this.lightSize);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.lightPbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      const mean = sum / (px.length / 4);
      if (Number.isFinite(mean)) this.light = mean;
      return;
    }
    if (++this.lightFrame % 6 !== 0) return;
    const size = t.w * t.h * 4;
    if (!this.lightPbo || size !== this.lightSize) {
      if (this.lightPbo) gl.deleteBuffer(this.lightPbo);
      this.lightPbo = gl.createBuffer();
      this.lightSize = size;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.lightPbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, size * 4, gl.STREAM_READ);
    } else {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.lightPbo);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.lightSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  /** Blocks until the GPU has finished everything issued so far (profiling only). */
  finish(): void {
    // gl.finish() does not wait in Chrome (commands are queued to another
    // process); reading a pixel back does.
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  dispose(): void {
    const gl = this.gl;
    this.freeTargets();
    this.baker.dispose();
    this.craftLayer?.dispose();
    this.craftLayer = null;
    gl.deleteTexture(this.noise);
    gl.deleteTexture(this.flow);
    for (const p of [this.scene, this.down, this.up, this.streak, this.composite, this.taa]) p.dispose();
    if (this.pendingQuery) gl.deleteQuery(this.pendingQuery);
    gl.deleteVertexArray(this.vao);
  }
}

function smooth(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}
