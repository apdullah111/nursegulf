import type { Sim } from './engine';
import { CRYSTALLOID } from './pharmacology';

/*
  The object layer.

  Every thing in the bay is an object with a place, and moving it between places is
  the interaction. Placing does something to the patient; taking it away undoes it.
  Nothing here computes a vital: objects call the state machine in engine.ts, which is
  the only place that decides what the patient does.

  Adding the next device (a ventilator, a defibrillator) means adding a definition to
  OBJECTS, not new wiring in the page.
*/

export type Place = 'cupboard' | 'room' | 'patient';

export type ObjectDef = {
  id: string;
  name: string;
  /** where it can go; a drag to anywhere else returns it where it came from */
  accepts: Place[];
  /** the state the object carries, for anything the page needs to draw */
  place: (s: Sim, at: Place) => void;
  remove: (s: Sim) => void;
};

export const OBJECTS: ObjectDef[] = [
  {
    id: 'crystalloid',
    name: 'Balanced crystalloid',
    accepts: ['cupboard', 'room', 'patient'],
    place: (s, at) => {
      if (at !== 'patient') return;
      /* Pressure bag wide open: a litre in about four minutes. Gravity through the
         same set would be about a litre an hour, which is a different decision. */
      s.startFluid(15000, CRYSTALLOID.bagMl);
    },
    remove: (s) => s.stopFluid(),
  },
  {
    id: 'line',
    name: 'Giving set',
    accepts: ['cupboard', 'room', 'patient'],
    place: () => { /* the set carries no physiology of its own; the bag does */ },
    remove: () => { /* the line coming off stops nothing the bag has not already stopped */ },
  },
];

export const objectById = (id: string) => OBJECTS.find((o) => o.id === id);

/**
 * The world: which object is where. A move is one step - the object leaves where it
 * was, then arrives - so removal always undoes what placement did, in that order.
 */
export class World {
  places: Record<string, Place> = { crystalloid: 'cupboard', line: 'cupboard' };
  private sim: () => Sim | null;

  constructor(sim: () => Sim | null) {
    this.sim = sim;
  }

  at(id: string): Place {
    return this.places[id] ?? 'cupboard';
  }

  on(id: string): boolean {
    return this.at(id) === 'patient';
  }

  /** move an object, applying the leaving effect before the arriving one */
  move(id: string, to: Place): boolean {
    const def = objectById(id);
    if (!def) return false;
    if (!def.accepts.includes(to)) return false;
    const from = this.at(id);
    if (from === to) return false;
    const s = this.sim();
    if (!s) return false;
    if (from === 'patient') def.remove(s);
    this.places = { ...this.places, [id]: to };
    if (to === 'patient') def.place(s, to);
    return true;
  }

  /** everything off the patient, for a reset */
  clear(): void {
    const s = this.sim();
    if (!s) return;
    for (const def of OBJECTS) {
      if (this.at(def.id) === 'patient') def.remove(s);
      this.places = { ...this.places, [def.id]: 'cupboard' };
    }
  }
}
