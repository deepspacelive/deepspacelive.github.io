import { createDossier } from './dossier';
import type { Sheet } from './sheet';
import { createSystemNotes } from './system';

let made: { craft: Sheet; system: Sheet } | null = null;

/** The two sheets of notes, the craft's and the system's, each with a way across to the other. Made once, on first use. */
export function notes(): { craft: Sheet; system: Sheet } {
  if (!made) {
    const craft = createDossier(() => system.open());
    const system = createSystemNotes(() => craft.open());
    made = { craft, system };
  }
  return made;
}
