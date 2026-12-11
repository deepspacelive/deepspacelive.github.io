// Works out where the gas of the white dwarf's pair lies, by letting it go and watching: a cloud of particles
// in the pair's turning frame, fed from the point between the stars, pulled by both stars, and made to rub
// against its neighbours (the "sticky particle" scheme of Lin & Pringle 1976, as Whitehurst 1988 used it for
// disks like this one). The picture reads the result as a map: how much gas stands over each place in the
// pair's plane, and how hard it is being struck there.
//
//   node tools/bake-flow.mjs            writes src/scene/flowMap.ts
//   node tools/bake-flow.mjs --preview out.pgm   also writes the map as a picture, to look at
//
// Lengths are in the stars' distance apart, times in the pair's turn over 2 pi. The white dwarf is at the
// origin and the red star at (1, 0); the pair turns so that +x goes towards -z. Keep M1, M2 and DISK_OUT in
// step with src/scene/dwarf.ts.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const M1 = 0.83, M2 = 0.3, DISK_OUT = 0.3;
const MU = M2 / (M1 + M2);
const SIZE = 192;                 // the map is SIZE x SIZE
const X0 = -0.45, Z0 = -0.6, SPAN = 1.2;
const R_IN = 0.045;               // gas inside this has reached the white dwarf, as far as this sum goes
const TURNS = Number(process.env.TURNS ?? 36), KEEP = Number(process.env.KEEP ?? 12);
const COUNT = Number(process.env.COUNT ?? 36000);
const DT = 0.002;
const CELL = 0.008;               // particles this near each other rub
// How much of their difference in speed they lose each time. Gas that meets gas faster than sound is shocked
// and stopped almost at once; gas that only slides past its neighbour hardly feels it, in a disk as quiet as this.
const RUB_SLOW = 0.015, RUB_FAST = 0.35, SOUND = 0.4;
const RUB_EVERY = 4;

// A small generator of our own, so that the map is the same every time it is made.
let seed = 12345;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

const gradX = (x, z) => {
  const r1 = Math.hypot(x, z), r2 = Math.hypot(x - 1, z);
  return ((1 - MU) * x) / r1 ** 3 + (MU * (x - 1)) / r2 ** 3 - (x - MU);
};
// The point between the stars where neither pulls harder.
let lo = 0.1, hi = 0.9;
for (let i = 0; i < 60; i++) { const mid = 0.5 * (lo + hi); if (gradX(mid, 0) > 0) lo = mid; else hi = mid; }
const L1 = 0.5 * (lo + hi);

const cap = COUNT * 2;
const px = new Float64Array(cap), pz = new Float64Array(cap), vx = new Float64Array(cap), vz = new Float64Array(cap);
let n = 0;
// The disk as it stands between outbursts: gas on round orbits out to its rim, most of it far out.
for (; n < COUNT; n++) {
  const r = R_IN + (DISK_OUT * 0.95 - R_IN) * Math.pow(rand(), 0.55);
  const a = 2 * Math.PI * rand();
  px[n] = r * Math.cos(a); pz[n] = r * Math.sin(a);
  const turn = Math.sqrt((1 - MU) / r) / r - 1;
  vx[n] = turn * pz[n]; vz[n] = -turn * px[n];
}
// What the red star gives: so much in a turn that the disk would be replaced once in sixty turns.
const FEED = COUNT / (2 * Math.PI * 60) * DT;
let owed = 0;

const cells = Math.ceil(SPAN / CELL);
const head = new Int32Array(cells * cells), next = new Int32Array(cap);
const gas = new Float64Array(SIZE * SIZE), struck = new Float64Array(SIZE * SIZE);
let frames = 0;

const steps = Math.round((TURNS * 2 * Math.PI) / DT), from = Math.round(((TURNS - KEEP) * 2 * Math.PI) / DT);
for (let step = 0; step < steps; step++) {
  owed += FEED;
  while (owed >= 1 && n < cap) {
    owed -= 1;
    px[n] = L1 - 0.012; pz[n] = 0.006 * gauss();
    vx[n] = -0.03 + 0.008 * gauss(); vz[n] = 0.008 * gauss();
    n++;
  }
  // Kick, turn (the turning frame's sideways push), kick, drift.
  for (let i = 0; i < n; i++) {
    const x = px[i], z = pz[i];
    const r1 = Math.hypot(x, z), r2 = Math.hypot(x - 1, z);
    const k1 = (1 - MU) / (r1 * r1 * r1), k2 = MU / (r2 * r2 * r2);
    const ax = -(k1 * x + k2 * (x - 1) - (x - MU)), az = -(k1 * z + k2 * z - z);
    let ux = vx[i] + 0.5 * DT * ax, uz = vz[i] + 0.5 * DT * az;
    // dv/dt = (-2 vz, +2 vx): a turning of the velocity, by 2 DT.
    const c = Math.cos(2 * DT), s = Math.sin(2 * DT);
    const wx = ux * c - uz * s, wz = ux * s + uz * c;
    ux = wx + 0.5 * DT * ax; uz = wz + 0.5 * DT * az;
    vx[i] = ux; vz[i] = uz;
    px[i] = x + DT * ux; pz[i] = z + DT * uz;
  }
  // Gone: onto the white dwarf, back into the red star, or flung clear.
  for (let i = 0; i < n; ) {
    const r = Math.hypot(px[i], pz[i]);
    if (r < R_IN || r > 0.62 || px[i] > L1 + 0.01) {
      n--;
      px[i] = px[n]; pz[i] = pz[n]; vx[i] = vx[n]; vz[i] = vz[n];
    } else i++;
  }
  const keep = step >= from;
  if (step % RUB_EVERY === 0) {
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      const cx = Math.floor((px[i] - X0) / CELL), cz = Math.floor((pz[i] - Z0) / CELL);
      if (cx < 0 || cz < 0 || cx >= cells || cz >= cells) { next[i] = -2; continue; }
      const c = cz * cells + cx;
      next[i] = head[c]; head[c] = i;
    }
    for (let c = 0; c < head.length; c++) {
      let i = head[c];
      if (i < 0 || next[i] < 0) continue;
      let mx = 0, mz = 0, m = 0;
      for (let j = i; j >= 0; j = next[j]) { mx += vx[j]; mz += vz[j]; m++; }
      mx /= m; mz /= m;
      for (let j = i; j >= 0; j = next[j]) {
        const dx = vx[j] - mx, dz = vz[j] - mz;
        const rub = dx * dx + dz * dz > SOUND * SOUND ? RUB_FAST : RUB_SLOW;
        vx[j] -= rub * dx; vz[j] -= rub * dz;
        if (keep) {
          const gx = Math.floor(((px[j] - X0) / SPAN) * SIZE), gz = Math.floor(((pz[j] - Z0) / SPAN) * SIZE);
          if (gx >= 0 && gz >= 0 && gx < SIZE && gz < SIZE) struck[gz * SIZE + gx] += rub * (dx * dx + dz * dz);
        }
      }
    }
    if (keep) {
      frames++;
      for (let i = 0; i < n; i++) {
        const gx = Math.floor(((px[i] - X0) / SPAN) * SIZE), gz = Math.floor(((pz[i] - Z0) / SPAN) * SIZE);
        if (gx >= 0 && gz >= 0 && gx < SIZE && gz < SIZE) gas[gz * SIZE + gx]++;
      }
    }
  }
  if (step % 20000 === 0) process.stderr.write(`turn ${(step * DT / (2 * Math.PI)).toFixed(1)} of ${TURNS}: ${n} particles\n`);
}

// Smoothed a little, as any count of particles has to be.
const blur = (f) => {
  const out = new Float64Array(f.length);
  const k = [1, 4, 6, 4, 1];
  const tmp = new Float64Array(f.length);
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    let s = 0;
    for (let d = -2; d <= 2; d++) s += k[d + 2] * f[z * SIZE + Math.min(SIZE - 1, Math.max(0, x + d))];
    tmp[z * SIZE + x] = s / 16;
  }
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    let s = 0;
    for (let d = -2; d <= 2; d++) s += k[d + 2] * tmp[Math.min(SIZE - 1, Math.max(0, z + d)) * SIZE + x];
    out[z * SIZE + x] = s / 16;
  }
  return out;
};
const sigma = blur(gas), hit = blur(struck);
let most = 0;
for (let i = 0; i < sigma.length; i++) most = Math.max(most, sigma[i]);
// How hard a place is struck: the energy its gas loses in a rub, against the energy of going round the white
// dwarf at that distance. Gas that only shears loses next to none; gas the stream runs into loses a good part.
const STRUCK_MOST = Number(process.env.STRUCK_MOST ?? 0.006);
// Two bytes a place: how much gas, over three powers of ten; and how hard it is struck.
const bytes = new Uint8Array(SIZE * SIZE * 2);
let worst = 0;
for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
  const i = z * SIZE + x;
  const s = sigma[i] / most;
  const r = Math.max(R_IN, Math.hypot(X0 + ((x + 0.5) / SIZE) * SPAN, Z0 + ((z + 0.5) / SIZE) * SPAN));
  const each = sigma[i] > most * 1e-4 ? hit[i] / sigma[i] / ((1 - MU) / r) : 0;
  worst = Math.max(worst, each);
  bytes[i * 2] = s > 0 ? Math.round(255 * Math.min(1, Math.max(0, Math.log10(s) / 3 + 1))) : 0;
  bytes[i * 2 + 1] = Math.round(255 * Math.min(1, Math.sqrt(each / STRUCK_MOST)));
}

const at = process.argv.indexOf('--preview');
if (at > 0) {
  const pic = Buffer.alloc(SIZE * SIZE * 2);
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    pic[z * SIZE * 2 + x] = bytes[(z * SIZE + x) * 2];
    pic[z * SIZE * 2 + SIZE + x] = bytes[(z * SIZE + x) * 2 + 1];
  }
  writeFileSync(process.argv[at + 1], Buffer.concat([Buffer.from(`P5\n${SIZE * 2} ${SIZE}\n255\n`), pic]));
}
const packed = deflateSync(Buffer.from(bytes), { level: 9 }).toString('base64');
writeFileSync(new URL('../src/scene/flowMap.ts', import.meta.url), `// Made by tools/bake-flow.mjs: do not edit by hand.
/**
 * Where the pair's gas lies, from a run of ${COUNT} particles over ${TURNS} turns of the pair (the last ${KEEP} kept).
 * A square of the pair's plane, \`size\` places a side, from (\`x0\`, \`z0\`) and \`span\` wide, in separations with the
 * white dwarf at the origin. Two bytes a place, deflated and in base 64: how much gas stands over it (0 none,
 * 255 the most, three powers of ten between), and how hard it is struck there (the square root of the energy it
 * loses in a rub against the energy of its going round, 255 at ${STRUCK_MOST}).
 */
export const FLOW_MAP = { size: ${SIZE}, x0: ${X0}, z0: ${Z0}, span: ${SPAN}, inner: ${R_IN}, count: ${COUNT}, turns: ${TURNS}, data: '${packed}' };
`);
process.stderr.write(`hardest struck: ${worst.toFixed(4)}\n`);
process.stderr.write(`wrote flowMap.ts: ${n} particles at the end, ${frames} frames, ${packed.length} characters\n`);
