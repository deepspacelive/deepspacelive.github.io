import GUI from 'lil-gui';
import { DEFAULTS, THEMES, VIEWS, type Config } from './config';

/** Query-string name for each setting that loadConfig() reads back. */
const PARAM: Partial<Record<keyof Config, string>> = {
  quality: 'quality', theme: 'theme', seed: 'seed', shot: 'shot', fps: 'fps', exposure: 'exposure',
  speed: 'speed', doppler: 'doppler', amber: 'amber', streaks: 'streaks', thick: 'thick', flare: 'flare', horizonGlow: 'glow', shadowHold: 'shadow',
  sound: 'sound', scopes: 'scopes', volume: 'volume', dof: 'dof', grain: 'grain', chroma: 'chroma', dustDetail: 'dust', hdr: 'hdr', hdrPeak: 'hdrpeak', parallax: 'parallax', orbit: 'orbit', motion: 'motion', nebula: 'nebula', stars: 'stars', view: 'view', debug: 'debug', probe: 'probe', uiFade: 'fade',
};

/** Builds a shareable URL holding every setting that differs from its default. */
function settingsUrl(cfg: Config): string {
  const q = new URLSearchParams();
  for (const [key, name] of Object.entries(PARAM) as [keyof Config, string][]) {
    const v = cfg[key];
    if (v === DEFAULTS[key]) continue;
    q.set(name, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
  }
  const qs = q.toString();
  return location.origin + location.pathname + (qs ? `?${qs}` : '');
}

/**
 * Live control panel (lil-gui), docked top-right. Most settings are read by
 * the renderer every frame; the ones that change shaders or the baked sky
 * call `rebuild`. Press H to hide or show it; 1 / 2 pick arc or limb.
 */
export function createControls(
  cfg: Config,
  rebuild: () => void,
  soundChanged: () => void,
  panelToggled: (visible: boolean) => void,
): GUI {
  const gui = new GUI({ title: 'Controls' });
  Object.assign(gui.domElement.style, { right: 'var(--hud-edge)', left: 'auto', top: 'var(--hud-edge)' });

  const camera = gui.addFolder('Camera');
  camera.add(cfg, 'shot', cfg.scene === 'ring' ? ['floor', 'rim', 'under', 'wall'] : ['arc', 'limb']).name('shot');
  camera.add(cfg, 'view', [...VIEWS]).name('view');
  camera.add(cfg, 'speed', 0, 5, 0.05).name('animation speed');
  camera.add(cfg, 'parallax').name('pointer parallax');
  camera.add(cfg, 'orbit').name('orbit (sky drifts)');
  camera.add(cfg, 'motion').name('craft speed (aberration)');
  camera.add(cfg, 'probe').name('observer card').onChange(soundChanged);

  const disk = gui.addFolder('Black hole');
  disk.add(cfg, 'doppler', 0, 1, 0.01).name('doppler asymmetry');
  disk.add(cfg, 'amber', 0, 1, 0.01).name('amber tint (art)');
  disk.add(cfg, 'streaks', 0, 1, 0.01).name('sheared streaks (physical)');
  disk.add(cfg, 'thick', 0.01, 1.5, 0.01).name('disk thickness (1 = billowing deck)');
  disk.add(cfg, 'horizonGlow', 0, 5, 0.05).name('rim glow');
  disk.add(cfg, 'dustDetail', 0.3, 2, 0.01).name('gas detail smoothing');

  const lens = gui.addFolder('Lens');
  lens.add(cfg, 'exposure', 0.2, 4, 0.01);
  lens.add(cfg, 'flare', 0, 3, 0.01).name('flare');
  lens.add(cfg, 'shadowHold', 0, 1, 0.01).name('keep flare off shadow');
  lens.add(cfg, 'dof', 0, 3, 0.01).name('near-gas blur');
  lens.add(cfg, 'grain', 0, 3, 0.01).name('film grain');
  lens.add(cfg, 'chroma', 0, 4, 0.01).name('chromatic aberration');
  lens.add(cfg, 'hdrPeak', 1, 16, 0.1).name('HDR peak');

  const sound = gui.addFolder('Sound');
  sound.add(cfg, 'sound').name('ambience').onChange(soundChanged);
  sound.add(cfg, 'volume', 0, 1, 0.01).onChange(soundChanged);
  sound.add(cfg, 'scopes').name('spectrogram + phase').onChange(soundChanged);

  const render = gui.addFolder('Rendering');
  render.add(cfg, 'quality', ['auto', 'low', 'medium', 'high', 'ultra']).onChange(rebuild);
  render.add(cfg, 'theme', Object.keys(THEMES)).onChange(rebuild);
  render.add(cfg, 'seed', 0, 999, 1).name('nebula seed').onFinishChange(rebuild);
  // The sky is baked small while its glow is off: turning the glow on or off needs it baked again.
  let glowing = cfg.nebula > 0;
  render.add(cfg, 'nebula', 0, 1, 0.01).name('nebula brightness').onFinishChange(() => {
    if (cfg.nebula > 0 !== glowing) {
      glowing = cfg.nebula > 0;
      rebuild();
    }
  });
  render.add(cfg, 'stars', 0, 1, 0.01).name('star brightness');
  render.add(cfg, 'hdr', ['auto', 'on', 'off']).name('HDR output').onChange(rebuild);
  render.add(cfg, 'fps', 0, 144, 1).name('fps cap (0 = display)');
  render.add(cfg, 'debug').name('stats').onChange(soundChanged);
  render.add(cfg, 'uiFade', 0, 60, 1).name('hide panels after (s, 0 = never)');

  const actions = {
    copyUrl: () => void navigator.clipboard?.writeText(settingsUrl(cfg)),
    reset: () => {
      const rebuildNeeded = (['quality', 'theme', 'seed', 'hdr'] as const).some((k) => cfg[k] !== DEFAULTS[k]);
      for (const key of Object.keys(PARAM) as (keyof Config)[]) (cfg as unknown as Record<string, unknown>)[key] = DEFAULTS[key];
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      if (rebuildNeeded) rebuild();
      soundChanged();
    },
  };
  gui.add(actions, 'copyUrl').name('Copy settings URL');
  gui.add(actions, 'reset').name('Reset to defaults');

  // The panel is a tuning tool: a build leaves it out unless asked for with
  // `controls=1`. The keys below work either way.
  let panels = true;
  if (!cfg.controls) gui.hide();

  window.addEventListener('keydown', (e) => {
    // A sheet laid over the picture has the keyboard to itself.
    if (document.querySelector('dialog[open]')) return;
    // 1 and 2 pick a craft.
    const shot = (cfg.scene === 'ring' ? ({ '1': 'floor', '2': 'rim', '3': 'under', '4': 'wall' } as const) : ({ '1': 'arc', '2': 'limb' } as const))[e.key as '1' | '2'];
    if (shot && !(e.target instanceof HTMLInputElement)) {
      cfg.shot = shot;
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
    }
    if (e.key === 'h' || e.key === 'H') {
      panels = !panels;
      if (cfg.controls) gui.show(panels);
      panelToggled(panels);
    }
  });
  return gui;
}
