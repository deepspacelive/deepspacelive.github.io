import groteskUrl from '@fontsource/space-grotesk/files/space-grotesk-latin-300-normal.woff2?inline';
import type { Config, ViewName } from './config';
import { SYSTEMS, systemAt } from './systems';
import type { ShotMode } from './scene/camera';

/**
 * The mark: a body and the ring or orbit round it, tilted so the far half
 * passes behind and the near half in front. It stands for whatever the page
 * is observing, not for the black hole alone. Light strokes, to match the wordmark.
 */
export const MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round"><defs><mask id="mark-far"><rect width="32" height="32" fill="#fff" stroke="none"/><circle cx="16" cy="16" r="8.5" fill="#000" stroke="none"/></mask></defs><circle cx="16" cy="16" r="7" stroke-width="1.4"/><g transform="rotate(-20 16 16)"><path mask="url(#mark-far)" d="M2 16A14 4.6 0 0 1 30 16" stroke-width="1.2"/><path d="M2 16A14 4.6 0 0 0 30 16" stroke-width="1.2"/></g></svg>';

/**
 * Title bar, top-left: the mark and wordmark, the system on watch (a list drops from it to move to another),
 * then a tab for each craft there. Which of a craft's cameras is on screen is chosen on the craft's own card.
 * It wears the same glass as the other panels and hides together with them.
 */
/** An app the bar offers: its tab, and the sheet the tab opens. */
export interface App {
  id: 'mac' | 'android';
  label: string;
  title: string;
  open: () => void;
  /** Drawn in place of the label where the bar has no room for it (index.html). */
  icon?: string;
}

export class Brand {
  private readonly tabs = new Map<ShotMode, HTMLButtonElement>();
  private current: ShotMode | null = null;
  private currentView: ViewName | null = null;
  /** True while the view on screen is a map that has a key. */
  private keyed = false;
  private readonly scale = document.getElementById('scale');
  private shown = true;
  /** The copyright line in the bottom-right corner; it shows and hides with the bar. */
  private readonly credit = document.getElementById('credit');
  /**
   * The list of systems. It hangs under the bar but is not inside it: glass inside glass has nothing of the
   * picture left to blur.
   */
  private readonly menu = document.createElement('div');
  private menuButton: HTMLButtonElement | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly pick: (shot: ShotMode) => void,
    private readonly about: () => void,
    private scene: Config['scene'],
    private readonly pickScene: (scene: Config['scene']) => void,
    /** The apps the bar offers, each opening its sheet; none, and the bar has no entry for them. */
    private readonly apps: readonly App[] = [],
  ) {
    // The wordmark's face travels inside the page: wallpaper hosts run offline.
    const face = new FontFace('Space Grotesk', `url(${groteskUrl}) format('woff2')`, { weight: '300' });
    document.fonts.add(face);
    void face.load().catch(() => undefined); // the fallback stack is close enough

    // The mark stands for what the page is observing, so it is also the way to the notes on it.
    const logo = document.createElement('button');
    logo.type = 'button';
    logo.className = 'logo';
    logo.title = 'Notes on this system';
    logo.addEventListener('click', () => {
      about();
      logo.blur();
    });
    logo.innerHTML = `${MARK_SVG}<span class="word">deepspace<b>live</b></span>`;
    host.append(logo);
    host.hidden = false;
    if (this.credit) this.credit.hidden = false;
    this.menu.id = 'systems';
    this.menu.setAttribute('role', 'listbox');
    this.menu.setAttribute('aria-label', 'System');
    this.menu.hidden = true;
    document.body.append(this.menu);
    // Anything else that is pressed puts the list away.
    window.addEventListener('pointerdown', (e) => {
      if (this.menu.hidden || !(e.target instanceof Node)) return;
      if (!this.menu.contains(e.target) && !this.menuButton?.contains(e.target)) this.openMenu(false);
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.menu.hidden) this.openMenu(false);
    });
    window.addEventListener('resize', () => this.openMenu(false));
    this.layout();
  }

  private openMenu(open: boolean): void {
    this.menu.hidden = !open;
    if (open && this.menuButton) {
      // Under its entry, and no further right than the bar's own margin leaves room for.
      const at = this.menuButton.getBoundingClientRect();
      const bar = this.host.getBoundingClientRect();
      this.menu.style.left = `${Math.max(bar.left, Math.min(at.left, window.innerWidth - bar.left - this.menu.offsetWidth))}px`;
      this.menu.style.top = `${bar.bottom + 6}px`;
    }
    this.menuButton?.setAttribute('aria-expanded', String(open));
  }

  /** Moves the bar to another system: its craft and their instruments replace the last one's. */
  setScene(scene: Config['scene']): void {
    if (scene === this.scene) return;
    this.scene = scene;
    this.layout();
  }

  /** Two groups after the mark, the wider choice first: which system, then which craft there. */
  private layout(): void {
    for (const old of this.host.querySelectorAll('nav')) old.remove();
    this.tabs.clear();
    this.current = null;
    this.currentView = null;
    const group = (label: string): HTMLElement => {
      const nav = document.createElement('nav');
      nav.setAttribute('aria-label', label);
      this.host.append(nav);
      return nav;
    };
    const tab = (nav: HTMLElement, text: string, title: string, act: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (title) b.title = title;
      b.addEventListener('click', () => {
        act();
        b.blur(); // keep 1 / 2 / 0 / H working after a click
      });
      nav.append(b);
      return b;
    };
    const here = systemAt(this.scene);
    // The system is one entry that names where the page is; the others wait in the list under it.
    this.openMenu(false);
    const system = group('System');
    this.menuButton = tab(system, here.label, 'Move to another system', () => this.openMenu(this.menu.hasAttribute('hidden')));
    this.menuButton.className = 'pick';
    this.menuButton.setAttribute('aria-haspopup', 'listbox');
    this.menuButton.setAttribute('aria-expanded', 'false');
    this.menu.replaceChildren(
      ...SYSTEMS.map((system) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', String(system.scene === this.scene));
        b.innerHTML = `<span>${system.label}</span><small>${system.title}</small>`;
        b.addEventListener('click', () => {
          this.openMenu(false);
          this.pickScene(system.scene);
        });
        return b;
      }),
    );
    // Beside it, the notes on the system the page is at.
    tab(system, 'notes', `Notes on this system: ${here.title.charAt(0).toLowerCase()}${here.title.slice(1)}`, () => this.about()).className = 'about';
    const craft = group('Craft');
    for (const c of here.craft) {
      const b = tab(craft, c.label, c.title, () => c.shot && this.pick(c.shot));
      // A system with one craft has nothing to choose: its tab only says who is looking.
      if (c.shot) this.tabs.set(c.shot, b);
      else b.setAttribute('aria-pressed', 'true');
    }
    // Last, and apart from what is on screen: the page as a desktop picture or a phone's wallpaper.
    if (this.apps.length) {
      const nav = group('Apps');
      nav.className = 'app';
      for (const app of this.apps) {
        const b = tab(nav, app.label, app.title, app.open);
        b.className = app.id;
        if (app.icon) {
          b.setAttribute('aria-label', app.label);
          b.innerHTML = `<span class="long">${app.label}</span>${app.icon}`;
        }
      }
    }
  }

  setVisible(visible: boolean): void {
    if (visible === this.shown) return;
    this.shown = visible;
    this.host.hidden = !visible;
    if (!visible) this.openMenu(false);
    if (this.credit) this.credit.hidden = !visible;
    if (this.scale) this.scale.hidden = !visible || !this.keyed;
  }

  /** Marks the tab of the framing in use; cheap enough to call every frame. */
  sync(shot: ShotMode, view: ViewName): void {
    if (shot !== this.current) {
      this.current = shot;
      for (const [name, tab] of this.tabs) tab.setAttribute('aria-pressed', String(name === shot));
    }
    if (view !== this.currentView) {
      this.currentView = view;
      // The key to the map on screen; a camera that takes a plain picture has none.
      const key = systemAt(this.scene).cameras.find((c) => c.view === view)?.scale;
      this.keyed = key !== undefined;
      if (this.scale) {
        this.scale.hidden = !this.shown || !key;
        if (key) {
          this.scale.dataset.view = view;
          this.scale.dataset.scene = this.scene;
          this.scale.innerHTML =
            `<div class="label">${key.title}</div><div class="bar"></div>` +
            `<div class="label ticks">${key.ticks.map((t) => `<span>${t}</span>`).join('')}</div><p>${key.note}</p>`;
        }
      }
    }
  }
}
