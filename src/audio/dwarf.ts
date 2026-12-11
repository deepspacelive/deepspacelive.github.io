import { PAIR_SECONDS } from '../scene/dwarf';

/**
 * The white dwarf's pair, put into sound by one rule: its light, as the craft's photometer takes it, played
 * 4096 times faster (twelve octaves up).
 *
 * - One turn of the pair, 3.9 hours, then lasts about three and a half seconds. In each the light swells as the
 *   bright spot on the disk's rim comes round to face the craft, and dips as the red star crosses in front.
 * - The pair's light flickers all the time, by a few per cent over seconds and minutes, more at the slow end
 *   than the fast. Sped up, that is a hiss and crackle weighted towards the low notes.
 * - There is no tone. Pairs like this can brighten and fade every few seconds almost in time, but they do it in
 *   outburst and hardly ever between (Warner 2004).
 */
const SPEED = 4096;

export class DwarfVoice {
  /** Everything this voice makes comes out here. */
  readonly out: GainNode;
  private readonly sources: AudioScheduledSourceNode[] = [];

  constructor(context: AudioContext) {
    const ctx = context;
    this.out = ctx.createGain();
    this.out.gain.value = 0;

    // ---- the swell: the pair's light through one turn, as a level the rest is played at
    const turn = PAIR_SECONDS / SPEED;
    const shape = ctx.createBuffer(1, Math.round(turn * ctx.sampleRate), ctx.sampleRate);
    const level = shape.getChannelData(0);
    for (let i = 0; i < level.length; i++) {
      const phase = i / level.length;
      const near = (at: number): number => Math.min(Math.abs(phase - at), 1 - Math.abs(phase - at));
      // The spot faces the craft three quarters of the way through the turn (Ribeiro and others 2007); the red
      // star crosses at the turn's start.
      level[i] = 0.5 + 0.35 * Math.exp(-((near(0.75) / 0.13) ** 2)) - 0.4 * Math.exp(-((near(0) / 0.035) ** 2));
    }
    const swell = ctx.createBufferSource();
    swell.buffer = shape;
    swell.loop = true;
    const light = ctx.createGain();
    light.gain.value = 0;
    swell.connect(light.gain);
    light.connect(this.out);

    // ---- the flicker: noise that is stronger the slower it is, a different run in each ear
    const seconds = 4;
    const buffer = ctx.createBuffer(2, seconds * ctx.sampleRate, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        // A leaky running sum of white noise: its power falls with frequency, as the flicker's does.
        last = 0.985 * last + 0.07 * (Math.random() * 2 - 1);
        data[i] = last;
      }
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const floor = ctx.createBiquadFilter();
    floor.type = 'highpass';
    floor.frequency.value = 45;
    const crackle = ctx.createGain();
    crackle.gain.value = 0.22;
    noise.connect(floor).connect(crackle).connect(light);

    for (const s of [swell, noise]) {
      s.start();
      this.sources.push(s);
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
