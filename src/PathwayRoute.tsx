import React from 'react';
import { PathwaysHub, PathwayPage, pathwayById } from './pathways';
import { NotFound } from './NotFound';

/* The pathway pages are their own chunk: a visitor who opens the simulator never reads them, and
   the lookup by id has to live on this side of the split so the index does not come back into the
   entry. Everything this file renders is the same component tree as before. */
export default function PathwayRoute({ arg, go }: { arg?: string; go: (r: any) => void }) {
  if (!arg) return <PathwaysHub go={go} />;
  const pw = pathwayById(arg);
  /* an id that names no page is not the hub: it is nothing, and it says so */
  if (!pw) return <NotFound path={'pathway/' + arg} go={go} />;
  return <PathwayPage page={pw} go={go} />;
}
