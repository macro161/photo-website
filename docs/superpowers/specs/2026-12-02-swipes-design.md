# Swipes (replaces Shuffle)

**Size:** small change. Approved in conversation on 2026-12-02.

## Intent

Shuffle opens one random photo in the album lightbox; after that the arrows page through that album, so the
randomness ends after one photo and repeats are possible. Swipes is a full-screen, Reels-style feed of random
photos from the whole site: swipe up for the next one, endless, no repeats.

## Decided by the owner

- Opens on a random photo; swiping **up** (bottom to top) brings the next. Vertical, like Reels, not sideways.
- Endless and **no repeats**; consecutive photos can come from any album.
- On phone, a photo that does not fill the screen sits on a **blurred copy of itself**.
- On desktop, ↑ / ↓ arrow keys move between photos.
- Built on native CSS scroll snapping (approach 1 below).

## Calls made by Claude (proposed in conversation, not objected to)

- Order: shuffle all photos once (Fisher-Yates), walk the list; reshuffle when it runs out (avoiding an immediate
  repeat at the seam).
- Swiping **down** returns to the previous photo.
- Blurred background on desktop too.
- Wheel / trackpad move one photo at a time. Found while building: with mandatory snapping Chrome snaps a small wheel
  movement straight back, so the wheel is stepped in code (one gesture = one photo); touch swiping stays native.
- Small caption bottom-left: album (or catalog) and date; tapping it opens that album. An ✕ closes back to where
  the visitor came from (or the home page).
- Each photo has a link: `#/swipes/<photo-id>`; the hash is replaced (not pushed) while swiping, so Back leaves
  Swipes in one step. A shared link opens on that photo, then continues randomly.
- Nav button "Shuffle" becomes "Swipes".

## Approaches

1. **Native scroll snap (chosen).** One full-height (`100dvh`) slide per photo in a vertical scroller with
   `scroll-snap-type: y mandatory`. The browser provides swipe physics, wheel and trackpad. Only a window of slides
   around the current one holds images. Risk: iOS Safari address-bar resizing; mitigated with `dvh` and testing.
2. Hand-written gesture pager like the lightbox. Full control, ~3× the code, wheel/trackpad smoothing by hand.
3. Reuse the Lightbox. Rejected: its swipe-down closes it and it is built around one album's list.

## Constraints

- Main bundle stays small: Swipes is a lazy chunk; catalog photo lists load on demand (all ~8 lists, a few hundred KB).
- Images through the existing `Picture`/`imageUrl` helpers (variants, AVIF/WebP); CSP unchanged (same origins).
- Preload the next photo or two so a swipe never lands on an empty frame.

## Left to the builder

Exact window size, caption styling, how the blur is produced (CSS `filter: blur` on the small variant is fine).
