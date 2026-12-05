# Photo website

React + Vite gallery for 35mm film scans. Photos are served from the Cloudflare R2 bucket `photos-web`.
Catalogs and albums come from the bucket's folder structure. Run `npm run index` to regenerate
`src/generated/manifest.json`. Covers and captions are set in `site.config.json`. See README.md.

## Ongoing work

- **Done (2026-11-22): photo categorization.** The Drive `Film photos` folder is sorted and named by trip or place.
  Notes, folder IDs and the Drive connector's limits (it can't move files, so we copy them) are in
  [PHOTO_CONTEXT.md](PHOTO_CONTEXT.md); only optional leftovers remain, listed there. Read it before touching Drive again.
- **Done:** the route feature (3D terrain + GPS route behind the photos, Photos/Route switch, stats) lives on the album page of the 15 hike albums; it is no longer in the Lab (`src/route/`, data from `scripts/build-routes.mjs`). AllTrails links for them are in `src/albumLinks.json`. Albums added to `hikeAlbums.json` later need an entry there too (recording URLs are in `gpx/CHECKLIST.md`).
  Terrain (2026-11-22): swissALTI3D LiDAR heights (© swisstopo, credited under the map) at ~7-8 m cells, per-pixel shading, OSM buildings;
  0.4-0.93 MB per album, fetched only on that album's page. `node scripts/build-routes.mjs <slug>` re-bakes (tiles cached in ~/.cache).
- **TODO: album splitting.** Some albums mix several hikes or trips (Tour de l'Argentine + Lavaux, Rochers de Naye,
  Black Forest + Valsorey, Barrhorn, Picos de Europa, Spain + Tour de l'Argentine...). Split them so each album has
  one GPX recording (two at most). Then add each new album to `src/lab/hikeAlbums.json` and run
  `node scripts/build-routes.mjs <slug>` and an entry in `src/albumLinks.json`; the album page then gets the route feature. It exists today for the 15
  albums already listed in `hikeAlbums.json`.
- **Done: Swiss catalog map.** `#/c/swiss` has an Albums / Map switch: a faint relief of Switzerland behind the album cards, and a 2D/3D grey
  map with a pin per hike album (code in `src/swissmap/`, lazy; relief baked by `scripts/bake-swiss.mjs` into `public/swissmap/`; pins in
  `src/swissPlaces.json`, built by `scripts/build-swiss-places.mjs`). Albums that mix several places (Tour de l'Argentine + Lavaux, Rochers de
  Naye + Argentine, Black Forest + Valsorey, Random) have no pin until they are split; after a split run the places script again.
- **Done (2026-12-05): world globe + "Places I've been".** The home page has a faint grey globe behind the cards (Europe in the middle,
  visited countries shaded with a dot each, turns a little with scroll). `#/places` ("Places" in the nav) is the same globe, interactive:
  drag/zoom, hover a country, click one with a catalog to open it (first tap only selects on touch screens). Code in `src/globe/` (lazy);
  `node scripts/bake-globe.mjs` bakes `public/globe/` (relief from AWS Terrain Tiles, borders from Natural Earth, with Crimea in Ukraine and
  Western Sahara apart from Morocco). Countries and catalog links live in `src/worldPlaces.json`: to add one, add `"Italy": {}` (Natural
  Earth name; `"catalog": "<slug>"` links it) and re-run the bake script.
- **Done (2026-11-29): hike sorts.** On catalogs with hike albums (Swiss) the sort button is a menu: date, length, elevation gain,
  peak, each both ways (`src/hikes.js`). Length/gain are the AllTrails figures in `albumDates.json` (GPX fallback); the peak is the
  recording's highest point from `src/route/summary.json`, which `scripts/build-routes.mjs` rewrites on every run.
- **Done:** GPX recordings are cleaned of GPS jumps (`scripts/clean-gpx.mjs`; originals in `gpx/original/`, details in `gpx/README.md`). Re-run it and `node scripts/build-routes.mjs --detail-only` after adding a recording.

- **Done (2026-12-02): Swipes** (replaced Shuffle). `#/swipes[/<photo-id>]`: full-screen Reels-style feed of random photos from
  all catalogs, no repeats until all are seen (`src/swipes/`, lazy). Touch uses native scroll snapping; wheel and ↑/↓ step in code.
  `npm test` runs `node --test` (only `src/swipes/order.test.js` so far).

- **Done (2026-12-03): Forex spinner** at `/forex-spinner/`, linked from nowhere (open by URL only). Static copy of the public
  repo github.com/macro161/physical-forex-urgencies-spinner in `public/forex-spinner/`. Change it there, then copy `index.html`,
  `style.css`, `app.js` and `fonts/` over. It needs no CSP change: no inline scripts, no outside origins.

- **Security headers (2026-11-22):** `public/_headers` has a strict CSP (scripts by hash, images only from the site and
  `img.matassavickis.com`). Any new outside origin must be added there; see README "Security and cache headers".

## Decisions (2026-11-21)

- **Barrhorn full-res:** dropped for good. The album stays at its 1544×1024 Drive source; don't ask about it again.
- **Album dates:** accepted as they are, including the approximate ones. Don't revisit.
- **SEO:** deliberately not a goal. The owner doesn't want strangers discovering the site. No SEO work, and no active de-indexing either.
- **Toubkal 1 Nov GPX (track 2):** +49 m is correct, it was a descent day.
