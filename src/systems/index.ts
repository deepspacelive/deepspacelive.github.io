import type { Config } from '../config';
import { HOLE } from './hole';
import { DWARF } from './dwarf';
import { PULSAR } from './pulsar';
import { RING_SYSTEM } from './ring';
import type { System } from './system';

export type { Camera, Card, Figure, Reading, System } from './system';
export { clock, PLAN } from './system';

/** Every system the title bar lists, in its order. */
export const SYSTEMS: readonly System[] = [HOLE, PULSAR, RING_SYSTEM];
/**
 * Systems that are built but not yet good enough to list: reached only by naming them in the address
 * (`?scene=dwarf`). The white dwarf's pair is here until its picture of the gas is one to stand behind.
 */
export const CANDIDATES: readonly System[] = [DWARF];
export const systemAt = (scene: Config['scene']): System => [...SYSTEMS, ...CANDIDATES].find((s) => s.scene === scene) ?? SYSTEMS[0];
