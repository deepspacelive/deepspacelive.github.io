import session from './jupiter.session.json';
import processorCode from './loopromeda-processor.js?raw';
import { DwarfVoice } from './dwarf';
import { PulsarVoice } from './pulsar';
import type { PulsarState } from '../scene/pulsar';
import { PULSE_SIGMA } from '../scene/pulsar';

/**
 * Background ambience, synthesised live by Loopromeda's audio engine running
 * in an AudioWorklet. Nothing is streamed or sampled: the worklet is handed a
 * Loopromeda project (audio/jupiter.loopromeda.json, pre-digested into port
 * messages by `npm run audio`) and plays it.
 *
 * Browsers only let audio start after a user gesture, so until one happens
 * this waits for the first pointer or key press.
 */
export class Ambience {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private stereo: { left: AnalyserNode; right: AnalyserNode; sampleRate: number } | null = null;
  private readonly scope = new Float32Array(2048);
  private starting: Promise<void> | null = null;
  private volume = 0.6;
  private place: { low: BiquadFilterNode; high: BiquadFilterNode; level: GainNode } | null = null;
  private closeness = 0;
  private enabled = false;
  private held = false;
  /** Which system is listened to. Each has its own voice; only the one on watch is let through. */
  private scene: 'hole' | 'pulsar' | 'dwarf' | 'ring' = 'hole';
  private holeBus: GainNode | null = null;
  private pulsar: PulsarVoice | null = null;
  private dwarf: DwarfVoice | null = null;

  /** Moves the listening to another system: its sound comes up as the last one's goes down. */
  setScene(scene: 'hole' | 'pulsar' | 'dwarf' | 'ring'): void {
    if (scene === this.scene) return;
    this.scene = scene;
    this.applyScene(0.8);
  }

  /** Call once a frame at the pulsar, with where its field stands (see PulsarVoice.follow). */
  followPulsar(state: PulsarState): void {
    if (this.scene === 'pulsar' && this.context?.state === 'running') this.pulsar?.follow(state.field, state.toPulse, state.nextPulse, PULSE_SIGMA);
  }

  private applyScene(seconds: number): void {
    const { context, gain, holeBus } = this;
    if (!context || !gain || !holeBus) return;
    const now = context.currentTime;
    if (this.scene === 'pulsar' && !this.pulsar) {
      this.pulsar = new PulsarVoice(context);
      this.pulsar.out.connect(gain);
    }
    const glide = (param: AudioParam, value: number): void => {
      if (seconds > 0) param.setTargetAtTime(value, now, seconds / 3);
      else param.value = value;
    };
    glide(holeBus.gain, this.scene === 'hole' ? 1 : 0);
    if (this.scene === 'dwarf' && !this.dwarf) {
      this.dwarf = new DwarfVoice(context);
      this.dwarf.out.connect(gain);
    }
    if (this.pulsar) glide(this.pulsar.out.gain, this.scene === 'pulsar' ? 1 : 0);
    if (this.dwarf) glide(this.dwarf.out.gain, this.scene === 'dwarf' ? 1 : 0);
  }

  /** Turns the ambience on or off; safe to call repeatedly. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) void this.ensureStarted();
    this.apply();
  }

  /** 0..1. */
  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    this.apply();
  }

  /** Silences the ambience while the wallpaper is paused or hidden. */
  setHeld(held: boolean): void {
    this.held = held;
    this.apply();
  }

  /** Left and right analysers once audio is running, for the scopes. */
  taps(): { left: AnalyserNode; right: AnalyserNode; sampleRate: number } | null {
    return this.context?.state === 'running' ? this.stereo : null;
  }

  /** For the stats overlay: the context's state and the output level in dBFS. */
  status(): string {
    if (!this.enabled) return 'off';
    if (!this.context || !this.analyser) return 'starting';
    if (this.context.state !== 'running') return `${this.context.state} (click to start)`;
    this.analyser.getFloatTimeDomainData(this.scope);
    let sum = 0;
    for (const v of this.scope) sum += v * v;
    return `${(10 * Math.log10(sum / this.scope.length + 1e-12)).toFixed(0)} dBFS`;
  }

  /**
   * How far in the craft is: 1 on the inner (arc) orbit, 0 on the outer (limb).
   * Closer to the hole the gas is denser and the magnetic field stronger, so
   * the waves the mast's whiskers pick up are stronger and sit higher: the
   * sound gets a little louder and brighter and loses some of its low end.
   * This tilts the spectrum; it does not shift the pitch.
   */
  setCloseness(c: number): void {
    const next = Math.max(0, Math.min(1, c));
    if (Math.abs(next - this.closeness) < 0.01) return;
    this.closeness = next;
    this.applyCloseness(1.5);
  }

  private applyCloseness(seconds: number): void {
    const { context, place } = this;
    if (!context || !place) return;
    const c = this.closeness;
    const now = context.currentTime;
    const glide = (param: AudioParam, value: number): void => {
      if (seconds > 0) param.setTargetAtTime(value, now, seconds);
      else param.value = value;
    };
    // Decibels on the inner orbit: highs +5, lows -3, level +1.5.
    glide(place.high.gain, 5 * c);
    glide(place.low.gain, -3 * c);
    glide(place.level.gain, Math.pow(10, (1.5 * c) / 20));
  }

  private apply(): void {
    const { context, gain } = this;
    if (!context || !gain) return;
    const audible = this.enabled && !this.held;
    // The reference recording sits near -32 dBFS; the gain brings the default
    // volume up to a comfortable background level. Ramped, so no clicks.
    gain.gain.setTargetAtTime(audible ? this.volume * 3 : 0, context.currentTime, audible ? 1.2 : 0.25);
    if (audible && context.state === 'suspended') void context.resume().catch(() => undefined);
    // Stop the audio thread entirely once the fade-out has finished.
    if (!audible) window.setTimeout(() => { if (!(this.enabled && !this.held)) void context.suspend(); }, 1500);
  }

  private ensureStarted(): Promise<void> {
    this.starting ??= this.start().catch((e) => {
      console.warn('ambience unavailable:', e);
    });
    return this.starting;
  }

  private async start(): Promise<void> {
    if (!('audioWorklet' in AudioContext.prototype)) throw new Error('AudioWorklet is not supported here');
    const context = new AudioContext({ latencyHint: 'playback' });
    // The processor is inlined in the page, so the build stays a single
    // self-contained file. A Blob URL works on http(s); a page opened from
    // file:// has an opaque origin that may not load its own Blobs as a
    // worklet module, so a data: URL is the fallback.
    const url = URL.createObjectURL(new Blob([processorCode], { type: 'text/javascript' }));
    try {
      await context.audioWorklet.addModule(url);
    } catch {
      const bytes = new TextEncoder().encode(processorCode);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      await context.audioWorklet.addModule(`data:text/javascript;base64,${btoa(binary)}`);
    } finally {
      URL.revokeObjectURL(url);
    }
    const node = new AudioWorkletNode(context, 'loopromeda-synth', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    for (const message of session as unknown[]) node.port.postMessage(message);

    const gain = context.createGain();
    gain.gain.value = 0;
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    // Where the craft is colours what its sensors pick up (see setCloseness).
    const low = context.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 140;
    const high = context.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 900;
    const place = context.createGain();
    this.place = { low, high, level: place };
    const holeBus = context.createGain();
    node.connect(low).connect(high).connect(place).connect(holeBus).connect(gain).connect(context.destination);
    gain.connect(analyser);
    this.context = context;
    this.gain = gain;
    this.analyser = analyser;
    this.holeBus = holeBus;
    this.applyCloseness(0);
    this.applyScene(0);

    // Separate left and right taps for the spectrogram and the phase scope.
    const splitter = context.createChannelSplitter(2);
    const left = context.createAnalyser();
    const right = context.createAnalyser();
    for (const a of [left, right]) {
      a.fftSize = 8192;
      a.smoothingTimeConstant = 0.5;
    }
    gain.connect(splitter);
    splitter.connect(left, 0);
    splitter.connect(right, 1);
    this.stereo = { left, right, sampleRate: context.sampleRate };

    if (context.state !== 'running') {
      const wake = () => {
        if (this.enabled && !this.held) void context.resume().catch(() => undefined);
        if (context.state === 'running') {
          window.removeEventListener('pointerdown', wake);
          window.removeEventListener('keydown', wake);
        }
      };
      window.addEventListener('pointerdown', wake);
      window.addEventListener('keydown', wake);
    }
    this.apply();
  }
}
