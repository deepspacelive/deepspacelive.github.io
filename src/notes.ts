import type { Config } from './config';
import { createDossier } from './dossier';
import { createDwarfNotes } from './dwarfNotes';
import { createAndroidSheet } from './androidApp';
import { createMacSheet } from './macApp';
import { createPulsarNotes } from './pulsarNotes';
import { createRingNotes } from './ringNotes';
import type { Sheet } from './sheet';
import { createSystemNotes } from './system';

const made: { hole?: Sheet; pulsar?: Sheet; dwarf?: Sheet; ring?: Sheet; mac?: Sheet; android?: Sheet } = {};
const crafts: Partial<Record<Config['scene'], Sheet>> = {};

/**
 * The sheets of notes: the craft's as it is fitted for a system, opened from its card, one for each system,
 * opened from the title bar, and the one that offers the Mac app.
 * Each is made on first use.
 */
export const notes = {
  craft: (scene: Config['scene']): Sheet => (crafts[scene] ??= createDossier(scene)),
  mac: (): Sheet => (made.mac ??= createMacSheet()),
  android: (): Sheet => (made.android ??= createAndroidSheet()),
  system: (scene: Config['scene']): Sheet => (scene === 'pulsar' ? (made.pulsar ??= createPulsarNotes()) : scene === 'dwarf' ? (made.dwarf ??= createDwarfNotes()) : scene === 'ring' ? (made.ring ??= createRingNotes()) : (made.hole ??= createSystemNotes())),
};
