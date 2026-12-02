/**
 * Swipes: a full-screen, Reels-style feed of random photos from the whole site.
 * Swipe up (or wheel / ↓) for the next photo, down (or ↑) for the previous one. Endless, no repeats
 * until every photo has been seen (order.js).
 *
 * Built on native scroll snapping: one full-height slide per photo in a vertical scroller, so the
 * browser supplies the touch-swipe physics (wheel and trackpad are stepped in code, see below). Every visited photo keeps its (empty)
 * slide so the scroll positions stay put; only the slides next to the current one hold images.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import Picture from '../components/Picture.jsx'
import { imageUrl, hasVariants, variantUrl } from '../imageUrl.js'
import { dateFor, formatRange } from '../dates.js'
import { createOrder } from './order.js'
import './swipes.css'

const AHEAD = 3 // slides kept queued below the current one
const WHEEL_STEP_PX = 30 // wheel distance that counts as "next photo"
const WHEEL_QUIET_MS = 180 // a pause this long ends one wheel / trackpad gesture
const pick = (list) => list[Math.floor(Math.random() * list.length)]

/** A catalog chosen with probability proportional to its photo count. */
function weightedCatalog(index) {
  const total = index.reduce((n, c) => n + c.count, 0)
  let r = Math.random() * total
  return index.find((c) => (r -= c.count) < 0) || index[index.length - 1]
}

/** The catalog a photo id belongs to (ids start with their catalog's slug). */
function ownerOf(id, index) {
  if (!id) return null
  return index.filter((c) => id.startsWith(`${c.slug}-`)).sort((a, b) => b.slug.length - a.slug.length)[0] || null
}

const blurSrc = (p) => (hasVariants(p) ? variantUrl(p, Math.min(...p.w), 'webp') : imageUrl(p.src))

function Caption({ photo, onOpenAlbum }) {
  const date = photo.date || formatRange(dateFor(photo.catalogSlug, photo.albumSlug))
  const path = `/c/${photo.catalogSlug}${photo.albumSlug ? `/${photo.albumSlug}` : ''}`
  return (
    <button className="sw-caption" onClick={() => onOpenAlbum(path)} title="Open this album">
      {photo.description && <span className="sw-desc">{photo.description}</span>}
      <span className="sw-place">{photo.album || photo.catalog}</span>
      {photo.album && <span className="sw-sub">{photo.catalog}</span>}
      {date && <span className="sw-sub">{date}</span>}
    </button>
  )
}

export default function Swipes({ startId, catalogIndex, loadCatalogPhotos, onChangeId, onClose, onOpenAlbum }) {
  const [seq, setSeq] = useState([]) // photos in the order they are shown
  const [current, setCurrent] = useState(0)
  const [failed, setFailed] = useState(false)
  const [order, setOrder] = useState(null)
  const [moved, setMoved] = useState(false)
  const scroller = useRef(null)
  const target = useRef(null) // slide a key press is scrolling to, so held keys step from there

  // First photo as soon as its own catalog is in, then the rest of the site in the background.
  useEffect(() => {
    let live = true
    ;(async () => {
      const first = ownerOf(startId, catalogIndex) || weightedCatalog(catalogIndex)
      let start = null
      if (first) {
        try {
          const list = await loadCatalogPhotos(first.slug)
          start = list.find((p) => p.id === startId) || (list.length ? pick(list) : null)
        } catch {
          /* fall through to whatever else loads */
        }
      }
      if (!live) return
      if (start) setSeq([start])
      const results = await Promise.allSettled(catalogIndex.map((c) => loadCatalogPhotos(c.slug)))
      if (!live) return
      const all = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      if (!start && all.length) {
        start = pick(all)
        setSeq([start])
      }
      if (!start) return setFailed(true)
      setOrder(createOrder(all, start.id))
    })()
    return () => {
      live = false
    }
    // Only the photo named when Swipes opened matters; later hash updates come from Swipes itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep a few photos queued below the current one.
  useEffect(() => {
    if (!order || seq.length > current + AHEAD) return
    const add = []
    while (seq.length + add.length <= current + AHEAD) {
      const p = order.next()
      if (!p) break
      add.push(p)
    }
    if (add.length) setSeq((s) => [...s, ...add])
  }, [order, current, seq.length])

  // The URL names the photo on screen, so it can be shared.
  const currentId = seq[current]?.id
  useEffect(() => {
    if (currentId) onChangeId(currentId)
  }, [currentId, onChangeId])

  // The page underneath must not scroll while the feed is open. The scrollbar gutter <html> reserves is painted
  // above fixed layers (a white strip on the right with classic scrollbars), so it is dropped meanwhile.
  useEffect(() => {
    const html = document.documentElement
    const before = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter }
    html.style.overflow = 'hidden'
    html.style.scrollbarGutter = 'auto'
    scroller.current?.focus({ preventScroll: true })
    return () => {
      html.style.overflow = before.overflow
      html.style.scrollbarGutter = before.gutter
    }
  }, [])

  const onScroll = () => {
    const el = scroller.current
    if (!el || !el.clientHeight) return
    const i = Math.round(el.scrollTop / el.clientHeight)
    if (i !== current) {
      setCurrent(i)
      setMoved(true)
    }
    if (target.current != null && Math.abs(el.scrollTop - target.current * el.clientHeight) < 2) target.current = null
  }

  // One slide up or down (keys and wheel), stepping on from a slide a previous step is still scrolling to.
  const count = useRef(0)
  count.current = seq.length
  const step = useCallback((dir) => {
    const el = scroller.current
    if (!el || !el.clientHeight) return
    const h = el.clientHeight
    const from = target.current ?? Math.round(el.scrollTop / h)
    const to = Math.max(0, Math.min(count.current - 1, from + dir))
    target.current = to
    el.scrollTo({ top: to * h, behavior: 'smooth' })
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'Escape') return onClose()
      const dir = ['ArrowDown', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0
      if (!dir) return
      e.preventDefault()
      step(dir)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, step])

  // Wheel and trackpad: with mandatory snapping a small wheel movement snaps straight back, so the wheel is
  // handled here instead: one gesture = one photo. A gesture ends once its events (trackpad momentum included)
  // have been quiet for WHEEL_QUIET_MS. Touch swiping stays native.
  useEffect(() => {
    const el = scroller.current
    if (!el) return undefined
    let acc = 0
    let fired = false
    let quiet = 0
    const onWheel = (e) => {
      if (e.ctrlKey) return // pinch zoom
      e.preventDefault()
      clearTimeout(quiet)
      quiet = setTimeout(() => {
        acc = 0
        fired = false
      }, WHEEL_QUIET_MS)
      if (fired) return
      acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY
      if (Math.abs(acc) >= WHEEL_STEP_PX) {
        fired = true
        step(Math.sign(acc))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      clearTimeout(quiet)
      el.removeEventListener('wheel', onWheel)
    }
  }, [step])

  return (
    <div className="swipes" role="dialog" aria-label="Swipes: random photos">
      <div className="sw-scroller" ref={scroller} onScroll={onScroll} tabIndex={-1}>
        {seq.map((p, i) => {
          const near = i >= current - 1 && i <= current + 2
          return (
            <section className="sw-slide" key={i} style={{ backgroundColor: p.c || '#111' }} inert={i !== current}>
              {near && (
                <>
                  <img className="sw-blur" src={blurSrc(p)} alt="" decoding="async" />
                  <Picture
                    photo={p}
                    sizes="100vw"
                    minWidth={480}
                    maxWidth={2400}
                    fallbackWidth={1600}
                    className="sw-img"
                    alt={p.description || `${p.album || p.catalog}`}
                    decoding="async"
                    fetchpriority={i === current ? 'high' : 'low'}
                    draggable={false}
                  />
                  <Caption photo={p} onOpenAlbum={onOpenAlbum} />
                </>
              )}
            </section>
          )
        })}
      </div>

      {!seq.length && (
        <p className="sw-status">{failed ? "Couldn't load the photos. Check your connection." : 'Loading…'}</p>
      )}
      {seq.length > 0 && !moved && current === 0 && (
        <p className="sw-hint" aria-hidden="true">
          <span className="sw-hint-touch">Swipe up</span>
          <span className="sw-hint-mouse">Scroll or press ↓</span>
        </p>
      )}
      <button className="sw-close" onClick={onClose} aria-label="Close Swipes">
        ✕
      </button>
    </div>
  )
}
