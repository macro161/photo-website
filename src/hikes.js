/**
 * Hike numbers for album cards and the catalog page's sort menu.
 *
 * Length and climb are the AllTrails figures in albumDates.json (summed when an album covers several hikes), the same
 * numbers the cards have always shown; an album without them falls back to its GPX recording. The peak (the highest
 * point reached) always comes from the recording. Recordings are summed up by scripts/build-routes.mjs into
 * src/route/summary.json, which is small enough for the main bundle.
 */
import { DATES, sortByDate } from './dates.js'
import ROUTES from './route/summary.json'

/** { km, gain, top } for an album (any of them may be missing), or null when it isn't a hike. */
export function hikeFor(catalogSlug, albumSlug) {
  if (!albumSlug) return null
  const key = `${catalogSlug}/${albumSlug}`
  const entry = DATES[key]
  const list = entry?.hike ? [].concat(entry.hike) : []
  const rec = ROUTES[key]
  const out = {}
  if (list.length) {
    out.km = list.reduce((s, h) => s + (h.km || 0), 0)
    out.gain = list.reduce((s, h) => s + (h.gain || 0), 0)
  } else if (rec) {
    out.km = rec.km
    out.gain = rec.gain
  }
  if (rec?.top) out.top = rec.top
  return Object.keys(out).length ? out : null
}

const num = (n) => Math.round(n).toLocaleString('en-US')

/** "13.7 km · +1,198 m", plus " · peak 2,154 m" when asked for (while the cards are sorted by peak). */
export function formatHike(hike, withPeak = false) {
  if (!hike) return ''
  const parts = []
  if (hike.km != null) parts.push(`${hike.km.toFixed(1)} km`)
  if (hike.gain != null) parts.push(`+${num(hike.gain)} m`)
  if (withPeak && hike.top != null) parts.push(`peak ${num(hike.top)} m`)
  return parts.join(' · ')
}

/** The hike sorts, grouped as the menu shows them. `metric` is a key of hikeFor()'s result. */
export const HIKE_SORTS = [
  { metric: 'km', label: 'Length', options: [{ id: 'km-desc', text: 'Longest' }, { id: 'km-asc', text: 'Shortest' }] },
  { metric: 'gain', label: 'Elevation gain', options: [{ id: 'gain-desc', text: 'Most' }, { id: 'gain-asc', text: 'Least' }] },
  { metric: 'top', label: 'Peak', options: [{ id: 'top-desc', text: 'Highest' }, { id: 'top-asc', text: 'Lowest' }] },
]
const SORT_IDS = HIKE_SORTS.flatMap((g) => g.options.map((o) => o.id))
export const isHikeSort = (id) => SORT_IDS.includes(id)

/** The metrics worth sorting these albums by: those that at least two of them have. */
export function hikeMetricsFor(albums) {
  return HIKE_SORTS.map((g) => g.metric).filter((m) => albums.filter((a) => a.hike?.[m] != null).length >= 2)
}

/** The sort in effect: the chosen hike sort when these albums can use it, else the date order. */
export function effectiveSort(hikeSort, dateSort, metrics) {
  return hikeSort && metrics.includes(hikeSort.split('-')[0]) ? hikeSort : dateSort
}

/** Sort by 'newest' / 'oldest' or a hike sort ('km-desc', ...). Albums without that number go last; ties stay newest first. */
export function sortEntries(list, sort) {
  if (!isHikeSort(sort)) return sortByDate(list, sort)
  const [metric, dir] = sort.split('-')
  const v = (x) => x.hike?.[metric]
  return sortByDate(list, 'newest').sort((a, b) => {
    if (v(a) == null || v(b) == null) return v(a) != null ? -1 : v(b) != null ? 1 : 0
    return dir === 'asc' ? v(a) - v(b) : v(b) - v(a)
  })
}
