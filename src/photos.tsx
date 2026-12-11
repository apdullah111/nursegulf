import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { photoFileHref, photoFileSrcSet } from './interview';
import './photos.css';

/**
 * Photographs of hospitals: the tile on the hub, the strip on a hospital page and
 * the full-screen view.
 *
 * Two sizes per photograph, 320w and 640w, derived from one path by suffix, and the
 * browser picks by the space the tile actually has. 640w is what a 288px tile needs
 * at 2x on the narrowest phone, so the largest tile is sharp and the small ones do
 * not download it.
 */
export type Photo = { small: string; large: string; alt?: string; credit?: string };

/** photos/dar-al-fouad.jpg -> { small: photos/dar-al-fouad-320.jpg, large: ...-640.jpg } */
export function photoSet(url: string, alt?: string): Photo {
  const m = /^(.*)\.([a-z0-9]+)$/i.exec(url);
  if (!m) return { small: url, large: url, alt };
  return { small: `${m[1]}-320.${m[2]}`, large: `${m[1]}-640.${m[2]}`, alt };
}

/** The widths the tiles are laid out at, so `sizes` describes the slot, not the device. */
const TILE_SIZES = '(min-width: 1000px) 240px, (min-width: 720px) 210px, (min-width: 360px) 158px, 288px';
const STRIP_SIZES = '(min-width: 720px) 420px, 86vw';

export function PhotoImage({ photo, sizes = TILE_SIZES, eager = false }: { photo: Photo; sizes?: string; eager?: boolean }) {
  return (
    <img
      className="ph-img"
      src={photo.small}
      srcSet={`${photo.small} 320w, ${photo.large} 640w`}
      sizes={sizes}
      alt={photo.alt ?? ''}
      width={640}
      height={800}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
}

/**
 * The photograph at the top of a hospital page: the frame holds whatever the photograph is, at its
 * own proportions, and never grows past the widest file that exists. A 512 photograph on a 1062px
 * page is shown at 512 in the middle rather than stretched to twice its pixels. Nothing renders
 * when there is no photograph: the page is finished without one, not incomplete.
 */
export function HospitalHero({ src, srcSet, sizes, alt, credit, maxWidth }: {
  src: string; srcSet?: string; sizes?: string; alt: string; credit?: ReactNode; maxWidth?: number;
}) {
  return (
    <figure className="ph-hero" style={maxWidth ? { maxWidth: `${maxWidth}px`, marginInline: 'auto' } : undefined}>
      <img className="ph-hero-img" src={src} srcSet={srcSet || undefined} sizes={srcSet ? sizes : undefined}
        alt={alt} loading="eager" decoding="async"
        onLoad={(e) => {
          /* The frame takes the photograph's own shape, clamped between 3:4 and 16:9, so the picture
             spans the card's full width at every viewport instead of shrinking to a small block with
             empty surface either side. Inside the clamp nothing is cropped; outside it the frame takes
             the nearest bound and the photograph covers it. */
          const im = e.currentTarget;
          const r = im.naturalWidth / (im.naturalHeight || 1);
          const fig = im.parentElement;
          if (!r || !fig) return;
          fig.style.setProperty('--ph-ar', Math.min(16 / 9, Math.max(3 / 4, r)).toFixed(4));
        }} />
    </figure>
  );
}

/**
 * One collection on the hub: a photograph as the card's face with the name on a
 * scrim, its logo on the light chip when there is no photograph, and type in the
 * same slot when there is neither. A link, so a tile can be opened in a new tab
 * and a crawler can follow it.
 */
export function HospitalTile({ href, name, meta, photo, logo, wide, onClick }: {
  href: string; name: string; meta?: string; photo?: Photo | null; logo?: string; wide?: boolean;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const body = photo ? (
    <>
      <span className="ph-shot"><PhotoImage photo={photo} /></span>
      <span className="ph-scrim">
        <span className="ph-name">{name}</span>
        {meta ? <span className="ph-city">{meta}</span> : null}
      </span>
    </>
  ) : logo ? (
    /* A mark card: the same 4:5 slot, composed rather than filled. The mark sits on a white plate
       sized to the slot with the name and the city under it, so ten of these in a grid of
       twenty-four read as cards that chose their mark, not as ten images that failed. */
    <span className="ph-shot ph-shot--mark">
      <span className="ph-mark-plate"><img className="ph-mark" src={logo} alt="" loading="lazy" decoding="async" /></span>
      <span className="ph-mark-txt">
        <span className="ph-name">{name}</span>
        {meta ? <span className="ph-city">{meta}</span> : null}
      </span>
    </span>
  ) : (
    <span className="ph-shot ph-shot--text">
      <span className="ph-name">{name}</span>
      {meta ? <span className="ph-city">{meta}</span> : null}
    </span>
  );
  return (
    <a className={'ph-tile ui-card' + (wide ? ' ph-tile--general' : '')} href={href} onClick={onClick}>
      {body}
      {logo && photo ? null : null}
    </a>
  );
}

/**
 * The photographs on a hospital page: a row that snaps, one item at a time. With a
 * single photograph it is one full-width image and there is nothing to swipe, which
 * is why the same treatment is correct at one and at six.
 */
export function PhotoStrip({ photos, name, credit }: { photos: Photo[]; name: string; credit?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  return (
    <>
      <div className={'ph-strip' + (photos.length === 1 ? ' ph-strip--single' : '')}>
        {photos.map((p, i) => (
          <button
            key={p.large}
            type="button"
            className="ph-strip-item"
            onClick={() => setOpen(i)}
            aria-label={photos.length === 1 ? `Open the photograph of ${name}` : `Open photograph ${i + 1} of ${photos.length} of ${name}`}
          >
            <PhotoImage photo={p} sizes={STRIP_SIZES} eager={i === 0} />
          </button>
        ))}
      </div>
      {credit}
      <PhotoViewer photos={photos} index={open} name={name} onClose={() => setOpen(null)} />
    </>
  );
}

/** The photograph at full screen. Native dialog: Escape, the backdrop and the focus trap are the browser's. */
function PhotoViewer({ photos, index, name, onClose }: { photos: Photo[]; index: number | null; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (index !== null && !d.open) d.showModal();
    if (index === null && d.open) d.close();
  }, [index]);
  const photo = index === null ? null : photos[index];
  return (
    <dialog ref={ref} className="ph-dialog" aria-label={photo?.alt || `Photograph of ${name}`} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {photo ? <img className="ph-dialog-img" src={photo.large} alt={photo.alt ?? ''} decoding="async" /> : null}
      {photo?.credit ? <p className="ph-credit">{photo.credit}</p> : null}
    </dialog>
  );
}

/** The wall on the landing page: the hospitals' own photographs, one each, no captions and no
    names. The pictures are the claim; the interview hub is where each one is named. A hospital
    with no photograph on disk simply is not in the list the wall is built from. */
export function PhotoWall({ items }: { items: { id: string; name: string; photo: string; alt: string }[] }) {
  if (!items.length) return null;
  const base = (import.meta as any).env?.BASE_URL || '/';
  /* Every tile the same width and every row full: the generator hands over a count that divides by
     the column count, so the columns follow the count rather than the count chasing the columns.
     Three columns above 640 when the count divides by three, two otherwise, and two on a phone. */
  const wide = items.length % 3 === 0 ? 3 : 2;
  /* `sizes` describes the slot the browser is filling, and it is measured from the columns above rather
     than from the viewport: on a phone the grid is two columns inside the page's padding, so a tile is
     47vw, not 100vw. At 390 that is 183px, so a 2x phone asks for 366px and takes the 640 file instead
     of the 960 one it used to fetch. Above 640 the grid is three columns inside the same padding, which
     is 32vw at every width (246px at 768, 410px at 1280). Both values are rounded up, so no tile ever
     asks for a file narrower than the space it is drawn in. */
  return (
    <div className="ph-wall" style={{ ['--wall-cols' as any]: String(wide) }}>
      {items.map((p) => (
        <a className="ph-wall-item" key={p.id} href={`${base}interview/${p.id}/`} aria-label={p.name}>
          <img
            className="ph-img"
            src={photoFileHref(p.photo, 320)}
            srcSet={photoFileSrcSet(p.photo) || undefined}
            sizes="(min-width: 640px) 32vw, 47vw"
            alt={p.alt}
            loading="lazy"
            decoding="async"
          />
        </a>
      ))}
    </div>
  );
}
