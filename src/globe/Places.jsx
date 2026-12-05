/**
 * "Places I've been" (#/places): the globe of the home page backdrop, in front and interactive. Every visited country is shaded,
 * with a pin and its name; a country with a photo catalog (the "catalog" field in src/worldPlaces.json) opens it on click.
 * Drag to turn, wheel or pinch to zoom. Beside it, the country under the pointer and the list of all of them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import meta from './meta.json'
import places from '../worldPlaces.json'
import Picture from '../components/Picture.jsx'
import { loadEarth, createGlobe } from './globe-gl.js'
import { placePins } from './pins.js'
import { EARTH_URL, IDS_URL } from './urls.js'
import './globe.css'

const touchOnly = () => window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
const idOf = (name) => meta.countries.indexOf(name) + 1

/** The tapped country, over the bottom of the globe on touch screens. */
function FloatInfo({ name, catalog }) {
  if (!catalog) {
    return (
      <div className="pl-info is-compact">
        <b>{name}</b>
        <span>Been there. No photos on the site yet.</span>
      </div>
    )
  }
  return (
    <a className="pl-info is-compact" href={`#/c/${catalog.slug}`}>
      {catalog.cover && (
        <span className="pl-info-img" style={catalog.cover.c ? { backgroundColor: catalog.cover.c } : undefined}>
          <Picture photo={catalog.cover} sizes="64px" alt="" loading="lazy" decoding="async" width={catalog.cover.width} height={catalog.cover.height} className="loaded" />
        </span>
      )}
      <b>{name}</b>
      <span>{catalog.name} · {catalog.label}</span>
    </a>
  )
}

/**
 * The panel beside the globe. It has the same shape and height whatever it shows (a 3:2 frame and three one-line rows), so the
 * list under it never moves: a panel that grew under the pointer would move the hovered row away and flicker.
 */
function Info({ name, catalog, total, withPhotos }) {
  const cover = catalog?.cover
  const body = (
    <>
      <span className={`pl-info-img${cover ? '' : ' is-empty'}`} style={cover?.c ? { backgroundColor: cover.c } : undefined}>
        {cover ? (
          <Picture photo={cover} sizes="360px" alt="" loading="lazy" decoding="async" width={cover.width} height={cover.height} className="loaded" />
        ) : (
          <em>{name ? 'No photos here yet' : 'Hover a country on the globe or in the list'}</em>
        )}
      </span>
      <b>{name || `${total} countries`}</b>
      <span>{catalog ? `${catalog.name} · ${catalog.label}` : name ? 'Been there' : `${withPhotos} with photos: the filled dots`}</span>
      <i>{catalog ? 'Open catalog →' : '\u00a0'}</i>
    </>
  )
  return catalog ? <a className="pl-info" href={`#/c/${catalog.slug}`}>{body}</a> : <div className="pl-info">{body}</div>
}

/**
 * @param catalogs  all catalogs ({ name, slug, label, cover })
 * @param onOpen    opens a catalog by slug
 */
export default function Places({ catalogs, onOpen }) {
  const bySlug = useMemo(() => Object.fromEntries(catalogs.map((c) => [c.slug, c])), [catalogs])
  const catalogOf = useCallback((name) => (name && places[name]?.catalog ? bySlug[places[name].catalog] || null : null), [bySlug])
  const names = useMemo(() => [...meta.countries].sort((a, b) => a.localeCompare(b)), [])
  const withPhotos = names.filter((n) => catalogOf(n)).length
  const touch = useMemo(touchOnly, [])
  const [active, setActive] = useState(null)
  // The panel keeps the last country pointed at, so moving between rows or off the list doesn't flash it back to the hint.
  const [shown, setShown] = useState(null)
  useEffect(() => { if (active) setShown(active) }, [active])
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const canvasRef = useRef(null)
  const slotRef = useRef(null)
  const engineRef = useRef(null)
  const activeRef = useRef(null)
  activeRef.current = active
  const pins = useMemo(() => meta.countries.map((name) => ({ key: name, lat: places[name].lat, lng: places[name].lng, el: null })), [])

  // Clicks on the globe: a country with photos opens its catalog (on touch screens the first tap only shows it).
  const handlers = useRef({})
  handlers.current = {
    hover: (id) => setActive(id ? meta.countries[id - 1] : null),
    pick: (id, isTouch) => {
      const name = id ? meta.countries[id - 1] : null
      if (!name) { if (isTouch) setActive(null); return }
      const cat = catalogOf(name)
      if (cat && (!isTouch || activeRef.current === name)) onOpen(cat.slug)
      else setActive(name)
    },
  }

  useEffect(() => {
    let dead = false, engine = null, off = null, mq = null, onMq = null
    ;(async () => {
      try {
        const data = await loadEarth(EARTH_URL, IDS_URL)
        if (dead) return
        engine = await createGlobe(canvasRef.current, meta, data, {
          onHover: (id) => handlers.current.hover(id),
          onPick: (id, isTouch) => handlers.current.pick(id, isTouch),
        })
        if (dead) { engine.dispose(); return }
        engineRef.current = engine
        mq = window.matchMedia('(prefers-reduced-motion: reduce)')
        engine.setReducedMotion(mq.matches)
        onMq = () => engine.setReducedMotion(mq.matches)
        mq.addEventListener?.('change', onMq)
        engine.setLook('front', true)
        off = engine.onFrame((e) => placePins(e, pins, { width: slotRef.current?.clientWidth || 0, height: slotRef.current?.clientHeight || 0, active: activeRef.current }))
        engine.intro()
        setReady(true)
      } catch {
        if (!dead) setFailed(true)
      }
    })()
    return () => {
      dead = true
      off?.()
      mq?.removeEventListener?.('change', onMq)
      engine?.dispose()
      engineRef.current = null
    }
  }, [pins])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.highlight(active ? idOf(active) : 0)
    engine.redraw()
  }, [active, ready])

  const pinClick = (e, name) => {
    const cat = catalogOf(name)
    if (cat && (!touch || active === name)) return // the link opens the catalog
    e.preventDefault()
    setActive(name)
  }
  const hoverOn = (name) => () => !touch && setActive(name)
  const hoverOff = () => !touch && setActive(null)

  return (
    <section className="places-view">
      <h2 className="section-title">Places I&rsquo;ve been</h2>
      <p className="date-line"><span>{names.length} countries · {withPhotos} with photos</span></p>
      <div className="pl-map-view">
        <div className="pl-grid">
          <div className="pl-map-wrap">
            <div className="pl-slot" ref={slotRef}>
              <canvas ref={canvasRef} className={`gl-canvas${ready ? ' is-on' : ''}`} role="img" aria-label="Globe with the countries visited shaded. Drag to turn, scroll to zoom." />
              {!ready && !failed && <div className="pl-loading">Loading the globe…</div>}
              {failed && <div className="pl-loading">The globe needs WebGL, which this browser doesn&rsquo;t offer. The countries are listed alongside.</div>}
              <div className="gl-overlay">
                {pins.map((p) => {
                  const cat = catalogOf(p.key)
                  return (
                    <a key={p.key} ref={(el) => (p.el = el)} data-at="none" aria-label={p.key}
                      className={`gl-pin${cat ? ' has-photos' : ''}${active === p.key ? ' is-on' : ''}`}
                      href={cat ? `#/c/${cat.slug}` : undefined} tabIndex={ready && cat ? 0 : -1}
                      onClick={(e) => pinClick(e, p.key)}
                      onMouseEnter={hoverOn(p.key)} onMouseLeave={hoverOff}
                      onFocus={hoverOn(p.key)} onBlur={hoverOff}>
                      <i /><b>{p.key}</b>
                    </a>
                  )
                })}
              </div>
              {ready && <button className="pl-btn pl-reset" onClick={() => engineRef.current?.resetView()}>Reset view</button>}
              {touch && active && <div className="pl-float"><FloatInfo name={active} catalog={catalogOf(active)} /></div>}
            </div>
            <p className="pl-attrib">Relief: AWS Terrain Tiles (SRTM, GMTED2010, ETOPO1) · coastlines, borders and lakes: Natural Earth · grid every 15°</p>
          </div>
          <div className="pl-side">
            {!touch && <Info name={shown} catalog={catalogOf(shown)} total={names.length} withPhotos={withPhotos} />}
            <ul className="pl-list">
              {names.map((name) => {
                const cat = catalogOf(name)
                const props = { className: active === name ? 'is-on' : '', onMouseEnter: hoverOn(name), onMouseLeave: hoverOff }
                return (
                  <li key={name}>
                    {cat ? (
                      <a href={`#/c/${cat.slug}`} {...props}><span><i className="pl-dot is-full" />{name}</span><small>{cat.name} →</small></a>
                    ) : (
                      <button type="button" {...props} onClick={() => { setActive(name); engineRef.current?.flyTo(places[name].lat, places[name].lng) }}>
                        <span><i className="pl-dot" />{name}</span><small>no photos yet</small>
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="pl-note">A filled dot opens that country&rsquo;s photos; a ring marks a country visited without a catalog here yet.</p>
          </div>
        </div>
      </div>
    </section>
  )
}
