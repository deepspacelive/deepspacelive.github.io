import { stationRange, type CameraState, type ShotMode } from './scene/camera';
import { createDossier } from './dossier';
import { createCraftView } from './craft3d';
import { clockRate, CRAFT_RADIUS, missionSeconds, nextCrossing, orbitPeriod, orbitSpeed, RS_SECONDS } from './scene/orbit';

const NS = 'http://www.w3.org/2000/svg';

// Plan view, upright: the hole at the top, +z (toward the craft) running down, +x to the right.
const MAP_W = 82;
const MAP_H = 140;
/** Pixels per Schwarzschild radius: the two close orbits fill the plan; the wide one needs it drawn smaller. */
const planScale = (mode: ShotMode): number => MAP_H / (mode === 'wide' || mode === 'edge' ? 48 : 19);
const RINGS = [2.8, 6, 10, 15];

/**
 * Attitude dial: the disk's plane as the craft's imager sees it. The line
 * tilts with the craft's roll and rides up or down with its pitch; the fixed
 * mark in the middle is the line of sight.
 */
const ATTITUDE_SVG =
  `<svg xmlns="${NS}" viewBox="-34 -34 68 68" fill="none" stroke="currentColor" stroke-width="0.8" stroke-linecap="round">` +
  '<defs><clipPath id="dial"><circle r="26"/></clipPath></defs>' +
  '<g clip-path="url(#dial)"><g class="horizon">' +
  '<path class="ground" stroke="none" d="M-80 0H80V80H-80Z"/><path class="accent" d="M-80 0H80"/>' +
  '<path d="M-7 -12.5H7M-7 12.5H7M-4 -25H4M-4 25H4" opacity=".5"/></g></g>' +
  '<circle r="26" opacity=".5"/>' +
  '<path d="M0 -26V-30M13 -22.5 15 -26M-13 -22.5-15 -26M22.5 -13 26 -15M-22.5 -13-26 -15" opacity=".5"/>' +
  '<path class="pointer accent" d="M0 -26 -3 -21H3Z"/>' +
  '<path d="M-14 0H-6L0 5 6 0H14" stroke-width="1.2"/></svg>';
const PITCH_SCALE = 2.5; // dial pixels per degree

const TRACE_H = 26;
const TRACE_SAMPLES = 244;

/** Elapsed time as hh:mm:ss, with a day count in front once it passes a day. */
const clock = (seconds: number): string => {
  const s = Math.floor(seconds);
  const two = (n: number): string => String(n).padStart(2, '0');
  const days = Math.floor(s / 86400);
  return `${days > 0 ? `${days}d ` : ''}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};

/**
 * Four craft share the design, all on circular orbits: a close one (arc), a
 * wider, more inclined one (limb), and two outside the disk, one above it
 * that sees all of it (wide) and one level with it that sees it edge-on
 * (edge). The tabs choose whose picture is on screen. Each keeps its
 * own clock and its own light record, and only records while it is the one
 * being watched.
 */
const CRAFT: Record<ShotMode, string> = { arc: 'SLV-1 · Arc orbit', limb: 'SLV-2 · Limb orbit', wide: 'SLV-3 · Wide orbit', edge: 'SLV-4 · Edge orbit' };

interface Feed {
  samples: Float32Array;
  head: number;
  peak: number;
  /** How fast this craft's clock has run since deployment, against one far away. */
  rate: number;
}
const newFeed = (rate: number): Feed => ({ samples: new Float32Array(TRACE_SAMPLES).fill(NaN), head: 0, peak: 0, rate });
const ARC_RATE = clockRate(stationRange('arc'));
const LIMB_RATE = clockRate(stationRange('limb'));
const WIDE_RATE = clockRate(stationRange('wide'));
const EDGE_RATE = clockRate(stationRange('edge'));

interface Cell {
  name: HTMLElement;
  value: HTMLSpanElement;
  unit: HTMLElement;
}

/**
 * The observer's card, along the bottom left. The picture is what this craft
 * sees, so every figure here is read off the camera: which orbit it is on,
 * how far out, how high over the disk, and what lens it has on.
 */
export class Probe {
  private readonly cells: Record<string, Cell> = {};
  private readonly dot: SVGCircleElement;
  private readonly cone: SVGPathElement;
  private readonly orbit: SVGCircleElement;
  private readonly horizon: SVGGElement;
  private readonly pointer: SVGPathElement;
  private readonly readouts: Record<string, HTMLSpanElement> = {};
  private readonly trace = document.createElement('canvas');
  private readonly traceCtx = this.trace.getContext('2d')!;
  private readonly feeds: Record<ShotMode, Feed> = { arc: newFeed(ARC_RATE), limb: newFeed(LIMB_RATE), wide: newFeed(WIDE_RATE), edge: newFeed(EDGE_RATE) };
  private shown: ShotMode | null = null;
  private settleUntil = 0;
  private readonly unit: HTMLElement;
  private readonly accent = getComputedStyle(document.documentElement).getPropertyValue('--hud-accent').trim() || '#edb07a';
  /** Seconds since the page opened. */
  private farTime = 0;
  /** The right-hand column; the audio scopes are placed at its foot. */
  readonly audioSlot = document.createElement('div');
  private readonly marks = new Map<string, { el: HTMLElement; range: HTMLElement; text: string }>();
  private plan!: HTMLElement;
  private k = planScale('limb');
  private clock = 1e9;

  constructor(readonly host: HTMLElement) {
    const head = document.createElement('div');
    head.className = 'head';
    head.innerHTML =
      '<span class="name">Kestrel</span><button type="button" class="notes label">Design notes</button><span class="label unit"></span>' +
      `<button type="button" class="fold label"><svg xmlns="${NS}" viewBox="-5 -3 10 6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M-3.5 1.5 0 -1.5 3.5 1.5"/></svg></button>`;
    this.unit = head.querySelector('.unit') as HTMLElement;
    const dossier = createDossier();
    head.querySelector('.notes')!.addEventListener('click', () => dossier.open());
    // The card folds down to its head. On a small screen it would cover the
    // picture, so it starts folded there; the choice, once made, is kept.
    const fold = head.querySelector('.fold') as HTMLButtonElement;
    const setFolded = (folded: boolean): void => {
      host.classList.toggle('folded', folded);
      fold.setAttribute('aria-expanded', String(!folded));
      fold.setAttribute('aria-label', folded ? 'Show the observer card' : 'Fold the observer card');
    };
    let stored: string | null = null;
    try {
      stored = localStorage.getItem('deepspacelive.card');
    } catch {
      // Storage can be unavailable (private windows, wallpaper hosts): the default applies.
    }
    setFolded(stored === null ? window.matchMedia('(max-width: 720px)').matches : stored === 'folded');
    fold.addEventListener('click', () => {
      const folded = !host.classList.contains('folded');
      setFolded(folded);
      try {
        localStorage.setItem('deepspacelive.card', folded ? 'folded' : 'open');
      } catch {
        // Not kept, then.
      }
    });

    const figures = document.createElement('div');
    figures.className = 'figures';
    const craft = document.createElement('figure');
    // The same model the design notes turn, held still.
    craft.innerHTML = '<figcaption class="label">Craft</figcaption>';
    craft.prepend(createCraftView(true).canvas);
    const plan = document.createElement('figure');
    // Radii and positions are set when a craft is first shown: see scalePlan().
    plan.innerHTML =
      `<svg xmlns="${NS}" viewBox="0 0 ${MAP_W} ${MAP_H}" fill="none" stroke="currentColor" stroke-width="0.8">` +
      RINGS.map((_, i) => `<circle class="ring" opacity="${i % 3 === 0 ? 0.5 : 0.22}"/>`).join('') +
      '<circle class="orbit accent" r="0" stroke-dasharray="5 4" opacity=".7"/><path class="cone"/><circle class="hole accent" fill="#050506" stroke-width="1.2"/>' +
      '<circle class="dot" r="1.9"/></svg><figcaption class="label">Orbit plan</figcaption>';
    this.plan = plan;
    this.cone = plan.querySelector('.cone') as SVGPathElement;
    this.orbit = plan.querySelector('.orbit') as SVGCircleElement;
    this.dot = plan.querySelector('.dot') as SVGCircleElement;
    figures.append(craft, plan);

    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const [key, label] of [
      ['station', 'Orbit'], ['range', 'Range'], ['elev', 'Elevation'],
      ['speed', 'Speed'], ['period', 'Period'], ['phase', 'Phase'],
      ['lens', 'Lens'], ['rate', 'Clock rate'], ['lag', 'Behind'],
    ] as const) {
      const cell = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'label';
      name.textContent = label;
      const line = document.createElement('div');
      line.className = 'value';
      const value = document.createElement('span');
      const unit = document.createElement('small');
      line.append(value, unit);
      cell.append(name, line);
      grid.append(cell);
      this.cells[key] = { name, value, unit };
    }
    // Attitude dial with its two angles, and the pair of clocks.
    const instruments = document.createElement('div');
    instruments.className = 'instruments';
    const row = (key: string, label: string): string => `<div class="label">${label}</div><div class="value"><span data-k="${key}"></span></div>`;
    instruments.innerHTML =
      `<figure>${ATTITUDE_SVG}</figure>` +
      `<div>${row('roll', 'Roll')}${row('pitch', 'Pitch')}</div>` +
      `<div>${row('far', 'Since deploy')}${row('craft', 'Craft clock')}</div>`;
    for (const el of instruments.querySelectorAll<HTMLSpanElement>('[data-k]')) this.readouts[el.dataset.k!] = el;
    this.horizon = instruments.querySelector('.horizon') as SVGGElement;
    this.pointer = instruments.querySelector('.pointer') as SVGPathElement;

    // Light curve: how bright the picture is, which is also what falls on the mirror the craft's cells are lit by.
    const light = document.createElement('div');
    light.className = 'light';
    light.innerHTML = '<div class="label legend"><span>PHOT · disk light · 30 s</span><span class="right">power <b data-k="power"></b></span></div>';
    this.readouts.power = light.querySelector('[data-k]') as HTMLSpanElement;
    Object.assign(this.trace.style, { width: '100%', height: `${TRACE_H}px` });
    light.append(this.trace);

    const left = document.createElement('div');
    left.append(figures, instruments);
    this.audioSlot.append(grid, light);
    const columns = document.createElement('div');
    columns.className = 'columns';
    columns.append(left, this.audioSlot);
    host.append(head, columns);

    // Markers that follow the other craft when they are in the picture, and one that names the star when it is up.
    for (const name of ['SLV-1', 'SLV-2', 'Vesper']) {
      const mark = document.createElement('div');
      mark.className = 'mark';
      mark.hidden = true;
      mark.innerHTML =
        `<svg xmlns="${NS}" viewBox="-14 -14 28 28" fill="none" stroke="currentColor" stroke-width="1"><path d="M-12 -6V-12H-6M6 -12H12V-6M12 6V12H6M-6 12H-12V6"/></svg>` +
        `<span class="label">${name} <b></b></span>`;
      document.body.append(mark);
      this.marks.set(name, { el: mark, range: mark.querySelector('b') as HTMLElement, text: '' });
    }
  }

  setVisible(visible: boolean): void {
    this.host.hidden = !visible;
  }

  /** Moves each marker onto its craft or the star, or hides it when that is out of the picture. */
  track(craft: { name: string; x: number; y: number; range: number }[], star: { x: number; y: number } | null): void {
    for (const [name, mark] of this.marks) {
      const at = name === 'Vesper' ? star : (craft.find((c) => c.name === name) ?? null);
      mark.el.hidden = at === null;
      if (!at) continue;
      const px = (at.x * 0.5 + 0.5) * window.innerWidth;
      const py = (0.5 - at.y * 0.5) * window.innerHeight;
      mark.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      const text = 'range' in at ? `${(at.range as number).toFixed(1)} rs` : '';
      if (text !== mark.text) mark.range.textContent = mark.text = text;
    }
  }

  /** Redraws the plan's fixed parts at the scale the shown craft's orbit needs. */
  private scalePlan(mode: ShotMode): void {
    const k = (this.k = planScale(mode));
    const place = (el: Element, r: number): void => {
      el.setAttribute('cx', (2.3 * k).toFixed(1));
      el.setAttribute('cy', (5 * k).toFixed(1));
      el.setAttribute('r', (r * k).toFixed(1));
    };
    this.plan.querySelectorAll('.ring').forEach((ring, i) => place(ring, RINGS[i]));
    place(this.plan.querySelector('.hole')!, 1);
    place(this.orbit, 0);
  }

  /** Call once per rendered frame while the card is shown. */
  update(elapsedMs: number, cam: CameraState, aspect: number, mode: ShotMode, light: number | null, orbitPhase: number): void {
    const [x, y, z] = cam.pos;
    const range = Math.hypot(x, y, z);
    this.farTime += elapsedMs / 1000;
    const feed = this.feeds[mode];
    // A clock in orbit runs slow against one far away, more so the closer in it
    // is. Both clocks count from deployment, so the gap is the same for everyone
    // who opens the page and keeps growing between visits.
    const mission = missionSeconds();
    const craft = mission * feed.rate;
    if (mode !== this.shown) {
      this.shown = mode;
      this.unit.textContent = CRAFT[mode];
      this.scalePlan(mode);
      // This craft was not watched for a while: leave a break in its record.
      if (!Number.isNaN(feed.samples[(feed.head + TRACE_SAMPLES - 1) % TRACE_SAMPLES])) {
        feed.samples[feed.head] = NaN;
        feed.head = (feed.head + 1) % TRACE_SAMPLES;
      }
      this.clock = 1e9;
      // The brightness reading lags a few frames and the picture takes a moment
      // to settle, so the first readings after a switch still belong to the other craft.
      this.settleUntil = this.farTime + 1;
    }

    this.clock += elapsedMs;
    if (this.clock < 120) return;
    this.clock = 0;

    const deg = 180 / Math.PI;
    const set = (key: string, value: string, unit = ''): void => {
      this.cells[key].value.textContent = value;
      this.cells[key].unit.textContent = unit;
    };
    set('station', mode, 'circular');
    set('range', range.toFixed(2), 'rs');
    const elevationSign = Math.sign(y);
    set('elev', (Math.asin(y / range) * deg).toFixed(1), '°');
    // 35 mm equivalent: a 24 mm tall frame behind the same vertical field.
    const halfField = Math.atan(cam.tanFov * aspect);
    set('lens', (12 / cam.tanFov).toFixed(0), `mm · ${(halfField * 2 * deg).toFixed(0)}°`);
    set('rate', `×${feed.rate.toFixed(3)}`);
    set('lag', clock(mission - craft));
    // Speed and period belong to the orbit; only the range follows the camera's drift.
    set('speed', orbitSpeed(CRAFT_RADIUS[mode]).toFixed(3), 'c');
    set('period', ((orbitPeriod(CRAFT_RADIUS[mode]) * RS_SECONDS) / 3600).toFixed(1), 'h');
    // The outer craft go through the disk's plane twice an orbit, outside the
    // disk: their card counts down to the next time. The inner two never do.
    const crossing = nextCrossing(mode, orbitPhase);
    this.cells.phase.name.textContent = crossing === null ? 'Phase' : 'Plane crossing';
    if (crossing === null) set('phase', ((((orbitPhase * deg) % 360) + 360) % 360).toFixed(3), '°');
    else set('phase', clock(crossing), elevationSign >= 0 ? 'above' : 'below');

    // Attitude: world up lands at (mat[1], mat[4]) in the frame, and the view's pitch is its forward y.
    const roll = Math.atan2(cam.mat[1], cam.mat[4]) * deg;
    const pitch = Math.asin(Math.max(-1, Math.min(1, cam.mat[7]))) * deg;
    this.horizon.setAttribute('transform', `rotate(${roll.toFixed(2)}) translate(0 ${(pitch * PITCH_SCALE).toFixed(2)})`);
    this.pointer.setAttribute('transform', `rotate(${roll.toFixed(2)})`);
    this.readouts.roll.textContent = `${roll.toFixed(1)}°`;
    this.readouts.pitch.textContent = `${pitch.toFixed(1)}°`;
    this.readouts.craft.textContent = clock(craft);
    this.readouts.far.textContent = clock(mission);

    if (light !== null && this.farTime >= this.settleUntil) {
      // Power is the light now against the brightest the craft has seen lately.
      feed.peak = Math.max(feed.peak * 0.9995, light);
      this.readouts.power.textContent = `${Math.round((light / feed.peak) * 100)}%`;
      feed.samples[feed.head] = light;
      feed.head = (feed.head + 1) % TRACE_SAMPLES;
      this.drawTrace(feed);
    }

    // Plan view: the craft and the wedge of sky inside the frame.
    const k = this.k;
    const px = (x + 2.3) * k;
    const py = (z + 5) * k;
    this.dot.setAttribute('cx', px.toFixed(1));
    this.dot.setAttribute('cy', py.toFixed(1));
    const heading = Math.atan2(cam.mat[8], cam.mat[6]); // forward, in map axes
    // The orbit, seen from above: its dashes run the way the craft is going.
    const orbitR = Math.hypot(x, z) * k;
    this.orbit.setAttribute('r', orbitR.toFixed(1));
    this.orbit.setAttribute('stroke-dashoffset', (-orbitPhase * orbitR).toFixed(1));
    const edge = (a: number): string => `${(px + Math.cos(heading + a) * 150).toFixed(1)} ${(py + Math.sin(heading + a) * 150).toFixed(1)}`;
    this.cone.setAttribute('d', `M${edge(-halfField)}L${px.toFixed(1)} ${py.toFixed(1)}L${edge(halfField)}`);
  }

  /** One craft's light curve, oldest sample on the left, scaled to the range it currently spans. */
  private drawTrace(feed: Feed): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.trace.clientWidth * ratio);
    const h = Math.round(TRACE_H * ratio);
    if (w === 0) return;
    if (this.trace.width !== w || this.trace.height !== h) {
      this.trace.width = w;
      this.trace.height = h;
    }
    const ctx = this.traceCtx;
    ctx.clearRect(0, 0, w, h);
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of feed.samples) {
      if (Number.isNaN(v)) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    if (hi < lo) return;
    // Never zoom in so far that noise looks like weather.
    const span = Math.max(hi - lo, hi * 0.06);
    const mid = (hi + lo) / 2;
    ctx.lineWidth = ratio;
    ctx.strokeStyle = this.accent;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < TRACE_SAMPLES; i++) {
      const v = feed.samples[(feed.head + i) % TRACE_SAMPLES];
      if (Number.isNaN(v)) {
        started = false; // a break: the craft was off screen
        continue;
      }
      const px = (i / (TRACE_SAMPLES - 1)) * w;
      const py = h / 2 - ((v - mid) / span) * (h - 4 * ratio);
      if (started) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      started = true;
    }
    ctx.stroke();
  }
}
