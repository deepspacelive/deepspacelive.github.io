import type { Config } from '../config';
import { HOLE } from './hole';
import { PULSAR } from './pulsar';
import type { System } from './system';

export type { Camera, Card, Figure, Reading, System } from './system';
export { clock, PLAN } from './system';

/** Every system, in the order the title bar lists them. */
export const SYSTEMS: readonly System[] = [HOLE, PULSAR];
export const systemAt = (scene: Config['scene']): System => SYSTEMS.find((s) => s.scene === scene) ?? SYSTEMS[0];
