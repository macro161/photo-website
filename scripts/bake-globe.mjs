/**
 * Bakes the world globe of the home page backdrop and the "Places I've been" page (src/globe/), so the pages need no third-party
 * requests.
 *   node scripts/bake-globe.mjs [preview.png]
 * Reads
 *   src/worldPlaces.json        the visited countries, keyed by Natural Earth name ("United Kingdom"); a "catalog" slug links one
 *                               to its catalog. To add a country, add `"Italy": {}` and run this again.
 * Writes
 *   public/globe/earth.webp     grey shaded relief of the world, equirectangular, visited countries a shade darker with an outline
 *   public/globe/countries.bin  gzip of one byte per cell over Europe and North Africa: 1 + the country's index in worldPlaces.json, or 0
 *   src/globe/meta.json         sizes and bounds of the two
 *   src/worldPlaces.json        lat/lng refreshed from Natural Earth's label points (other fields kept)
 * Data: AWS Open Data "Terrain Tiles" (Mapzen terrarium, zoom 4) for the relief; Natural Earth 1:50m land, lakes and countries
 * (public domain). Downloads are cached in ~/.cache/photo-website-terrain. Needs `sharp`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'

const CACHE = join(homedir(), '.cache', 'photo-website-terrain')
const W = 4096, H = 2048 // texture: 0.088° per pixel
const Z = 4, TILE = 256, N = 2 ** Z
// Country map for hit testing: Europe, the Canaries and North Africa at 0.04° per cell.
const ID = { west: -25, east: 50, south: 25, north: 72, cell: 0.04 }
ID.width = Math.round((ID.east - ID.west) / ID.cell)
ID.height = Math.round((ID.north - ID.south) / ID.cell)

async function cached(path, url) {
  if (existsSync(path)) return readFileSync(path)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, buf)
  return buf
}
const ne = async (name) => JSON.parse(await cached(join(CACHE, 'naturalearth', `${name}.geojson`), `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/${name}.geojson`))

/* ----- elevation: terrarium tiles, web mercator, resampled to equirectangular ----- */
const merc = new Float32Array(N * TILE * N * TILE)
const MW = N * TILE
{
  const jobs = []
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) jobs.push([x, y])
  let next = 0
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < jobs.length) {
      const [tx, ty] = jobs[next++]
      const png = await cached(join(CACHE, 'terrarium', String(Z), `${tx}_${ty}.png`), `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`)
      const { data } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
        const o = (j * TILE + i) * 3
        merc[(ty * TILE + j) * MW + tx * TILE + i] = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768
      }
    }
  }))
  console.log(`terrain: ${jobs.length} tiles`)
}
const elev = new Float32Array(W * H)
for (let j = 0; j < H; j++) {
  const lat = Math.max(-85.05, Math.min(85.05, 90 - ((j + 0.5) / H) * 180))
  const r = (lat * Math.PI) / 180
  const my = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * MW - 0.5
  const y0 = Math.max(0, Math.min(MW - 2, Math.floor(my))), fy = Math.min(1, Math.max(0, my - y0))
  for (let i = 0; i < W; i++) {
    const mx = ((i + 0.5) / W) * MW - 0.5
    const x0 = ((Math.floor(mx) % MW) + MW) % MW, x1 = (x0 + 1) % MW, fx = mx - Math.floor(mx)
    const a = merc[y0 * MW + x0], b = merc[y0 * MW + x1], c = merc[(y0 + 1) * MW + x0], d = merc[(y0 + 1) * MW + x1]
    elev[j * W + i] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
  }
}

/* ----- vector layers, rasterised by sharp from SVG ----- */
const [land, lakes, countries] = await Promise.all([ne('ne_50m_land'), ne('ne_50m_lakes'), ne('ne_50m_admin_0_countries')])
const rings = (geom) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [])

// Borders as the UN recognises them. Natural Earth's default shapes put Crimea in Russia and draw Morocco over Western Sahara
// (which is also its own feature): Crimea moves to Ukraine, and Morocco stops at the 27°40′ N line it shares with Western Sahara.
{
  const byName = (n) => countries.features.find((f) => f.properties.NAME === n)
  const ru = byName('Russia'), ua = byName('Ukraine'), ma = byName('Morocco')
  const inCrimea = (poly) => poly[0].every(([x, y]) => x > 32.4 && x < 36.8 && y > 44.2 && y < 46.3)
  const crimea = rings(ru.geometry).filter(inCrimea)
  if (crimea.length !== 1) throw new Error(`expected one Crimea polygon in Russia, found ${crimea.length}`)
  ru.geometry = { type: 'MultiPolygon', coordinates: rings(ru.geometry).filter((p) => !inCrimea(p)) }
  ua.geometry = { type: 'MultiPolygon', coordinates: [...rings(ua.geometry), ...crimea] }
  // Sutherland-Hodgman against the half-plane lat >= 27.6667.
  const LAT = 27.6667
  const clip = (ring) => {
    const out = []
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length]
      const ina = a[1] >= LAT, inb = b[1] >= LAT
      if (ina) out.push(a)
      if (ina !== inb) out.push([a[0] + ((LAT - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), LAT])
    }
    return out
  }
  ma.geometry = { type: 'MultiPolygon', coordinates: rings(ma.geometry).map((poly) => poly.map(clip).filter((r) => r.length > 2)).filter((p) => p.length) }
}
/** SVG path of polygons (lists of rings) in a w×h equirectangular frame over the given bounds. */
const pathOf = (polys, b, w, h) => {
  const X = (lng) => (((lng - b.west) / (b.east - b.west)) * w).toFixed(2)
  const Y = (lat) => (((b.north - lat) / (b.north - b.south)) * h).toFixed(2)
  return polys.map((poly) => poly.map((ring) => 'M' + ring.map(([lng, lat]) => `${X(lng)} ${Y(lat)}`).join('L') + 'Z').join('')).join('')
}
const WORLD = { west: -180, east: 180, south: -90, north: 90 }
/** Renders SVG paths to a Float32Array of coverage 0..1 (antialiased). */
async function raster(layers, w, h) {
  const body = layers.map(({ d, fill = '#fff', stroke, width = 1 }) => `<path d="${d}" fill="${fill}" fill-rule="evenodd"${stroke ? ` stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"` : ''}/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#000"/>${body}</svg>`
  const { data } = await sharp(Buffer.from(svg), { limitInputPixels: false, unlimited: true }).greyscale().raw().toBuffer({ resolveWithObject: true })
  const out = new Float32Array(w * h)
  for (let k = 0; k < w * h; k++) out[k] = data[k] / 255
  return out
}

const places = JSON.parse(readFileSync('src/worldPlaces.json', 'utf8'))
const names = Object.keys(places)
// A visited country's parts near Europe only: France's overseas departments or the Caribbean Netherlands are not "been there".
const near = (poly) => {
  const [lng, lat] = poly[0].reduce((s, p) => [s[0] + p[0] / poly[0].length, s[1] + p[1] / poly[0].length], [0, 0])
  return lng > ID.west && lng < ID.east && lat > ID.south && lat < ID.north
}
const visitedPolys = names.map((name) => {
  const f = countries.features.find((x) => x.properties.NAME === name || x.properties.NAME_LONG === name || x.properties.ADMIN === name)
  if (!f) throw new Error(`${name}: not a Natural Earth country name (see NAME in ne_50m_admin_0_countries)`)
  places[name] = { ...places[name], lat: +f.properties.LABEL_Y.toFixed(4), lng: +f.properties.LABEL_X.toFixed(4) }
  return rings(f.geometry).filter(near)
})

const landD = pathOf(land.features.flatMap((f) => rings(f.geometry)), WORLD, W, H)
const lakeD = pathOf(lakes.features.flatMap((f) => rings(f.geometry)), WORLD, W, H)
const allD = pathOf(countries.features.flatMap((f) => rings(f.geometry)), WORLD, W, H)
const visitedD = pathOf(visitedPolys.flat(), WORLD, W, H)
const [landM, borders, coast, visitedM, visitedLine] = await Promise.all([
  raster([{ d: landD }, { d: lakeD, fill: '#000' }], W, H),
  raster([{ d: allD, fill: 'none', stroke: '#fff', width: 0.9 }], W, H),
  raster([{ d: landD, fill: 'none', stroke: '#fff', width: 1.1 }, { d: lakeD, fill: 'none', stroke: '#fff', width: 0.9 }], W, H),
  raster([{ d: visitedD }], W, H),
  raster([{ d: visitedD, fill: 'none', stroke: '#fff', width: 1.6 }], W, H),
])
console.log('vector layers rasterised')

/* ----- shading: multi-directional hillshade on land, flat pale water ----- */
const EXAG = 9
const dy = (180 / H) * 110574
const LIGHTS = [[315, 0.55], [270, 0.2], [0, 0.25]].map(([az, w]) => {
  const a = (az * Math.PI) / 180, alt = (42 * Math.PI) / 180
  return [Math.sin(a) * Math.cos(alt), Math.cos(a) * Math.cos(alt), Math.sin(alt), w]
})
const flatShade = Math.sin((42 * Math.PI) / 180)
const grey = new Uint8Array(W * H)
const at = (i, j) => Math.max(0, elev[Math.min(H - 1, Math.max(0, j)) * W + ((i + W) % W)])
for (let j = 0; j < H; j++) {
  const lat = 90 - ((j + 0.5) / H) * 180
  const dx = (360 / W) * 111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i < W; i++) {
    const k = j * W + i
    const gx = ((at(i + 1, j) - at(i - 1, j)) / (2 * dx)) * EXAG
    const gy = ((at(i, j - 1) - at(i, j + 1)) / (2 * dy)) * EXAG
    const nl = Math.hypot(gx, gy, 1)
    let s = 0
    for (const [lx, ly, lz, w] of LIGHTS) s += w * Math.max(0, (-gx * lx - gy * ly + lz) / nl)
    const steep = 1 - 1 / nl
    const e = at(i, j)
    let g = 0.885 + (s - flatShade) * 0.62 - steep * 0.1 - Math.min(1, e / 4500) * 0.05
    g = g * (1 - visitedM[k] * 0.13)
    const water = 0.962
    let v = water + (g - water) * landM[k]
    v -= borders[k] * 0.05 * landM[k] + coast[k] * 0.11 + visitedLine[k] * 0.22
    grey[k] = Math.round(Math.max(0, Math.min(1, v)) * 255)
  }
}

mkdirSync('public/globe', { recursive: true }); mkdirSync('src/globe', { recursive: true })
const webp = await sharp(Buffer.from(grey), { raw: { width: W, height: H, channels: 1 } }).webp({ quality: 78, effort: 6 }).toBuffer()
writeFileSync('public/globe/earth.webp', webp)
if (process.argv[2]) {
  const b = { west: -20, east: 45, south: 25, north: 72 }
  const left = Math.round(((b.west + 180) / 360) * W), top = Math.round(((90 - b.north) / 180) * H)
  await sharp(Buffer.from(grey), { raw: { width: W, height: H, channels: 1 } }).extract({ left, top, width: Math.round(((b.east - b.west) / 360) * W), height: Math.round(((b.north - b.south) / 180) * H) }).png().toFile(process.argv[2])
}

/* ----- country map for hit testing and the hover highlight ----- */
const ids = new Uint8Array(ID.width * ID.height)
for (let n = 0; n < names.length; n++) {
  const m = await raster([{ d: pathOf(visitedPolys[n], ID, ID.width, ID.height) }], ID.width, ID.height)
  for (let k = 0; k < m.length; k++) if (m[k] >= 0.5) ids[k] = n + 1
}
const idGz = gzipSync(Buffer.from(ids), { level: 9 })
writeFileSync('public/globe/countries.bin', idGz)

writeFileSync('src/globe/meta.json', JSON.stringify({ texture: { width: W, height: H }, idmap: { west: ID.west, east: ID.east, south: ID.south, north: ID.north, width: ID.width, height: ID.height }, countries: names }) + '\n')
writeFileSync('src/worldPlaces.json', JSON.stringify(places, null, 1) + '\n')
console.log(`earth.webp ${(webp.length / 1024).toFixed(0)} KB, countries.bin ${(idGz.length / 1024).toFixed(1)} KB, ${names.length} countries`)
