import { flowFactor, cannulaGauge } from './gauges';
import type { Sim } from './engine';
import { CRYSTALLOID, DRUGS } from './pharmacology';

/*
  The object layer.

  Every thing in the bay is an object with a place, and moving it between places is
  the interaction. Placing does something to the patient; taking it away undoes it.
  Nothing here computes a vital: objects call the state machine in engine.ts, which is
  the only place that decides what the patient does.

  Adding the next device (a ventilator, a defibrillator) means adding a definition to
  OBJECTS, not new wiring in the page.
*/

export type Place = 'cupboard' | 'room' | 'pumpA' | 'pumpB' | 'patient';

/** The pump has two channels. A drug lives in one of them, and a channel holds one drug. */
export type PumpChannel = 'A' | 'B';
export const pumpPlace = (ch: PumpChannel): Place => ('pump' + ch) as Place;

export type ObjectDef = {
  id: string;
  name: string;
  /** where it can go; a drag to anywhere else returns it where it came from */
  accepts: Place[];
  /** objects that must already be on the patient before this one can be */
  requires?: string[];
  /** the state the object carries, for anything the page needs to draw */
  place: (s: Sim, at: Place) => void;
  remove: (s: Sim) => void;
};

/* A drug is an object whose place is the pump. Loading it puts it in the pump;
   the pump's own Start button is what runs it. Taking it out stops it. */
const drugObjects: ObjectDef[] = DRUGS.map((d) => ({
  id: d.id,
  name: d.name,
  accepts: ['cupboard', 'pumpA', 'pumpB'] as Place[],
  requires: ['cannula', 'line'],
  place: () => { /* loading is not starting: the rate and Start are the pump's */ },
  remove: (s) => s.stopPump(d.id),
}));

export const OBJECTS: ObjectDef[] = [
  {
    id: 'cannula',
    name: 'Peripheral cannula',
    accepts: ['cupboard', 'patient'],
    /* A cannula carries no physiology of its own; what it carries is access.
       Nothing can be infused until it is in, which is the point of having it. */
    place: () => { },
    remove: () => { },
  },
  {
    id: 'crystalloid',
    name: 'Balanced crystalloid',
    accepts: ['cupboard', 'room', 'patient'],
    requires: ['cannula'],
    place: (s, at) => {
      if (at !== 'patient') return;
      /* Pressure bag wide open: 500 mL in about two minutes through a 20 G, which is what the
         engine empties it in (2:05). Gravity through the same set would be about a litre an
         hour, which is a different decision. The rate is
         the bag's rate THROUGH THE CANNULA THAT IS IN: a narrower gauge resists flow as the
         fourth power of its radius, so the same pressure bag runs slower through a 22 G. */
      s.startFluid(15000 * flowFactor(cannulaGauge()), CRYSTALLOID.bagMl);
    },
    remove: (s) => s.stopFluid(),
  },
  {
    id: 'line',
    name: 'Giving set',
    accepts: ['cupboard', 'room', 'patient'],
    requires: ['cannula'],
    place: () => { /* the set carries no physiology of its own; the bag does */ },
    remove: () => { /* the line coming off stops nothing the bag has not already stopped */ },
  },
];

export const ALL_OBJECTS: ObjectDef[] = [...OBJECTS, ...drugObjects];

export const objectById = (id: string) => ALL_OBJECTS.find((o) => o.id === id);

/** access: nothing is infused until a cannula is in the patient */
export const accessReady = (w: World) => w.on('cannula');

/** the drug sitting in one channel of the pump, if any */
export const loadedDrug = (w: World, ch: PumpChannel): string | null =>
  Object.keys(w.places).find((id) => w.at(id) === pumpPlace(ch)) ?? null;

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
    /* one drug to a channel. A second drop is refused, never a silent swap: a sedative
       quietly replacing a pressor is the worst thing that could happen in this room. */
    if ((to === 'pumpA' || to === 'pumpB') && Object.keys(this.places).some((k) => k !== id && this.places[k] === to)) return false;
    /* a requirement is access: nothing reaches the patient through a route that
       is not there, and the refusal is the same refusal the page reports. */
    if (to !== 'cupboard' && to !== 'room' && def.requires && !def.requires.every((r) => this.on(r))) return false;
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
    for (const def of ALL_OBJECTS) {
      if (this.at(def.id) === 'patient') def.remove(s);
      this.places = { ...this.places, [def.id]: 'cupboard' };
    }
  }
}
