#!/usr/bin/env python3
"""The photograph workshop.

Takes a photograph the hospital published, cleans it, and writes the widths the page
asks for. Nothing here invents detail: colour, contrast, a light denoise, a Lanczos
resize and an unsharp mask. No cropping, no content-aware fill, no synthesis.

Every run writes a sidecar next to the outputs recording the source, its real pixel
size, every step applied and every width that was refused, so a photograph can always
be traced back to what was done to it. A width that would need more than MAX_UPSCALE
is refused and the script exits non-zero: enhancement failing loudly is the mechanism
that keeps it from becoming invention.

    python3 scripts/photos/enhance.py SRC OUTDIR --id dar-al-fouad \
        --source-url https://example.com/hospital.jpg
"""
import argparse, hashlib, json, os, sys
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

# ---- the dials, all of them here -------------------------------------------
WIDTHS = [320, 640, 960, 1280]   # what the page asks for, widest last
MAX_UPSCALE = 1.5                # past this, refuse the width instead of stretching
# 1.5, not 2: a 960 built from 500 pixels looks soft at 100% however clean the pipeline
# is, and a page that gives a small source 320 and 640 and nothing more looks deliberate.
# Off by default, and this is the dial that mattered: on a sunset, grey-world read the
# warm light as a cast and pulled it out, so the sky went from orange to pink. A colour
# cast is part of the photograph; only turn this on for a source that is genuinely wrong.
WHITE_BALANCE = False            # grey-world: pull the channel means together
WB_LIMIT = 0.04                  # when it is on, never move a channel more than this
# Off by default: autocontrast stretches each channel to its own full range, which on a
# sunset drains the colour the photograph actually has. CONTRAST below is the gentle way
# to lift a flat source. Raise this only for a source that is genuinely flat.
AUTOCONTRAST_CUTOFF = 0          # percent of pixels clipped at each end, 0 = off
CONTRAST = 1.03                  # gentle; the page is dark and photographs sit on it
DENOISE_MEDIAN = 3               # 3 for a light median, 0 to leave noise alone
SHARPEN_PERCENT = 85             # unsharp mask
SHARPEN_RADIUS = 1.1
SHARPEN_THRESHOLD = 3            # ignore flat areas so grain is not amplified
WEBP_QUALITY = 82
# ----------------------------------------------------------------------------

def grey_world(im):
    """Scale each channel toward the mean of the three. Bounded: a photograph lit by a
    blue window should stay slightly blue, not be forced neutral."""
    px = im.split()
    n = im.width * im.height
    means = [sum(v * c for v, c in enumerate(ch.histogram())) / n for ch in px]
    target = sum(means) / 3
    out = []
    for ch, m in zip(px, means):
        if not m:
            out.append(ch); continue
        k = target / m
        k = max(1 - WB_LIMIT, min(1 + WB_LIMIT, k))
        out.append(ch.point(lambda v, k=k: min(255, max(0, int(v * k)))))
    return Image.merge(im.mode, out)

def run(src, outdir, ident, source_url):
    os.makedirs(outdir, exist_ok=True)
    raw = open(src, 'rb').read()
    im = Image.open(src)
    src_size = im.size
    steps = []
    im = im.convert('RGB')
    if WHITE_BALANCE:
        im = grey_world(im); steps.append('grey-world white balance, channels bounded to %.0f%%' % (WB_LIMIT * 100))
    if AUTOCONTRAST_CUTOFF:
        im = ImageOps.autocontrast(im, cutoff=AUTOCONTRAST_CUTOFF)
        steps.append('autocontrast, clipping %.1f%% at each end' % AUTOCONTRAST_CUTOFF)
    if DENOISE_MEDIAN:
        im = im.filter(ImageFilter.MedianFilter(DENOISE_MEDIAN))
        steps.append('median denoise %dx%d' % (DENOISE_MEDIAN, DENOISE_MEDIAN))
    if CONTRAST != 1.0:
        im = ImageEnhance.Contrast(im).enhance(CONTRAST)
        steps.append('contrast x%.2f' % CONTRAST)
    outputs, refused = [], []
    for w in WIDTHS:
        factor = w / src_size[0]
        if factor > MAX_UPSCALE:
            refused.append({'width': w, 'would_need': round(factor, 2),
                            'reason': 'over the %.1fx ceiling; a bigger source is needed' % MAX_UPSCALE})
            continue
        h = round(src_size[1] * w / src_size[0])
        out = im.resize((w, h), Image.LANCZOS)
        out = out.filter(ImageFilter.UnsharpMask(radius=SHARPEN_RADIUS, percent=SHARPEN_PERCENT, threshold=SHARPEN_THRESHOLD))
        name = '%s-%d.webp' % (ident, w)
        path = os.path.join(outdir, name)
        out.save(path, 'WEBP', quality=WEBP_QUALITY, method=6)
        outputs.append({'width': w, 'height': h, 'file': name, 'bytes': os.path.getsize(path),
                        'upscale': round(factor, 2) if factor > 1 else 0})
    steps.append('Lanczos resize to each width, then unsharp mask %d%% r%.1f t%d' % (SHARPEN_PERCENT, SHARPEN_RADIUS, SHARPEN_THRESHOLD))
    record = {
        'id': ident,
        'source': {'file': os.path.basename(src), 'url': source_url,
                   'sha256': hashlib.sha256(raw).hexdigest(),
                   'pixels': '%dx%d' % src_size, 'bytes': len(raw)},
        'steps': steps,
        'params': {'widths': WIDTHS, 'max_upscale': MAX_UPSCALE, 'webp_quality': WEBP_QUALITY},
        'outputs': outputs,
        'refused': refused,
        'note': 'no crop, no content-aware fill, no synthesised detail',
    }
    rec = os.path.join(outdir, ident + '.json')
    json.dump(record, open(rec, 'w'), indent=2)
    print('%s  %dx%d  %.0f KB' % (ident, src_size[0], src_size[1], len(raw) / 1024))
    for o in outputs:
        print('  %-22s %4dx%-4d %6.0f KB%s' % (o['file'], o['width'], o['height'], o['bytes'] / 1024,
              '  (upscaled x%.2f)' % o['upscale'] if o['upscale'] else ''))
    for r in refused:
        print('  REFUSED %d: needs x%.2f, over the x%.1f ceiling' % (r['width'], r['would_need'], MAX_UPSCALE), file=sys.stderr)
    print('  record: %s' % rec)
    return 1 if refused else 0

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('outdir')
    ap.add_argument('--id', required=True); ap.add_argument('--source-url', default='')
    a = ap.parse_args()
    sys.exit(run(a.src, a.outdir, a.id, a.source_url))
