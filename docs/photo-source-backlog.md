# Photographs that need a wider source

A card offers a base file, a 320 and a 640. The roster does not upscale, so when the
base is narrower than 640 the card is honest about it: the -640 file is re-encoded at the
base width rather than stretched, and `check-interview-photos.mjs` fails any file that
claims a width it does not carry.

That is the right build behaviour and it is not the right end state. A 393-wide photograph
in a card is honest but it is not what the wall should show. This list is the sourcing job
that clears it; nothing here is a build fault.

| Photograph | Base width | -640 file | Needs |
|---|---|---|---|
| saudi-german | 546 | re-encoded at 546 | a source at 640 or wider |
| kasr-al-ainy-g2 | 393 | re-encoded at 393 | a source at 640 or wider |
| kasr-al-ainy-g3 | 450 | re-encoded at 450 | a source at 640 or wider |

Measured on the files in the tree on 11 Dec 2026, from the webp headers. When a wider
source replaces one of these, regenerate its 320 and 640 variants and strike the row.

## How a row is cleared

A wider frame has to be the same building and traceable to the hospital. A stock photograph of a
similar ward, or a frame from an unrelated hospital's page, is not a replacement: the card names
this hospital, so the picture has to be this hospital. If no traceable wider frame exists, the row
stays and the card keeps the honest smaller image.
