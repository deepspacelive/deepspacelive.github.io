import { homeShot, loadConfig, THEMES, type Config } from './config';
import { Renderer } from './render/renderer';
import { Ambience } from './audio/ambience';
import { Scopes } from './audio/scopes';
import { Brand, type App } from './brand';
import { ARC_RADIUS, LIMB_RADIUS, holdClock, lookAhead, missionSeconds } from './scene/orbit';
import { systemAt } from './systems';
import { STAR } from './scene/pulsar';
import { fadeWhenIdle } from './idle';
import { notes } from './notes';
import { Probe } from './probe';
import { Telemetry } from './telemetry';
import { createControls } from './ui';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const errBox = document.getElementById('err') as HTMLDivElement;

const cfg: Config = loadConfig();
lookAhead(cfg.ahead);
let renderer: Renderer | null = null;

/**
 * The apps the title bar offers. The Mac app's tab gives way on a narrow screen (index.html), where there is no Mac
 * to put it on; an iPhone or iPad is offered neither.
 */
function apps(): App[] {
  const list: App[] = [
    { id: 'mac', label: 'mac app', title: 'DeepSpaceLive for Mac: this page as your desktop picture', open: () => notes.mac().open() },
  ];
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // On a phone held upright the bar has no room for its name, and a phone with the arrow of a download stands for it.
  const icon =
    '<svg class="icon" viewBox="0 0 10 13" fill="none" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="1.5" y="0.75" width="7" height="11.5" rx="1.3"/><path d="M5 3.4v4.4M3.3 6.2 5 7.9l1.7-1.7"/></svg>';
  if (!apple) list.push({ id: 'android', label: 'android app', title: 'DeepSpaceLive for Android: this page as your phone’s wallpaper', open: () => notes.android().open(), icon });
  return list;
}

function showError(e: unknown): void {
  errBox.hidden = false;
  errBox.textContent = `DeepSpaceLive failed to start:\n${e instanceof Error ? e.message : String(e)}`;
  console.error(e);
}

function resize(): void {
  renderer?.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1);
}

/** (Re)creates the renderer; needed whenever quality, theme or seed changes. */
function build(): void {
  try {
    renderer?.dispose();
    renderer = null;
    performance.mark('dsl:build');
    renderer = new Renderer(canvas, cfg);
    performance.mark('dsl:renderer');
    errBox.hidden = true;
    resize();
  } catch (e) {
    showError(e);
  }
}

// ---- pointer parallax (eased, so the camera never snaps)
let pointerTX = 0, pointerTY = 0, pointerX = 0, pointerY = 0;
window.addEventListener('pointermove', (e) => {
  pointerTX = (e.clientX / window.innerWidth) * 2 - 1;
  pointerTY = -((e.clientY / window.innerHeight) * 2 - 1);
});

// ---- the craft seen from outside
// It is one more view, beside the instruments': the `chase` tab, or `v`, steps out of the craft and back.
// Drag turns the eye round it, the wheel moves it nearer or further.
// Where the eye first stands, at each system: behind the craft at the hole, whose light comes up from below;
// round on the lit side at the pulsar, where the only light is the star and the far side is black.
const CHASE_HOME: Record<Config['scene'], { yaw: number; pitch: number; metres: number }> = {
  hole: { yaw: 0.32, pitch: 0.14, metres: 70 },
  pulsar: { yaw: 2.2, pitch: 0.22, metres: 34 },
  dwarf: { yaw: 2.3, pitch: 0.2, metres: 34 },
  ring: { yaw: 2.4, pitch: 0.25, metres: 34 },
};
const chase = cfg.eye ? { yaw: cfg.eye[0], pitch: cfg.eye[1], metres: cfg.eye[2] } : { ...CHASE_HOME[cfg.scene] };
const chasing = (): boolean => cfg.view === 'chase';
/** An eye's place as `eye=` takes it. */
const eyeText = (e: { yaw: number; pitch: number; metres: number }): string =>
  [e.yaw, e.pitch, e.metres].map((v) => +v.toFixed(3)).join(',');
/**
 * Says where the eye stands, on the root element as `data-eye` in the form `eye=` takes, and where it stands for
 * this system unless told otherwise, as `data-eye-home`: so that an app that lets someone frame the craft for a
 * wallpaper can read the framing back, and keep nothing when it is the usual one.
 */
const tellEye = (): void => {
  document.documentElement.dataset.eye = eyeText(chase);
  document.documentElement.dataset.eyeHome = eyeText(CHASE_HOME[cfg.scene]);
};
tellEye();
/** Brings the control panel's widgets back in step after a setting is changed from outside it. */
let syncControls: (() => void) | null = null;
{
  // Each finger or pointer down on the picture, where it was last. One turns the eye round the craft; two, pinched
  // or spread, bring it nearer or take it further off.
  const grips = new Map<number, [number, number]>();
  const spread = (): number => {
    const [a, b] = [...grips.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const toMetres = (m: number): void => {
    chase.metres = Math.max(11, Math.min(400, m));
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!chasing()) return;
    grips.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
  });
  const move = (e: PointerEvent): void => {
    const grip = grips.get(e.pointerId);
    if (!grip) return;
    if (grips.size >= 2) {
      const before = spread();
      grips.set(e.pointerId, [e.clientX, e.clientY]);
      const after = spread();
      if (before > 0 && after > 0) toMetres(chase.metres * (before / after));
    } else {
      // Dragging turns the craft with the hand: drag right and its right-hand side comes round to the front.
      chase.yaw += (e.clientX - grip[0]) * 0.006;
      chase.pitch = Math.max(-1.45, Math.min(1.45, chase.pitch + (e.clientY - grip[1]) * 0.006));
      grips.set(e.pointerId, [e.clientX, e.clientY]);
    }
    tellEye();
  };
  canvas.addEventListener('pointermove', move);
  // Where frames come slowly the moves can all be folded into the lift: so the lift moves the eye too.
  const letGo = (e: PointerEvent): void => {
    move(e);
    grips.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', (e) => void grips.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => {
    if (!chasing()) return;
    e.preventDefault();
    toMetres(chase.metres * Math.exp(e.deltaY * 0.0015));
    tellEye();
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.target instanceof HTMLInputElement) return;
    if (e.key === 'v' || e.key === 'V') {
      cfg.view = chasing() ? 'wfi' : 'chase';
      syncControls?.();
    }
  });
}

// ---- frame loop
let simTime = cfg.time;
/** Seconds on the wall clock, but slowed with everything else while the picture comes to rest. */
let wallTime = performance.now() / 1000;
let last = 0;
/** Nothing is drawn: the host paused the picture, and it has come to rest. */
let paused = false;
/** The host wants the picture paused; it may still be slowing down. */
let resting = false;
/** When the picture came to rest (wall clock, ms): its orbits are held back by however long it stays so. */
let stoppedAt = 0;
let booted = false;
/** Whether the picture has settled (see Renderer.settled). */
let settled = false;

/**
 * How fast the picture's time runs, 0..1, and where it is going: a host can have the picture come to rest over a
 * few seconds, and get going again the same way, instead of stopping dead. Everything that moves slows together,
 * the orbits as well, and drawing stops only once it is still.
 */
const pace = { rate: 1, from: 1, to: 1, start: 0, ms: 0 };

function rateAt(now: number): number {
  if (pace.ms <= 0) return pace.to;
  const k = Math.min(1, Math.max(0, (now - pace.start) / pace.ms));
  return pace.from + (pace.to - pace.from) * k * k * (3 - 2 * k);
}

function easeTo(rate: number, seconds: number): void {
  const now = performance.now();
  pace.from = rateAt(now);
  pace.to = rate;
  pace.start = now;
  pace.ms = seconds * 1000;
  pace.rate = rateAt(now);
}

/** Stops drawing now, with the picture as it is. */
function stop(): void {
  if (!paused) stoppedAt = Date.now();
  paused = true;
  last = 0;
}

/**
 * Pauses the picture or starts it again, for a host. Over `seconds` it slows to a standstill, or from one comes
 * back up to speed; without them it stops or starts at once. Either way it takes up where it stopped.
 */
function setPaused(isPaused: boolean, seconds = 0): void {
  resting = isPaused;
  if (isPaused) {
    if (seconds > 0 && !paused && renderer && !document.hidden) easeTo(0, seconds);
    else stop();
  } else {
    if (paused) {
      holdClock((Date.now() - stoppedAt) / 1000);
      paused = false;
      pace.rate = pace.from = pace.to = 0;
    }
    easeTo(1, seconds);
  }
  syncSound();
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (paused || document.hidden || !renderer) {
    last = 0;
    return;
  }
  pace.rate = rateAt(now);
  if (resting && pace.rate <= 0.002) return stop();
  if (last === 0) last = now - 16.7;
  const elapsed = now - last;
  // Frame cap: skip this refresh if the next slot has not arrived yet.
  const interval = cfg.fps > 0 ? 1000 / cfg.fps : 0;
  if (interval > 0 && elapsed < interval - 2) return;
  // Carry the overshoot into the next slot. Restarting the clock at `now`
  // rounds every frame up to a whole display refresh, so a 24 fps cap on a
  // 60 Hz screen would settle at 20 fps instead of averaging 24.
  last = interval > 0 && elapsed < interval * 2 ? now - (elapsed - interval) : now;
  tick(elapsed);
}

/** Advances the animation by `elapsed` milliseconds and draws one frame. */
function tick(elapsed: number): void {
  if (!renderer) return;
  const dt = Math.min(elapsed, 100);

  if (!cfg.still) simTime += (dt / 1000) * cfg.speed * pace.rate;
  wallTime += (dt / 1000) * pace.rate;
  // Coming to rest or starting again, the orbits run slow with everything else.
  if (pace.rate < 1) holdClock((dt / 1000) * (1 - pace.rate));
  const ease = 1 - Math.exp(-dt / 600);
  // Seen from outside, the pointer turns the eye instead of nudging the craft.
  const px = cfg.parallax && !chasing() ? pointerTX : 0;
  const py = cfg.parallax && !chasing() ? pointerTY : 0;
  pointerX += (px - pointerX) * ease;
  pointerY += (py - pointerY) * ease;

  try {
    // The photometer's curve is of the real picture, not of a false-colour map.
    renderer.measureLight = probe !== null && cfg.probe && panelsShown && cfg.view === 'wfi';
    document.body.classList.toggle('chasing', chasing());
    renderer.chase = chasing() ? chase : null;
    renderer.render(simTime, dt, pointerX, pointerY, wallTime);
  } catch (e) {
    showError(e);
    renderer = null;
    return;
  }

  if (cfg.scopes && cfg.sound && panelsShown) scopes.draw(ambience, dt);

  if (cfg.debug && panelsShown) telemetry.update(elapsed, renderer.stats, ambience.status());
  // The first frame is in: let the boot mark go.
  if (!booted && renderer.started) {
    booted = true;
    document.body.classList.add('ready');
    window.setTimeout(() => document.getElementById('boot')?.remove(), 1200);
  }
  // And once it has settled, say so where a host keeping a still can see it (the Android app waits for this).
  if (!settled && renderer.settled) {
    settled = true;
    document.documentElement.dataset.settled = '1';
  }
  brand?.sync(cfg.shot, cfg.view);
  if (probe) {
    const marks: Parameters<Probe['track']>[0] = [];
    if (cfg.probe && panelsShown) {
      for (const c of renderer.craft) marks.push({ ...c, note: `${c.range.toFixed(1)} rs` });
      if (renderer.vesper) marks.push({ name: 'Vesper', ...renderer.vesper });
      if (renderer.pulsarAt) marks.push({ name: 'Pulsar', ...renderer.pulsarAt, note: `${(STAR.rangeKm / 1000).toFixed(0)} × 10³ km` });
    }
    probe.track(marks);
  }
  probe?.syncView(cfg.view);
  // The sound follows the craft: brighter and a touch louder on the inner orbit.
  if (renderer.pulsar) ambience.followPulsar(renderer.pulsar);
  else if (renderer.camera) {
    const range = Math.hypot(...renderer.camera.pos);
    // 1 on the inner orbit, 0 on the outer.
    ambience.setCloseness((LIMB_RADIUS - range) / (LIMB_RADIUS - ARC_RADIUS));
  }
  if (probe && cfg.probe && panelsShown && renderer.camera) {
    probe.update(elapsed, { cam: renderer.camera, aspect: canvas.width / canvas.height, shot: cfg.shot, orbitPhase: renderer.orbitPhase, pulsar: renderer.pulsar, dwarf: renderer.dwarf, ring: renderer.ring, mission: missionSeconds() }, renderer.light);
  }
}

window.addEventListener('resize', resize);
// Moving the window between an SDR and an HDR display changes the output path.
matchMedia('(dynamic-range: high)').addEventListener('change', build);
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  renderer = null;
});
canvas.addEventListener('webglcontextrestored', build);

// ---- wallpaper host integration

interface WallpaperProps {
  [key: string]: { value: unknown } | undefined;
}

/** Applies host-supplied settings; returns true when a rebuild is required. */
function applySetting(key: string, value: unknown): boolean {
  switch (key) {
    case 'quality':
      if (typeof value === 'string' && value !== cfg.quality) {
        cfg.quality = value as Config['quality'];
        return true;
      }
      return false;
    case 'theme':
      if (typeof value === 'string' && value in THEMES && value !== cfg.theme) {
        cfg.theme = value;
        return true;
      }
      return false;
    case 'seed':
      if (Number(value) !== cfg.seed) {
        cfg.seed = Number(value) || 0;
        return true;
      }
      return false;
    case 'fps':
      cfg.fps = Math.max(0, Number(value) || 0);
      return false;
    case 'exposure':
      cfg.exposure = Math.max(0.1, Number(value) || 1);
      return false;
    case 'speed':
      cfg.speed = Math.max(0, Number(value) || 0);
      return false;
    case 'parallax':
      cfg.parallax = Boolean(value);
      return false;
    default:
      return false;
  }
}

const host = window as unknown as Record<string, unknown>;

// Wallpaper Engine
host.wallpaperPropertyListener = {
  applyUserProperties(props: WallpaperProps) {
    let rebuild = false;
    for (const [k, p] of Object.entries(props)) if (p) rebuild = applySetting(k, p.value) || rebuild;
    if (rebuild) build();
  },
  applyGeneralProperties(props: { fps?: number }) {
    if (props.fps) cfg.fps = props.fps;
  },
  setPaused,
};

// Lively Wallpaper
host.livelyPropertyListener = (name: string, value: unknown) => {
  if (applySetting(name, value)) build();
};
host.livelyWallpaperPlaybackChanged = (data: string) => {
  try {
    setPaused(Boolean(JSON.parse(data).IsPaused));
  } catch {
    /* malformed host message: keep playing */
  }
};

const ambience = new Ambience();
// The panels are amber whatever the theme: the disk is amber in every theme,
// so that is the colour that sits well on top of the picture. The theme only
// colours the nebula.
const hudAccent: [number, number, number] = [0.93, 0.66, 0.42];
document.documentElement.style.setProperty('--hud-accent', `rgb(${hudAccent.map((c) => Math.round(c * 255)).join(' ')})`);
const dock = document.getElementById('dock') as HTMLDivElement;
const telemetry = new Telemetry(dock);
const scopes = new Scopes(hudAccent, telemetry.audioHost);
let panelsShown = true;
let brand: Brand | null = null;
let probe: Probe | null = null;
const syncSound = (): void => {
  // The sound is what the whiskers on the craft's mast pick up, so its scopes belong on
  // the observer card; without the card they fall back to the stats panel.
  const inCard = probe !== null && cfg.probe;
  telemetry.placeAudio(inCard ? probe!.audioSlot : dock, systemAt(cfg.scene).card.sound);
  telemetry.setVisible(cfg.debug && panelsShown, cfg.scopes && cfg.sound && panelsShown, !inCard);
  probe?.setVisible(cfg.probe && panelsShown);
  ambience.setScene(cfg.scene);
  ambience.setVolume(cfg.volume);
  ambience.setEnabled(cfg.sound);
  ambience.setHeld(resting || paused || document.hidden);
};
document.addEventListener('visibilitychange', syncSound);

build();
syncSound();
if (cfg.wall) {
  // A desktop picture: the panels keep clear of the menu bar and the Dock (the app moves them when those change).
  document.body.classList.add('wall');
  document.body.classList.toggle('scrim', cfg.scrim);
  ['top', 'right', 'bottom', 'left'].forEach((side, i) => document.documentElement.style.setProperty(`--safe-${side}`, `${cfg.inset[i]}px`));
}
if (cfg.ui) {
  // H hides the title bar, the control panel and the audio panel together.
  const gui = createControls(cfg, build, syncSound, (visible) => {
    panelsShown = visible;
    brand?.setVisible(visible);
    syncSound();
  });
  fadeWhenIdle(() => cfg.uiFade);
  const refresh = (): void => gui.controllersRecursive().forEach((c) => c.updateDisplay());
  syncControls = refresh;
  probe = new Probe(
    document.getElementById('probe') as HTMLElement,
    (view) => {
      cfg.view = view;
      refresh();
    },
    cfg.scene,
    cfg.wall,
  );
  probe.setVisible(cfg.probe);
  syncSound();
  brand = new Brand(
    document.getElementById('brand') as HTMLElement,
    (shot) => {
      cfg.shot = shot;
      refresh();
    },
    () => notes.system(cfg.scene).open(),
    cfg.scene,
    (scene) => {
      if (scene === cfg.scene) return;
      cfg.scene = scene;
      // Each system has its own instruments in the slots: start again from the imager.
      cfg.view = 'wfi';
      cfg.shot = homeShot(scene);
      Object.assign(chase, CHASE_HOME[scene]);
      tellEye();
      build();
      brand?.setScene(scene);
      probe?.setScene(scene);
      syncSound();
      refresh();
      // The address follows, so a reload or a shared link lands on the same system.
      const url = new URL(location.href);
      if (scene === 'hole') url.searchParams.delete('scene');
      else url.searchParams.set('scene', scene);
      history.replaceState(null, '', url);
    },
    cfg.wall ? [] : apps(),
  );
  if (!cfg.wall) {
    // `#mac` and `#android` open the sheet that offers that app, so a link can lead straight to it. Closing it
    // takes the mark off the address again, so that the same link works a second time.
    const offer = (): void => {
      const sheet = location.hash === '#mac' ? notes.mac() : location.hash === '#android' ? notes.android() : null;
      if (!sheet) return;
      sheet.open();
      sheet.dialog.addEventListener('close', () => history.replaceState(null, '', location.pathname + location.search), { once: true });
    };
    offer();
    window.addEventListener('hashchange', offer);
  }
}
// For the profiling scripts: read the renderer's stats from outside.
if (import.meta.env.DEV) {
  const dev = window as unknown as Record<string, unknown>;
  dev.__spaceliveStats = () => renderer?.stats;
  // And where the eye stands round the craft, to set from a capture script.
  dev.__spaceliveChase = chase;
  dev.__spaceliveAudio = () => ambience.status();
  // And how fast the picture's time runs, for a check that a host's pause eases in and out.
  dev.__spacelivePace = () => ({ rate: pace.rate, paused, resting, simTime, mission: missionSeconds() });
  // Renders `n` frames back to back and returns the wall-clock milliseconds per frame.
  dev.__spaceliveBench = (n: number) => {
    renderer?.finish();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) tick(1000 / 60);
    renderer?.finish();
    return (performance.now() - t0) / n;
  };
}

if (cfg.capture) {
  // Offline capture: nothing runs by itself. A recorder calls this once per
  // output frame, so the clip is exactly 60 fps however long a frame takes.
  (window as unknown as Record<string, unknown>).__spaceliveStep = () => tick(1000 / 60);
} else {
  requestAnimationFrame(frame);
}
