import { notes } from './notes';
import { createCraftView } from './craft3d';
import type { Config, ViewName } from './config';
import { clock, PLAN, systemAt, type Card, type Reading } from './systems';

const NS = 'http://www.w3.org/2000/svg';

/**
 * Attitude dial: the level plane as the craft's imager sees it. The line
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

/** One craft's light record. Each craft keeps its own, and only records while it is the one being watched. */
interface Feed {
  samples: Float32Array;
  head: number;
  peak: number;
}

interface Cell {
  name: HTMLElement;
  value: HTMLSpanElement;
  unit: HTMLElement;
}

/**
 * The observer's card, along the bottom left: the craft, its cameras, and what it reads where it is. The picture
 * is what this craft sees, so every figure here is read off the camera.
 *
 * The card's frame is the same at every system: a head that names the craft, the row of its cameras, the craft
 * and a small plan, nine readouts, the attitude dial, two clocks and the photometer's curve. What fills the
 * plan and the readouts is the system's own (see systems/): the card only lays it out.
 */
export class Probe {
  private card!: Card;
  private scene: Config['scene'] = 'hole';
  private readonly cells: Cell[] = [];
  private readonly planFigure = document.createElement('figure');
  private movePlan: (r: Reading) => void = () => undefined;
  private readonly horizon: SVGGElement;
  private readonly pointer: SVGPathElement;
  private readonly readouts: Record<string, HTMLElement> = {};
  private readonly trace = document.createElement('canvas');
  private readonly traceCtx = this.trace.getContext('2d')!;
  private readonly feeds = new Map<string, Feed>();
  /** The craft whose figures are on the card, by its record's key. */
  private shown: string | null = null;
  private settleUntil = 0;
  private readonly unit: HTMLElement;
  private readonly accent = getComputedStyle(document.documentElement).getPropertyValue('--hud-accent').trim() || '#edb07a';
  /** Seconds since the page opened. */
  private farTime = 0;
  /** The right-hand column; the audio scopes are placed at its foot. */
  readonly audioSlot = document.createElement('div');
  private readonly marks = new Map<string, { el: HTMLElement; range: HTMLElement; text: string }>();
  private clock = 1e9;
  /** The row of cameras: the craft's instruments, and last the view of the craft from outside. */
  private readonly cams = document.createElement('nav');
  private readonly camTabs = new Map<ViewName, HTMLButtonElement>();
  private view: ViewName | null = null;

  constructor(
    readonly host: HTMLElement,
    private readonly pickView: (view: ViewName) => void,
    scene: Config['scene'],
    /** Always open: on a desktop picture no one can fold it, and its last state in the browser does not apply. */
    private readonly open = false,
  ) {
    const head = document.createElement('div');
    head.className = 'head';
    head.innerHTML =
      '<span class="name">Kestrel</span><button type="button" class="notes label">Design notes</button><span class="label unit"></span>' +
      `<button type="button" class="fold label"><svg xmlns="${NS}" viewBox="-5 -3 10 6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"><path d="M-3.5 1.5 0 -1.5 3.5 1.5"/></svg></button>`;
    this.unit = head.querySelector('.unit') as HTMLElement;
    head.querySelector('.notes')!.addEventListener('click', () => notes.craft(this.scene).open());
    // The card folds down to its head and its cameras. On a small screen it would cover the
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
    setFolded(this.open ? false : stored === null ? window.matchMedia('(max-width: 720px)').matches : stored === 'folded');
    fold.addEventListener('click', () => {
      const folded = !host.classList.contains('folded');
      setFolded(folded);
      try {
        localStorage.setItem('deepspacelive.card', folded ? 'folded' : 'open');
      } catch {
        // Not kept, then.
      }
    });

    this.cams.className = 'cams';
    this.cams.setAttribute('aria-label', 'Camera');

    const figures = document.createElement('div');
    figures.className = 'figures';
    const craft = document.createElement('figure');
    // The same model the design notes turn, held still.
    craft.innerHTML = '<figcaption class="label">Craft</figcaption>';
    craft.prepend(createCraftView(true).canvas);
    this.planFigure.innerHTML = `<svg xmlns="${NS}" viewBox="0 0 ${PLAN.w} ${PLAN.h}" fill="none" stroke="currentColor" stroke-width="0.8"></svg><figcaption class="label"></figcaption>`;
    figures.append(craft, this.planFigure);

    // Nine readouts, three to a row. Their names and figures are the system's.
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (let i = 0; i < 9; i++) {
      const cell = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'label';
      const line = document.createElement('div');
      line.className = 'value';
      const value = document.createElement('span');
      const unit = document.createElement('small');
      line.append(value, unit);
      cell.append(name, line);
      grid.append(cell);
      this.cells.push({ name, value, unit });
    }
    // Attitude dial with its two angles, and the pair of clocks.
    const instruments = document.createElement('div');
    instruments.className = 'instruments';
    const row = (key: string, label: string): string => `<div class="label">${label}</div><div class="value"><span data-k="${key}"></span></div>`;
    instruments.innerHTML =
      `<figure>${ATTITUDE_SVG}</figure>` +
      `<div>${row('roll', 'Roll')}${row('pitch', 'Pitch')}</div>` +
      `<div>${row('far', 'Since deploy')}${row('craft', 'Craft clock')}</div>`;
    this.horizon = instruments.querySelector('.horizon') as SVGGElement;
    this.pointer = instruments.querySelector('.pointer') as SVGPathElement;

    // Light curve: how bright the picture is.
    const light = document.createElement('div');
    light.className = 'light';
    light.innerHTML = '<div class="label legend"><span data-k="light"></span><span class="right">power <b data-k="power"></b></span></div>';
    Object.assign(this.trace.style, { width: '100%', height: `${TRACE_H}px` });
    light.append(this.trace);

    const left = document.createElement('div');
    left.append(figures, instruments);
    this.audioSlot.append(grid, light);
    const columns = document.createElement('div');
    columns.className = 'columns';
    columns.append(left, this.audioSlot);
    host.append(head, this.cams, columns);
    for (const el of host.querySelectorAll<HTMLElement>('[data-k]')) this.readouts[el.dataset.k!] = el;

    this.setScene(scene);
  }

  setVisible(visible: boolean): void {
    this.host.hidden = !visible;
  }

  /** Moves the card to the craft at another system: its cameras, its plan and its readouts replace the last one's. */
  setScene(scene: Config['scene']): void {
    const system = systemAt(scene);
    this.scene = scene;
    this.card = system.card;
    this.shown = null;
    this.view = null;
    this.camTabs.clear();
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = 'Camera';
    this.cams.replaceChildren(
      label,
      ...system.cameras.map(({ view, label: text }) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.addEventListener('click', () => {
          this.pickView(view);
          b.blur(); // keep the keys working after a click
        });
        this.camTabs.set(view, b);
        return b;
      }),
    );
    this.card.cells.forEach(([, name], i) => {
      this.cells[i].name.textContent = name;
      this.cells[i].value.textContent = this.cells[i].unit.textContent = '';
    });
    this.movePlan = this.card.plan.mount(this.planFigure.querySelector('svg')!);
    this.planFigure.querySelector('figcaption')!.textContent = this.card.plan.caption;
    this.readouts.light.textContent = this.card.light;
  }

  /** Marks the camera in use; cheap enough to call every frame. */
  syncView(view: ViewName): void {
    if (view === this.view) return;
    this.view = view;
    for (const [name, tab] of this.camTabs) tab.setAttribute('aria-pressed', String(name === view));
  }

  /**
   * Brackets round the things in the picture that are too small to find unaided: another craft, a star, the
   * pulsar seen through an ordinary lens. Each is given by name, where it shows (-1..1 each way) and a note to
   * put after its name, such as how far off it is. A marker is made the first time its name comes up, and
   * hidden whenever the name is left out.
   */
  track(targets: { name: string; x: number; y: number; note?: string }[]): void {
    for (const at of targets) {
      let mark = this.marks.get(at.name);
      if (!mark) {
        const el = document.createElement('div');
        el.className = 'mark';
        el.innerHTML =
          `<svg xmlns="${NS}" viewBox="-14 -14 28 28" fill="none" stroke="currentColor" stroke-width="1"><path d="M-12 -6V-12H-6M6 -12H12V-6M12 6V12H6M-6 12H-12V6"/></svg>` +
          `<span class="label">${at.name} <b></b></span>`;
        document.body.append(el);
        this.marks.set(at.name, (mark = { el, range: el.querySelector('b') as HTMLElement, text: '' }));
      }
      const px = (at.x * 0.5 + 0.5) * window.innerWidth;
      const py = (0.5 - at.y * 0.5) * window.innerHeight;
      mark.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      const text = at.note ?? '';
      if (text !== mark.text) mark.range.textContent = mark.text = text;
    }
    for (const [name, mark] of this.marks) mark.el.hidden = !targets.some((t) => t.name === name);
  }

  /** Call once per rendered frame while the card is shown. `light`: the picture's brightness, when it is being read. */
  update(elapsedMs: number, r: Reading, light: number | null): void {
    this.farTime += elapsedMs / 1000;
    const craft = this.card.craft(r.shot);
    let feed = this.feeds.get(craft.key);
    if (!feed) this.feeds.set(craft.key, (feed = { samples: new Float32Array(TRACE_SAMPLES).fill(NaN), head: 0, peak: 0 }));
    if (craft.key !== this.shown) {
      this.shown = craft.key;
      this.unit.textContent = craft.label;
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

    const figures = this.card.read(r, craft.rate);
    this.card.cells.forEach(([key], i) => {
      const [value, unit = ''] = figures[key] ?? ['—'];
      this.cells[i].value.textContent = value;
      this.cells[i].unit.textContent = unit;
    });
    this.movePlan(r);

    // Attitude against the craft's own up: the sky's, round a hole or a star; at the ring the floor's, the way to
    // the axis (and outside it, away from its back). Up lands in the frame at (right·up, top·up), and the view's
    // pitch is forward·up.
    const deg = 180 / Math.PI;
    const m = r.cam.mat;
    const u = r.ring ? r.ring.frame[1].map((x) => (r.ring!.height < 0 ? -x : x)) : [0, 1, 0];
    const along = (o: number): number => m[o] * u[0] + m[o + 1] * u[1] + m[o + 2] * u[2];
    const roll = Math.atan2(along(0), along(3)) * deg;
    const pitch = Math.asin(Math.max(-1, Math.min(1, along(6)))) * deg;
    this.horizon.setAttribute('transform', `rotate(${roll.toFixed(2)}) translate(0 ${(pitch * PITCH_SCALE).toFixed(2)})`);
    this.pointer.setAttribute('transform', `rotate(${roll.toFixed(2)})`);
    // Rounded to a tenth, and never minus nothing.
    const angle = (a: number): string => `${(Math.abs(a) < 0.05 ? 0 : a).toFixed(1)}°`;
    this.readouts.roll.textContent = angle(roll);
    this.readouts.pitch.textContent = angle(pitch);
    // Both clocks count from deployment; the craft's runs slow against the far one.
    this.readouts.craft.textContent = clock(r.mission * craft.rate);
    this.readouts.far.textContent = clock(r.mission);

    if (light !== null && this.farTime >= this.settleUntil) {
      // Power is the light now against the brightest the craft has seen lately.
      feed.peak = Math.max(feed.peak * 0.9995, light);
      this.readouts.power.textContent = `${Math.round((light / feed.peak) * 100)}%`;
      feed.samples[feed.head] = light;
      feed.head = (feed.head + 1) % TRACE_SAMPLES;
      this.drawTrace(feed);
    }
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
