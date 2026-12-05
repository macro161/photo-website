/**
 * The home page backdrop: a large, faint globe behind the catalog cards, Europe in the middle, the countries visited shaded and
 * pinned (src/worldPlaces.json). It turns a little as the page scrolls. Loads once the page has gone quiet; skipped
 * without WebGL2, on weak devices and with Save-Data. The page must be a stacking context (position: relative; z-index: 1)
 * so this fixed layer (z-index: -1) sits behind its content. Engine and data: ./globe-gl.js, scripts/bake-globe.mjs.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import meta from './meta.json'
import places from '../worldPlaces.json'
import { loadEarth, createGlobe } from './globe-gl.js'
import { placePins } from './pins.js'
import { EARTH_URL, IDS_URL } from './urls.js'
import './globe.css'

const capable = () => {
  const n = navigator
  if (typeof WebGL2RenderingContext === 'undefined' || typeof DecompressionStream === 'undefined') return false
  return (n.hardwareConcurrency || 8) > 2 && (n.deviceMemory || 8) > 2 && !n.connection?.saveData
}

export default function GlobeBackdrop() {
  const ok = useMemo(capable, [])
  const [want, setWant] = useState(false)
  const [ready, setReady] = useState(false)
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const pins = useMemo(() => meta.countries.map((name) => ({ key: name, lat: places[name].lat, lng: places[name].lng, el: null, catalog: places[name].catalog })), [])

  // Start once the page has gone quiet (1.5 s after load), or at the first scroll or touch.
  useEffect(() => {
    if (!ok || want) return undefined
    let id = 0, t = 0
    const events = ['scroll', 'pointerdown', 'keydown']
    const cleanupInput = () => events.forEach((e) => window.removeEventListener(e, start))
    function start() {
      cleanupInput()
      if (window.requestIdleCallback) id = window.requestIdleCallback(() => setWant(true), { timeout: 2000 })
      else setWant(true)
    }
    const go = () => {
      t = setTimeout(start, 1500)
      events.forEach((e) => window.addEventListener(e, start, { once: true, passive: true }))
    }
    if (document.readyState === 'complete') go()
    else window.addEventListener('load', go, { once: true })
    return () => {
      window.removeEventListener('load', go)
      cleanupInput()
      if (id) window.cancelIdleCallback?.(id)
      clearTimeout(t)
    }
  }, [ok, want])

  useEffect(() => {
    if (!want) return undefined
    let dead = false, engine = null, off = null, raf = 0
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const progress = () => {
      const room = document.documentElement.scrollHeight - window.innerHeight
      return reduced ? 0.3 : room > 0 ? Math.min(1, Math.max(0, window.scrollY / room)) : 0
    }
    function update() {
      raf = 0
      engine?.setScroll(progress())
    }
    ;(async () => {
      try {
        const data = await loadEarth(EARTH_URL, IDS_URL)
        if (dead) return
        engine = await createGlobe(canvasRef.current, meta, data)
        if (dead) { engine.dispose(); return }
        engine.setReducedMotion(reduced)
        engine.setLook('bg', true)
        engine.setScroll(progress(), true)
        off = engine.onFrame((e) => placePins(e, pins, { width: wrapRef.current?.clientWidth || 0, height: wrapRef.current?.clientHeight || 0, active: null }))
        engine.intro()
        window.addEventListener('scroll', onScroll, { passive: true })
        window.addEventListener('resize', onScroll)
        setReady(true)
      } catch {
        /* no globe: the page is complete without it */
      }
    })()
    return () => {
      dead = true
      off?.()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
      engine?.dispose()
    }
  }, [want, pins])

  if (!ok) return null
  return (
    <div className={`gl-bg${ready ? ' is-ready' : ''}`} ref={wrapRef} aria-hidden="true">
      <div className="gl-bg-outline" />
      <canvas ref={canvasRef} className="gl-canvas" />
      <div className="gl-overlay">
        {pins.map((p) => (
          <span key={p.key} className={`gl-pin${p.catalog ? ' has-photos' : ''}`} ref={(el) => (p.el = el)} data-at="none">
            <i />
          </span>
        ))}
      </div>
    </div>
  )
}
