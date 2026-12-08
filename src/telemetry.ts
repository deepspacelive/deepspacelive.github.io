import type { Stats } from './render/renderer';
import { Trend } from './trend';

/** One label/value cell of the readout grid. */
interface Cell {
  value: HTMLSpanElement;
  unit: HTMLElement;
}

/**
 * The instrument panel in the bottom-left corner: a readout grid and a
 * frame-time trace, with room below for the audio scopes. One quiet glass
 * panel with hairline rules, so it sits in the picture instead of on it.
 * Its look lives in index.html (#dock).
 */
export class Telemetry {
  /** Where the audio scopes mount: the panel's last section. */
  readonly audioHost: HTMLElement;

  private readonly stats = document.createElement('section');
  private readonly cells: Record<string, Cell> = {};
  private readonly trend: Trend;
  private readonly source = document.createElement('div');
  private fps = 0;
  private clock = 0;

  constructor(private readonly dock: HTMLElement) {
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const [key, label] of [
      ['fps', 'Frame rate'], ['gpu', 'GPU'], ['scale', 'Scale'],
      ['quality', 'Quality'], ['scene', 'Render'], ['audio', 'Audio'],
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
      this.cells[key] = { value, unit };
    }
    this.stats.append(grid);
    this.trend = new Trend(this.stats);
    this.audioHost = document.createElement('section');
    // Shown only when the section sits in the observer card: there the sound is the craft's own instrument.
    this.source.className = 'label source';
    this.audioHost.append(this.source);
    dock.append(this.stats, this.audioHost);
  }

  /** Moves the audio section into `parent`: this panel, or the observer card, where it is named as the instrument `source`. */
  placeAudio(parent: HTMLElement, source: string): void {
    this.source.textContent = source;
    if (this.audioHost.parentElement !== parent) parent.append(this.audioHost);
  }

  /** Shows or hides the two halves; the panel disappears when both are off. */
  setVisible(stats: boolean, audio: boolean, audioHere = true): void {
    this.stats.hidden = !stats;
    this.audioHost.hidden = !audio;
    this.dock.hidden = !stats && !(audio && audioHere);
  }

  /** Call once per rendered frame while the stats are shown. */
  update(elapsedMs: number, s: Stats, audio: string): void {
    const now = 1000 / Math.max(elapsedMs, 1);
    this.fps += (now - this.fps) * 0.05;
    this.trend.push(now, s.gpuMs);
    this.clock += elapsedMs;
    if (this.clock < 250) return;
    this.clock = 0;

    const set = (key: string, value: string, unit = '') => {
      this.cells[key].value.textContent = value;
      this.cells[key].unit.textContent = unit;
    };
    set('fps', this.fps.toFixed(0), 'fps');
    set('gpu', s.gpuMs === null ? '—' : s.gpuMs.toFixed(1), s.gpuMs === null ? '' : 'ms');
    set('scale', s.scale.toFixed(2), s.hdrOutput ? 'hdr' : 'sdr');
    set('quality', s.bakeProgress < 1 ? `${(s.bakeProgress * 100).toFixed(0)}%` : s.quality, s.bakeProgress < 1 ? 'baking' : '');
    set('scene', `${s.sceneW}×${s.sceneH}`);
    const level = /^(-?\d+) dBFS$/.exec(audio);
    set('audio', level ? level[1] : audio.replace(/ \(.*\)$/, ''), level ? 'dB' : '');
  }
}
