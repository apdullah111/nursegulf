/* ==========================================================================
   Empty  ·  Empty.tsx

   One component for every "there is nothing here" screen, because there are
   two different events and the old markup treated them as one:

     nothing to show      the section has no rows at all. The reader needs to
                          know whether that is because the feed has not been
                          published, because it broke, or because it is simply
                          empty today. Those are three different sentences and
                          the site used to say the same vague thing for all
                          three, which reads as a broken page.

     nothing matched      the section has rows, the filters exclude them all.
                          The reader needs their place in the list kept and one
                          way out. No figure: they have already seen the rows.

   The figure comes from figures.tsx, chosen by which of those happened.
   ========================================================================== */

import React from 'react';
import { Figure, FigureName } from './figures';

type Props = {
  /** which of the five states this is; picks the drawing */
  kind: FigureName;
  title: string;
  body?: string;
  /** a small line above the title, e.g. the section it belongs to */
  kicker?: string;
  /** a quiet line under the actions, for where the data comes from */
  foot?: string;
  actions?: React.ReactNode;
  /** compact, left-aligned, no figure: the filters matched nothing */
  inline?: boolean;
  /** heading level; 2 under a page title, 3 inside a section that has its own h2 */
  level?: 2 | 3;
};

export function Empty({ kind, title, body, kicker, foot, actions, inline, level = 2 }: Props) {
  const H = (level === 3 ? 'h3' : 'h2') as 'h2' | 'h3';
  return (
    <div className={'ui-empty' + (inline ? ' ui-empty--inline' : '')}>
      {!inline && (
        <span className="ui-empty-fig">
          <Figure name={kind} />
        </span>
      )}
      {kicker && <p className="ui-empty-kicker">{kicker}</p>}
      <H className="ui-empty-title">{title}</H>
      {body && <p className="ui-empty-body">{body}</p>}
      {actions && <div className="ui-empty-actions">{actions}</div>}
      {foot && <p className="ui-empty-foot">{foot}</p>}
    </div>
  );
}

/** the three ways a feed section can have nothing in it, in the words a visitor needs */
export function feedEmptyCopy(kind: 'missing' | 'error' | 'empty', what: string) {
  if (kind === 'missing') {
    return {
      title: `No ${what} published yet`,
      body: `The ${what} list is a file the site reads when the page opens. It has not been published for this section yet, so there is nothing to show rather than nothing to find.`,
    };
  }
  if (kind === 'error') {
    return {
      title: `The ${what} list could not be read`,
      body: `The file is there but it did not load properly. Trying again is worth one attempt; if it fails twice the feed needs a fix on our side, not a reload on yours.`,
    };
  }
  return {
    title: `Nothing listed here today`,
    body: `The ${what} list loaded and it is empty right now. It is refreshed through the day, so this is the current state rather than a broken page.`,
  };
}
