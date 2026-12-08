import { pulseGain, SEEN_PERIOD } from '../scene/pulsar';

/**
 * The pulsar, put into sound. Nothing here is composed: each voice is a quantity the craft measures, brought
 * into hearing by one stated rule.
 *
 * - The field. The star's field turns with it, and the craft's magnetometer reads it going round: once in
 *   SEEN_PERIOD seconds, a little longer than the star's own turn, since the craft goes round the same way.
 *   That is 0.04 hertz, a pure tone, since a dipole's field at one place follows the turning axis exactly.
 *   Played 4096 times faster (twelve octaves up) it is a tone near 170 hertz. The two components across the
 *   line of sight go to the left and right ears. They are a quarter-turn apart, as the two components of
 *   anything that goes round are, so the phase scope draws the turning itself.
 * - The field's pressure goes as its strength squared, and that rises and falls twice in a turn: the same
 *   speeding-up puts it an octave above the tone.
 * - How strong the field is at the craft, in real time: twice as strong with a pole overhead as over the magnetic
 *   equator. It sets how loud both tones are, so they swell as a pole comes round and sink between.
 * - The radio pulse, in real time and unshifted: the power the radio array takes in, put straight on the
 *   speaker, as pulsar recordings are made. A burst of noise a tenth of a second long, twice a turn, on a faint
 *   steady hiss that is the receiver's own noise.
 */
const SPEED = 4096;
const TONE_HZ = SPEED / SEEN_PERIOD;

export class PulsarVoice {
  /** Everything this voice makes comes out here. */
  readonly out: GainNode;
  private readonly swell: GainNode;
  private readonly burst: GainNode;
  private readonly sources: AudioScheduledSourceNode[] = [];
  /** The audio clock's time of the last pulse put on it, so that none is put on twice. */
  private booked = -1;

  constructor(private readonly context: AudioContext) {
    const ctx = context;
    this.out = ctx.createGain();
    this.out.gain.value = 0;

    // ---- the field's turning: the same tone in both ears, a quarter-turn apart
    this.swell = ctx.createGain();
    this.swell.gain.value = 0.5;
    const merge = ctx.createChannelMerger(2);
    const tone = (hz: number, level: number, late: number, ear: number | null): void => {
      const osc = ctx.createOscillator();
      osc.frequency.value = hz;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain);
      if (ear === null) {
        gain.connect(merge, 0, 0);
        gain.connect(merge, 0, 1);
      } else {
        gain.connect(merge, 0, ear);
      }
      // A quarter-turn late is a quarter of a cycle after the other ear's.
      osc.start(ctx.currentTime + 0.05 + late / hz);
      this.sources.push(osc);
    };
    tone(TONE_HZ, 0.05, 0, 0);
    tone(TONE_HZ, 0.05, 0.25, 1);
    // The pressure, an octave up and in the middle: it has no direction to turn.
    tone(TONE_HZ * 2, 0.014, 0, null);
    merge.connect(this.swell).connect(this.out);

    // ---- the radio array: its own hiss, and the pulse
    const seconds = 2;
    const buffer = ctx.createBuffer(2, seconds * ctx.sampleRate, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    // The array's band, brought down whole: wide, with no pitch of its own.
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1100;
    band.Q.value = 0.6;
    const hiss = ctx.createGain();
    hiss.gain.value = 0.004;
    this.burst = ctx.createGain();
    this.burst.gain.value = 0;
    noise.connect(band);
    band.connect(hiss).connect(this.out);
    band.connect(this.burst).connect(this.out);
    noise.start();
    this.sources.push(noise);
  }

  /**
   * Call once a frame. `field`: the field's strength at the craft, 1 to 2. `toPulse`: seconds until a pole next
   * sweeps over the craft, or null while the star is held still, and `pulse`, which one that is. `width`: how long
   * the beam takes to cross, in seconds (one standard deviation).
   */
  follow(field: number, toPulse: number | null, pulse: number, width: number): void {
    const now = this.context.currentTime;
    // As loud as the field is strong: half as loud over the magnetic equator as under a pole.
    this.swell.gain.setTargetAtTime(field / 2, now, 0.3);
    // The pulse is shorter than a few frames: it goes on the audio clock ahead of time, not frame by frame.
    if (toPulse === null || toPulse > 0.6 || toPulse < 4 * width) return;
    const at = now + toPulse;
    if (Math.abs(at - this.booked) < 2) return;
    this.booked = at;
    const n = 48;
    const shape = new Float32Array(n);
    // No two pulses are alike. This one is as strong as the radio record draws it.
    const peak = 0.7 * pulseGain(pulse);
    for (let i = 0; i < n; i++) {
      const x = ((i / (n - 1)) * 2 - 1) * 4;
      shape[i] = i === 0 || i === n - 1 ? 0 : peak * Math.exp(-0.5 * x * x);
    }
    try {
      this.burst.gain.setValueCurveAtTime(shape, at - 4 * width, 8 * width);
    } catch {
      /* the curve overlaps one already on the clock: that pulse is the same one */
    }
  }

  dispose(): void {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* never started */
      }
    }
    this.out.disconnect();
  }
}
