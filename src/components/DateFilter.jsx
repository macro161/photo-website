/**
 * Minimal toolbar: a sort control and a collapsed date filter.
 *   Newest first ↓            Dates ▾           (collapsed)
 *   Newest first ↓            2026  ×   Dates ▾ (filter active)
 * The panel (From / To + year shortcuts + Clear) opens on demand. Year
 * shortcuts only list years that actually have something in the current view.
 * Where the cards are hikes (`hikeMetrics` non-empty), the sort toggle becomes
 * a menu: date, length, elevation gain and peak, each both ways.
 * value = { from: 'YYYY-MM-DD' | '', to: 'YYYY-MM-DD' | '' }
 */
import { useState, useEffect, useRef } from 'react'
import { HIKE_SORTS } from '../hikes.js'

const fmt = (iso) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  })
}

function summary({ from, to }) {
  if (from && to && from.slice(0, 4) === to.slice(0, 4) && from.endsWith('-01-01') && to.endsWith('-12-31')) {
    return from.slice(0, 4)
  }
  if (from && to) return `${fmt(from)} – ${fmt(to)}`
  if (from) return `from ${fmt(from)}`
  return `until ${fmt(to)}`
}

const DATE_SORTS = { label: 'Date', options: [{ id: 'newest', text: 'Newest' }, { id: 'oldest', text: 'Oldest' }] }
const SORT_TEXT = {
  newest: 'Newest first', oldest: 'Oldest first', 'km-desc': 'Longest first', 'km-asc': 'Shortest first',
  'gain-desc': 'Most climbing first', 'gain-asc': 'Least climbing first', 'top-desc': 'Highest peak first', 'top-asc': 'Lowest peak first',
}

export default function DateFilter({ value, onChange, years, shown, total, hiddenUndated, sort, onSort, hikeMetrics = [] }) {
  const { from, to } = value
  const active = Boolean(from || to)
  // Which panel is open: 'dates', 'sort' or none.
  const [open, setOpen] = useState(null)
  const sortGroups = hikeMetrics.length ? [DATE_SORTS, ...HIKE_SORTS.filter((g) => hikeMetrics.includes(g.metric))] : null
  const root = useRef(null)
  const set = (patch) => onChange({ ...value, ...patch })
  const clear = () => onChange({ from: '', to: '' })
  const isYear = (y) => from === `${y}-01-01` && to === `${y}-12-31`

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(null)
    const onDown = (e) => root.current && !root.current.contains(e.target) && setOpen(null)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  return (
    <div className="toolbar" ref={root}>
      <div className="tb-row">
        {onSort && sortGroups && (
          <button
            type="button"
            className={`tb-btn${open === 'sort' ? ' on' : ''}`}
            aria-expanded={open === 'sort'}
            aria-controls="sort-panel"
            aria-label={`Sort, currently ${SORT_TEXT[sort].toLowerCase()}`}
            onClick={() => setOpen((o) => (o === 'sort' ? null : 'sort'))}
          >
            {SORT_TEXT[sort]} <span aria-hidden="true" className="tb-caret">{open === 'sort' ? '▴' : '▾'}</span>
          </button>
        )}
        {onSort && !sortGroups && (
          <button type="button" className="tb-btn" onClick={() => onSort(sort === 'oldest' ? 'newest' : 'oldest')} aria-label={`Sort by date, currently ${sort === 'oldest' ? 'oldest' : 'newest'} first. Click to reverse.`}>
            {sort === 'oldest' ? 'Oldest first ↑' : 'Newest first ↓'}
          </button>
        )}
        <span className="tb-spacer" />
        {active && (
          <button type="button" className="tb-chip" onClick={clear} aria-label={`Clear date filter ${summary(value)}`}>
            {summary(value)} <span aria-hidden="true">×</span>
          </button>
        )}
        <button
          type="button"
          className={`tb-btn${open === 'dates' ? ' on' : ''}`}
          aria-expanded={open === 'dates'}
          aria-controls="date-filter-panel"
          onClick={() => setOpen((o) => (o === 'dates' ? null : 'dates'))}
        >
          Dates <span aria-hidden="true" className="tb-caret">{open === 'dates' ? '▴' : '▾'}</span>
        </button>
      </div>

      {open === 'sort' && sortGroups && (
        <div className="tb-panel sort-panel" id="sort-panel" role="group" aria-label="Sort">
          {sortGroups.map((g) => (
            <div key={g.label} className="sort-group" role="group" aria-label={`By ${g.label.toLowerCase()}`}>
              <span className="sort-label">{g.label}</span>
              <div className="df-presets">
                {g.options.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className={sort === o.id ? 'on' : ''}
                    aria-pressed={sort === o.id}
                    onClick={() => {
                      onSort(o.id)
                      setOpen(null)
                    }}
                  >
                    {o.text}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {open === 'dates' && (
        <div className="tb-panel" id="date-filter-panel" role="group" aria-label="Filter by date">
          <div className="df-fields">
            <label>
              <span>From</span>
              <input type="date" value={from} max={to || undefined} onChange={(e) => set({ from: e.target.value })} />
            </label>
            <label>
              <span>To</span>
              <input type="date" value={to} min={from || undefined} onChange={(e) => set({ to: e.target.value })} />
            </label>
          </div>
          {years.length > 0 && (
            <div className="df-presets">
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  className={isYear(y) ? 'on' : ''}
                  aria-pressed={isYear(y)}
                  onClick={() => (isYear(y) ? clear() : onChange({ from: `${y}-01-01`, to: `${y}-12-31` }))}
                >
                  {y}
                </button>
              ))}
            </div>
          )}
          {active && (
            <p className="df-status" role="status">
              Showing {shown} of {total}
              {hiddenUndated > 0 ? ` · ${hiddenUndated} without a date hidden` : ''}
              {' · '}
              <button type="button" className="df-link" onClick={clear}>Clear</button>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
