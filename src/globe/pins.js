/**
 * Moves the HTML pins of the globe to where their places are on screen, and gives each name the first free spot around its dot
 * (right, left, above, below), so neighbours such as Belgium and the Netherlands both stay readable. A name with no free spot is
 * hidden (its dot stays); the hovered pin is placed first.
 * @param engine  the globe (project())
 * @param pins    [{ key, lat, lng, el }] el = the pin element, whose <b> is the name
 * @param opts    { width, height, active }
 */
const SPOTS = ['r', 'l', 't', 'b']
const GAP = 7

export function placePins(engine, pins, { width, height, active }) {
  const taken = []
  const hits = (r) => taken.some((o) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y)
  const shown = []
  for (const p of pins) {
    if (!p.el) continue
    const s = engine.project(p.lat, p.lng)
    const fade = Math.max(0, Math.min(1, (s.z - 0.04) / 0.16))
    p.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`
    p.el.style.opacity = fade.toFixed(3)
    p.el.style.visibility = fade > 0 ? '' : 'hidden'
    if (fade > 0.3) {
      shown.push([p, s])
      taken.push({ x: s.x - 4, y: s.y - 4, w: 8, h: 8 })
    } else p.el.dataset.at = 'none'
  }
  shown.sort(([a], [b]) => (b.key === active) - (a.key === active))
  for (const [p, s] of shown) {
    const name = p.el.querySelector('b')
    if (!name) continue
    if (!p.size || !p.size[0]) p.size = [name.offsetWidth, name.offsetHeight]
    const [w, h] = p.size
    let at = 'none'
    for (const spot of SPOTS) {
      const r = spot === 'r' ? { x: s.x + GAP, y: s.y - h / 2, w, h }
        : spot === 'l' ? { x: s.x - GAP - w, y: s.y - h / 2, w, h }
          : spot === 't' ? { x: s.x - w / 2, y: s.y - GAP - h, w, h }
            : { x: s.x - w / 2, y: s.y + GAP, w, h }
      const inside = r.x > 2 && r.y > 2 && r.x + r.w < width - 2 && r.y + r.h < height - 2
      if (inside && (p.key === active || !hits(r))) { at = spot; taken.push(r); break }
    }
    p.el.dataset.at = at
  }
}
