import groteskUrl from '@fontsource/space-grotesk/files/space-grotesk-latin-300-normal.woff2?inline';
import { VIEWS, type ViewName } from './config';
import type { ShotMode } from './scene/camera';

/**
 * The mark: a body and the ring or orbit round it, tilted so the far half
 * passes behind and the near half in front. It stands for whatever the page
 * is observing, not for the black hole alone. Light strokes, to match the wordmark.
 */
export const MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round"><defs><mask id="mark-far"><rect width="32" height="32" fill="#fff" stroke="none"/><circle cx="16" cy="16" r="8.5" fill="#000" stroke="none"/></mask></defs><circle cx="16" cy="16" r="7" stroke-width="1.4"/><g transform="rotate(-20 16 16)"><path mask="url(#mark-far)" d="M2 16A14 4.6 0 0 1 30 16" stroke-width="1.2"/><path d="M2 16A14 4.6 0 0 0 30 16" stroke-width="1.2"/></g></svg>';

// The two outer craft (wide, edge) are not offered yet: they are reached with `shot=` only.
const SHOTS: ShotMode[] = ['arc', 'limb'];

/** The key shown under the title bar while an instrument map is on screen. */
const SCALES: Record<Exclude<ViewName, 'wfi' | 'chase'>, { title: string; ticks: [string, string, string]; note: string }> = {
  spm: {
    title: 'SPM · line shift',
    ticks: ['−30% redder', '0', 'bluer +30%'],
    note: 'Blue: gas coming towards the craft. Red: gas leaving, and everything close to the hole, where light reddens as it climbs away.',
  },
  tir: {
    title: 'TIR · temperature seen',
    ticks: ['1500 K', '4000 K', '6500 K'],
    note: "The gas's own heat. The outer gas is a third as bright as the core, so it stays in view here where the other instruments lose it.",
  },
  xrm: {
    title: 'XRM · iron line energy',
    ticks: ['4.5 keV', '6.4 keV', '8.3 keV'],
    note: 'The corona hugging the hole, and the inner gas it lights. The outer disk reflects too little to show. Hawking radiation is not in this picture: this hole glows at about 6 × 10⁻¹⁶ K, in waves longer than its own width, far beyond any detector.',
  },
};

/**
 * Title bar, top-left: the mark and wordmark, then one tab per camera framing.
 * It wears the same glass as the other panels and hides together with them.
 */
export class Brand {
  private readonly tabs = new Map<ShotMode, HTMLButtonElement>();
  private current: ShotMode | null = null;
  private readonly viewTabs = new Map<ViewName, HTMLButtonElement>();
  private currentView: ViewName | null = null;
  private readonly scale = document.getElementById('scale');
  private shown = true;
  /** The copyright line in the bottom-right corner; it shows and hides with the bar. */
  private readonly credit = document.getElementById('credit');

  constructor(
    private readonly host: HTMLElement,
    pick: (shot: ShotMode) => void,
    pickView: (view: ViewName) => void,
    about: () => void,
  ) {
    // The wordmark's face travels inside the page: wallpaper hosts run offline.
    const face = new FontFace('Space Grotesk', `url(${groteskUrl}) format('woff2')`, { weight: '300' });
    document.fonts.add(face);
    void face.load().catch(() => undefined); // the fallback stack is close enough

    // The mark stands for what the page is observing, so it is also the way to the notes on it.
    const logo = document.createElement('button');
    logo.type = 'button';
    logo.className = 'logo';
    logo.title = 'About this system';
    logo.addEventListener('click', () => {
      about();
      logo.blur();
    });
    logo.innerHTML = `${MARK_SVG}<span class="word">deepspace<b>live</b></span>`;
    const nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Camera framing');
    for (const shot of SHOTS) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.textContent = shot;
      tab.addEventListener('click', () => {
        pick(shot);
        tab.blur(); // keep 1 / 2 / 0 / H working after a click
      });
      this.tabs.set(shot, tab);
      nav.append(tab);
    }
    // Second group: whose instrument is on screen, and after them the view of the craft from outside.
    const views = document.createElement('nav');
    views.setAttribute('aria-label', 'Instrument');
    for (const view of VIEWS) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.textContent = view;
      tab.addEventListener('click', () => {
        pickView(view);
        tab.blur();
      });
      this.viewTabs.set(view, tab);
      views.append(tab);
    }
    host.append(logo, nav, views);
    host.hidden = false;
    if (this.credit) this.credit.hidden = false;
  }

  setVisible(visible: boolean): void {
    if (visible === this.shown) return;
    this.shown = visible;
    this.host.hidden = !visible;
    if (this.credit) this.credit.hidden = !visible;
    if (this.scale) this.scale.hidden = !visible || this.currentView === 'wfi' || this.currentView === 'chase' || this.currentView === null;
  }

  /** Marks the tab of the framing in use; cheap enough to call every frame. */
  sync(shot: ShotMode, view: ViewName): void {
    if (shot !== this.current) {
      this.current = shot;
      for (const [name, tab] of this.tabs) tab.setAttribute('aria-pressed', String(name === shot));
    }
    if (view !== this.currentView) {
      this.currentView = view;
      for (const [name, tab] of this.viewTabs) tab.setAttribute('aria-pressed', String(name === view));
      if (this.scale) {
        this.scale.hidden = !this.shown || view === 'wfi' || view === 'chase';
        if (view !== 'wfi' && view !== 'chase') {
          const key = SCALES[view];
          this.scale.dataset.view = view;
          this.scale.innerHTML =
            `<div class="label">${key.title}</div><div class="bar"></div>` +
            `<div class="label ticks">${key.ticks.map((t) => `<span>${t}</span>`).join('')}</div><p>${key.note}</p>`;
        }
      }
    }
  }
}
