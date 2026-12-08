import type { Config } from './config';
import { createDossier } from './dossier';
import { createPulsarNotes } from './pulsarNotes';
import type { Sheet } from './sheet';
import { createSystemNotes } from './system';

const made: { hole?: Sheet; pulsar?: Sheet } = {};
const crafts: Partial<Record<Config['scene'], Sheet>> = {};

/**
 * The sheets of notes: the craft's as it is fitted for a system, opened from its card, and one for each system,
 * opened from the title bar.
 * Each is made on first use.
 */
export const notes = {
  craft: (scene: Config['scene']): Sheet => (crafts[scene] ??= createDossier(scene)),
  system: (scene: Config['scene']): Sheet => (scene === 'pulsar' ? (made.pulsar ??= createPulsarNotes()) : (made.hole ??= createSystemNotes())),
};
