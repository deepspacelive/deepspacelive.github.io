import { isRingPost, type RingPost } from './scene/ring';
export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityPreset {
  /** Backbuffer pixel cap (post-processing runs at this size). */
  maxCanvasPx: number;
  /** Scene pass pixel cap; dynamic resolution scales below it. */
  maxScenePx: number;
  cubeSize: number;
  nebulaSteps: number;
  bhSteps: number;
  /** Volume samples per integration step inside the accretion disk slab. */
  diskSamples: number;
  /** Volume samples allowed per integration step; near-camera dust uses the most. */
  diskMaxSamples: number;
  /** Finest spacing between dust samples, right in front of the camera (world units). */
  diskNearSpacing: number;
  /** Widest spacing between dust samples (world units). */
  diskSpacing: number;
  /** Sample spacing per unit of distance from the camera. */
  diskLod: number;
  /** Height between sample levels, in slab half-thicknesses. */
  diskZStep: number;
  /** Transmittance below which a ray counts as blocked and stops. */
  diskCutoff: number;
  /** Octaves of dust detail, from cloud-sized lumps down to grit. */
  diskClumpOctaves: number;
  diskOctaves: number;
  starLayers: number;
  bloomMips: number;
}

export const PRESETS: Record<QualityName, QualityPreset> = {
  low: {
    maxCanvasPx: 2.1e6, maxScenePx: 0.95e6, cubeSize: 512, nebulaSteps: 28,
    bhSteps: 84, diskSamples: 1, diskMaxSamples: 10, diskNearSpacing: 0.07, diskSpacing: 0.13, diskLod: 0.042, diskZStep: 0.2, diskCutoff: 0.03, diskClumpOctaves: 3, diskOctaves: 3, starLayers: 2, bloomMips: 5,
  },
  medium: {
    maxCanvasPx: 3.7e6, maxScenePx: 2.1e6, cubeSize: 1024, nebulaSteps: 36,
    bhSteps: 118, diskSamples: 2, diskMaxSamples: 20, diskNearSpacing: 0.045, diskSpacing: 0.13, diskLod: 0.042, diskZStep: 0.2, diskCutoff: 0.03, diskClumpOctaves: 4, diskOctaves: 4, starLayers: 3, bloomMips: 6,
  },
  high: {
    maxCanvasPx: 8.3e6, maxScenePx: 3.7e6, cubeSize: 1024, nebulaSteps: 44,
    bhSteps: 156, diskSamples: 2, diskMaxSamples: 40, diskNearSpacing: 0.03, diskSpacing: 0.13, diskLod: 0.042, diskZStep: 0.2, diskCutoff: 0.03, diskClumpOctaves: 5, diskOctaves: 4, starLayers: 3, bloomMips: 6,
  },
  ultra: {
    maxCanvasPx: 14.8e6, maxScenePx: 8.3e6, cubeSize: 2048, nebulaSteps: 56,
    bhSteps: 224, diskSamples: 3, diskMaxSamples: 64, diskNearSpacing: 0.018, diskSpacing: 0.13, diskLod: 0.042, diskZStep: 0.2, diskCutoff: 0.03, diskClumpOctaves: 6, diskOctaves: 5, starLayers: 3, bloomMips: 7,
  },
};

export interface Theme {
  nebulaA: [number, number, number];
  nebulaB: [number, number, number];
  nebulaCore: [number, number, number];
  accent: [number, number, number];
}

export const THEMES: Record<string, Theme> = {
  abyss: { nebulaA: [0.02, 0.26, 0.50], nebulaB: [0.52, 0.06, 0.30], nebulaCore: [1.0, 0.55, 0.28], accent: [0.15, 0.95, 0.80] },
  orchid: { nebulaA: [0.34, 0.10, 0.60], nebulaB: [0.08, 0.22, 0.62], nebulaCore: [1.0, 0.42, 0.62], accent: [0.85, 0.35, 1.0] },
  ember: { nebulaA: [0.55, 0.14, 0.05], nebulaB: [0.10, 0.20, 0.40], nebulaCore: [1.0, 0.75, 0.40], accent: [1.0, 0.45, 0.12] },
};

/** The instruments whose picture can be put on screen, in the order the shader numbers them. */
export const INSTRUMENTS = ['wfi', 'spm', 'tir', 'xrm'] as const;
/** One more view is not an instrument's: the craft itself, seen from outside it. */
export type ViewName = (typeof INSTRUMENTS)[number] | 'chase';
/** Every view that can be picked. */
export const VIEWS: readonly ViewName[] = [...INSTRUMENTS, 'chase'];

export interface Config {
  quality: QualityName | 'auto';
  theme: string;
  seed: number;
  /** Frame-rate cap; 0 follows the display. */
  fps: number;
  exposure: number;
  /** Animation speed multiplier. */
  speed: number;
  /** Fixed scene scale (0..1]; 0 enables dynamic resolution. */
  scale: number;
  parallax: boolean;
  /**
   * How much of the nebula's glow shows: 1 is as baked, 0 leaves only stars.
   * The default is 0, which is the honest value. A bright emission nebula has
   * a surface brightness around 1e-5 W/m2/sr; the dust deck the exposure is
   * set for, lit by the inner disk, is around 1e5. Ten orders of magnitude.
   */
  nebula: number;
  /**
   * How much of the stars' light shows: 1 is a long-exposure sky, lower leaves
   * only the brightest. The default is what the exposure allows. A star's
   * light lands in about one pixel (4.7e-7 sr here), so a star of flux F reads
   * like a surface of brightness F / 4.7e-7. Even in the densest star cluster
   * known, a million stars per cubic parsec, the few nearest sun-like stars in
   * the frame reach about magnitude -10 (3e-4 W/m2), which reads as 6e2
   * against the deck's 6e4 to 1e5: about one per cent of white. Everything
   * fainter is lost. 0.01 puts the brightest star in the frame at that level
   * (measured on the rendered picture); the default is three times that, chosen
   * by eye so that a few more points show and the turning of the sky can be seen.
   */
  stars: number;
  /** Dev and curiosity: hours to look ahead of the real clock (negative looks back). Every orbit moves with it. */
  ahead: number;
  /** Show what the craft's own speed does to the view: aberration and the colour and brightness shift. */
  motion: boolean;
  /** Let the sky turn as the craft goes round its orbit. */
  orbit: boolean;
  /** Added to where the craft is on its orbit, in degrees; with `still` it is the whole position. */
  orbitStart: number;
  /** Doppler/redshift asymmetry of the disk: 0 = film look, 1 = physically lopsided. */
  doppler: number;
  /** Extra reddening of the lit gas, as dust would add, on top of the colour its own temperature gives it: 0 is physical, 1 the old amber look. */
  amber: number;
  /**
   * The gas's texture. 0 is billowing clouds, lit from the core, each casting a shadow. That is how dust
   * clouds look and not how this gas would, but the shadows are what give the deck its scale. 1 is closer
   * to what such a disk should show:
   * turbulence sheared out into fine streaks along the orbit, thickness-sized eddies that slide past each
   * other as the inner gas overtakes the outer, and brightness that follows temperature instead of shadow.
   * The default, 0.7, was set by eye for the thin disk: mostly streaks and eddies, with enough of the
   * clumps and their shadows left to give the sheet some relief.
   */
  streaks: number;
  /**
   * The disk's thickness, against the one the picture was composed with. At 1 the gas stands about 1.6%
   * of its radius high, which is what makes a deck of billows to fly over. Gas at a few thousand kelvin
   * could not hold itself up that far: its own pressure supports about a ten-thousandth of the radius,
   * a sheet thinner in proportion than paper. Lower values go towards that; the default, 0.15, is as thin
   * as still shows the gas's texture in relief from the craft that fly low over it.
   */
  thick: number;
  /** Strength of lens flare (veiling glow, streak, ghosts); 0 disables it. */
  flare: number;
  /** Strength of the faint cold rim around the shadow (artistic, not physical). */
  horizonGlow: number;
  /** How much lens flare is kept out of the black hole's shadow: 0 = physical lens, 1 = pure black. */
  shadowHold: number;
  /** Dust detail filter: lower is crisper but shimmers as the dust moves, higher is smoother and steadier. */
  dustDetail: number;
  /** Film grain strength; it changes every frame, so high values read as a faint tremble on dark, smooth areas. */
  grain: number;
  /** Lateral chromatic aberration: colour fringing that grows towards the frame edges; 0 disables it. */
  chroma: number;
  /** Depth-of-field blur on dust right in front of the camera; 0 disables it. */
  dof: number;
  /** Background ambience synthesised by the built-in Loopromeda engine. */
  sound: boolean;
  /** Ambience volume, 0..1. */
  volume: number;
  /** Spectrogram and stereo phase scope of the ambience, in a small panel bottom-left. */
  scopes: boolean;
  /** HDR display output: `auto` uses it when the browser and the display support it. */
  hdr: 'auto' | 'on' | 'off';
  /** Brightest HDR highlight, as a multiple of SDR white. */
  hdrPeak: number;
  debug: boolean;
  /** Show the panels: title bar, observer card, copyright line, and the control panel where that is on. They fade away while the pointer is still. */
  ui: boolean;
  /** Start time in seconds, for reproducible captures. */
  time: number;
  /** Freeze animation at `time`. */
  still: boolean;
  /** Bake the whole nebula in the first frame instead of time-slicing it. */
  syncBake: boolean;
  /** What is being observed: the black hole and its disk, the pulsar, or the white dwarf and the star it feeds on. */
  scene: 'hole' | 'pulsar' | 'dwarf' | 'ring';
  /** Pulsar: the magnetosphere and the beams drawn over the picture. Neither shows in visible light, so both are off unless asked for. */
  field: number;
  beam: number;
  /** Whose picture is shown: the craft low over the disk on the close orbit, or the one on the next orbit out. */
  shot: 'arc' | 'limb' | RingPost;
  /** Which instrument's picture is shown: the imager, the line-shift map, the thermal map or the X-ray map. */
  view: ViewName;
  /**
   * Seen from outside (`view=chase`): where the eye first stands round the craft, as `eye=<yaw>,<pitch>,<metres>`
   * (radians round and up, and how far off). Left out, each system's own.
   */
  eye: [number, number, number] | null;
  /** Seconds without pointer movement before every panel fades out; 0 keeps them. */
  uiFade: number;
  /** Show the observer craft's card (bottom left). */
  probe: boolean;
  /** The control panel. On while developing; a build shows it only when asked (`controls=1`). */
  controls: boolean;
  /**
   * The page is a desktop picture (`wall=1`, from the Mac app): the panels say what is on screen, nothing in them
   * can be pressed, and they never fade. `inset` (`inset=top,right,bottom,left`, CSS pixels) is the part of each
   * edge the system's own bars take: the menu bar and the Dock. The app updates it as `--safe-top` and the rest.
   */
  wall: boolean;
  inset: [number, number, number, number];
  /**
   * With `wall`: darken the sky a little under the top inset (`scrim=1`, from the Android app), so that a phone's
   * clock and status icons stay legible over the bright parts of the picture.
   */
  scrim: boolean;
  /** Seconds the picture takes to fade in from black at the start (`fadein`); 0 shows it at once, as a still wants. */
  fadeIn: number;
  /** Dev capture aids: aim the camera at a subject and narrow the field of view. */
  look: '' | 'hole' | 'star';
  zoom: number;
  /** Dev: do not run by itself; a recorder steps one 60 fps frame at a time (`__spaceliveStep`). */
  capture: boolean;
  /** Dev: per-key overrides of the quality preset, e.g. `?p_bhSteps=120`, for profiling. */
  presetOverrides: Partial<QualityPreset>;
  /** Dev: fixed dust-lattice phase (0..1) for a `still` frame, to measure frame-to-frame variation. */
  phase: number;
}

export const DEFAULTS: Config = {
  quality: 'ultra',
  theme: 'abyss',
  seed: 0,
  fps: 60,
  exposure: 3.67,
  speed: 0.05,
  scale: 0,
  parallax: false,
  nebula: 0,
  stars: 0.03,
  ahead: 0,
  motion: true,
  orbit: true,
  orbitStart: 0,
  doppler: 1,
  amber: 0,
  streaks: 0.7,
  thick: 0.15,
  flare: 0.9,
  horizonGlow: 0.45,
  shadowHold: 0.07,
  dof: 0,
  grain: 2.34,
  chroma: 2.68,
  dustDetail: 0.37,
  sound: true,
  volume: 0.6,
  scopes: true,
  hdr: 'auto',
  hdrPeak: 11.6,
  debug: false,
  ui: true,
  time: 0,
  still: false,
  syncBake: false,
  scene: 'hole',
  field: 0,
  beam: 0,
  shot: 'limb',
  view: 'wfi',
  eye: null,
  probe: true,
  controls: import.meta.env.DEV,
  wall: false,
  inset: [0, 0, 0, 0],
  scrim: false,
  fadeIn: 3.5,
  uiFade: 8,
  look: '',
  zoom: 1,
  capture: false,
  presetOverrides: {},
  phase: 0,
};

const QUALITIES = ['auto', 'low', 'medium', 'high', 'ultra'];

/** The eye's place round the craft, `<yaw>,<pitch>,<metres>`, held within what dragging and zooming allow. */
function eyeAt(v: string | null): [number, number, number] | null {
  const [yaw, pitch, metres] = (v ?? '').split(',').map(Number);
  if (![yaw, pitch, metres].every(Number.isFinite)) return null;
  return [yaw, Math.max(-1.45, Math.min(1.45, pitch)), Math.max(11, Math.min(400, metres))];
}

function num(v: string | null, fallback: number, min: number, max: number): number {
  if (v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Reads overrides from the query string, e.g. `?quality=high&fps=30&theme=orchid`. */
export function loadConfig(search = location.search): Config {
  const q = new URLSearchParams(search);
  const flag = (k: string, d: boolean) => (q.has(k) ? q.get(k) !== '0' && q.get(k) !== 'false' : d);
  const wall = flag('wall', false);
  const quality = q.get('quality') ?? '';
  const theme = q.get('theme') ?? '';
  return {
    quality: (QUALITIES.includes(quality) ? quality : DEFAULTS.quality) as Config['quality'],
    theme: theme in THEMES ? theme : DEFAULTS.theme,
    seed: num(q.get('seed'), DEFAULTS.seed, 0, 1e9),
    fps: num(q.get('fps'), DEFAULTS.fps, 0, 240),
    exposure: num(q.get('exposure'), DEFAULTS.exposure, 0.1, 8),
    speed: num(q.get('speed'), DEFAULTS.speed, 0, 20),
    scale: num(q.get('scale'), DEFAULTS.scale, 0, 1),
    parallax: flag('parallax', DEFAULTS.parallax),
    nebula: Math.max(0, Number(q.get('nebula') ?? DEFAULTS.nebula) || 0),
    stars: Math.max(0, Number(q.get('stars') ?? DEFAULTS.stars) || 0),
    ahead: num(q.get('ahead'), DEFAULTS.ahead, -100000, 100000),
    motion: flag('motion', DEFAULTS.motion),
    orbit: flag('orbit', DEFAULTS.orbit),
    eye: eyeAt(q.get('eye')),
    view: (q.get('chase') === '1' && VIEWS.includes('chase') ? 'chase' : VIEWS.includes(q.get('view') as ViewName) ? q.get('view') : DEFAULTS.view) as ViewName,
    orbitStart: Number(q.get('phase') ?? DEFAULTS.orbitStart) || 0,
    doppler: num(q.get('doppler'), DEFAULTS.doppler, 0, 1),
    amber: num(q.get('amber'), DEFAULTS.amber, 0, 1),
    streaks: num(q.get('streaks'), DEFAULTS.streaks, 0, 1),
    thick: num(q.get('thick'), DEFAULTS.thick, 0.01, 1.5),
    flare: num(q.get('flare'), DEFAULTS.flare, 0, 3),
    horizonGlow: num(q.get('glow'), DEFAULTS.horizonGlow, 0, 5),
    shadowHold: num(q.get('shadow'), DEFAULTS.shadowHold, 0, 1),
    dof: num(q.get('dof'), DEFAULTS.dof, 0, 3),
    grain: num(q.get('grain'), DEFAULTS.grain, 0, 3),
    chroma: num(q.get('chroma'), DEFAULTS.chroma, 0, 4),
    dustDetail: num(q.get('dust'), DEFAULTS.dustDetail, 0.3, 2),
    sound: flag('sound', DEFAULTS.sound),
    volume: num(q.get('volume'), DEFAULTS.volume, 0, 1),
    scopes: flag('scopes', DEFAULTS.scopes),
    hdr: (['auto', 'on', 'off'].includes(q.get('hdr') ?? '') ? q.get('hdr') : DEFAULTS.hdr) as Config['hdr'],
    hdrPeak: num(q.get('hdrpeak'), DEFAULTS.hdrPeak, 1, 16),
    debug: flag('debug', DEFAULTS.debug),
    probe: flag('probe', DEFAULTS.probe),
    wall,
    inset: [0, 1, 2, 3].map((i) => num((q.get('inset') ?? '').split(',')[i] ?? null, 0, 0, 4000)) as Config['inset'],
    scrim: wall && flag('scrim', DEFAULTS.scrim),
    fadeIn: num(q.get('fadein'), DEFAULTS.fadeIn, 0, 10),
    controls: !wall && flag('controls', DEFAULTS.controls),
    uiFade: wall ? 0 : Math.max(0, Number(q.get('fade') ?? DEFAULTS.uiFade) || 0),
    ui: flag('ui', DEFAULTS.ui),
    time: num(q.get('t'), DEFAULTS.time, 0, 1e7),
    still: flag('still', DEFAULTS.still),
    syncBake: flag('syncbake', DEFAULTS.syncBake),
    scene: (['pulsar', 'dwarf', 'ring'].includes(q.get('scene') ?? '') ? q.get('scene') : 'hole') as Config['scene'],
    field: num(q.get('field'), DEFAULTS.field, 0, 20),
    beam: num(q.get('beam'), DEFAULTS.beam, 0, 20),
    shot: homeShot(q.get('scene') === 'ring' ? 'ring' : 'hole', q.get('shot')),
    look: (['hole', 'star'].includes(q.get('look') ?? '') ? q.get('look') : '') as Config['look'],
    zoom: num(q.get('zoom'), DEFAULTS.zoom, 0.2, 40),
    capture: flag('capture', DEFAULTS.capture),
    presetOverrides: Object.fromEntries(
      [...q.entries()]
        .filter(([k, v]) => k.startsWith('p_') && k.slice(2) in PRESETS.low && Number.isFinite(Number(v)))
        .map(([k, v]) => [k.slice(2), Number(v)]),
    ),
    phase: num(q.get('phase'), DEFAULTS.phase, 0, 1),
  };
}

/** The craft a system is first seen from, or the one asked for if it flies there. */
export function homeShot(scene: Config['scene'], asked?: string | null): Config['shot'] {
  if (scene === 'ring') return asked && isRingPost(asked) ? asked : 'floor';
  return asked === 'arc' || asked === 'limb' ? asked : DEFAULTS.shot;
}

/** Picks a preset from the GPU name; dynamic resolution absorbs the remaining variance. */
export function resolveQuality(cfg: Config, gl: WebGL2RenderingContext): QualityName {
  if (cfg.quality !== 'auto') return cfg.quality;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (mobile) return 'low';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  if (/SwiftShader|llvmpipe|Software/i.test(name)) return 'low';
  if (/Apple M\d|RTX|Radeon RX|Radeon Pro|Arc\(TM\) A|GTX 1[06-9]|GTX 16/i.test(name)) return 'high';
  return 'medium';
}
