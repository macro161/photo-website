/* Physical Forex Urgencies Spinner. Plain JS, no dependencies.
 *
 * The wheel is drawn once onto a canvas (again only when the names or its size change) and spun with a CSS
 * transform, so a spin costs one style write per frame. The winner is chosen first with crypto.getRandomValues,
 * then the spin is aimed at a random spot inside the winner's segment.
 */
;(() => {
  'use strict'

  const TAU = Math.PI * 2
  const STORE = 'pfx-urgencies-spinner/v1'
  const DEFAULT_NAMES = ['Matas', 'Florin', 'Alex', 'Ismail']
  const MAX_ITEMS = 24
  const MAX_NAME = 28
  const MAX_HISTORY = 40
  const SHOWN_STUBS = 8
  const SPREAD = 0.012 // between "we buy" and "we sell"

  // Banknote inks for the segments.
  const PALETTE = ['#5c8470', '#9a4656', '#44659a', '#b3823d', '#6e5b95', '#3d7e82', '#7d8a4c', '#a1654a']
  const INK = '#1e3a34'
  const PAPER = '#eaeee2'
  const FOIL = '#c2a15a'
  const ENGRAVED = 'Cinzel, Georgia, "Times New Roman", serif'

  const TICKETS = [
    'Client wants €50 in one-cent coins, delivered by noon',
    'EUR/USD went down. Client asks us to make it go back up',
    'The coin counter counts to 99 and then gives up',
    "The armoured van is parked in the CEO's spot again",
    'A €500 note was found in the printer and nobody will claim it',
    "The rate board shows the yen at 1.00 and there's a queue outside",
    "Client says the Swiss franc feels 'too Swiss'",
    'Someone paid for the team pizza in Hungarian forints',
    'The vault door alarm only plays Christmas music now',
    'Customer counted the change twice and got two different answers',
    'Courier dropped 40 kg of pennies at reception',
    'The fax machine has started sending money. Nobody knew it could',
    "Client wants last Tuesday's exchange rate, but better",
    "Reply-all storm: 300 people saying 'please remove me'",
    'The cash counting machine is making a new noise',
    'Production is down. Only a little bit, but still',
    'Client asks if we take Monopoly money for small amounts',
    'Someone switched every trading screen to light mode',
  ]

  const $ = (id) => document.getElementById(id)
  const el = {
    wheel: $('wheel'),
    canvas: $('wheel-canvas'),
    under: $('underprint'),
    pointer: $('pointer'),
    coin: $('coin'),
    slip: $('slip'),
    ticket: $('ticket'),
    spin: $('spin'),
    random: $('random-ticket'),
    takeOff: $('take-off'),
    sound: $('sound'),
    rates: $('rates'),
    boardEmpty: $('board-empty'),
    add: $('add'),
    addName: $('add-name'),
    count: $('board-count'),
    reset: $('reset'),
    clocks: $('clocks'),
    stubs: $('stubs'),
    spikeEmpty: $('spike-empty'),
    clear: $('clear'),
    printer: $('printer'),
    feed: document.querySelector('.feed'),
    receipt: $('receipt'),
    barcode: $('r-barcode'),
    copy: $('copy'),
    again: $('again'),
    done: $('done'),
    confetti: $('confetti'),
    live: $('live'),
  }
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  // ---------- Helpers ----------

  function random() {
    const a = new Uint32Array(1)
    crypto.getRandomValues(a)
    return a[0] / 4294967296
  }
  const randInt = (n) => Math.floor(random() * n)
  const mod = (a, n) => ((a % n) + n) % n
  const pad6 = (n) => String(n).padStart(6, '0')
  const serialLong = (n) => `PFX ${pad6(n)} U`
  const serialShort = (n) => `PFX-${pad6(n)}`

  function make(tag, cls, text) {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text != null) node.textContent = text
    return node
  }

  function hash(str) {
    let h = 2166136261
    for (const ch of str) {
      h ^= ch.codePointAt(0)
      h = Math.imul(h, 16777619)
    }
    return h >>> 0
  }
  const seededRate = (name) => 0.55 + (hash(name.toLowerCase()) % 1900) / 1000

  /** A three-letter currency code: first letter plus the next consonants (Florin: FLR, Alex: ALX). */
  function makeCode(name, taken) {
    const letters =
      name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toUpperCase()
        .replace(/[^A-Z]/g, '') || 'URG'
    const first = letters[0]
    const rest = letters.slice(1)
    const consonants = rest.replace(/[AEIOUY]/g, '')
    const options = [consonants.length >= 2 ? first + consonants.slice(0, 2) : (letters + 'XX').slice(0, 3)]
    for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) options.push(first + rest[i] + rest[j])
    for (let d = 1; d < 10; d++) options.push(first + (rest[0] || 'X') + d)
    for (let d = 10; d < 100; d++) options.push(first + d)
    return options.find((c) => !taken.has(c)) || 'URG'
  }

  function makeItem(name, taken) {
    const code = makeCode(name, taken)
    taken.add(code)
    return { id: Date.now().toString(36) + randInt(1e9).toString(36), name, code, on: true, rate: seededRate(name) }
  }

  const defaultItems = () => {
    const taken = new Set()
    return DEFAULT_NAMES.map((n) => makeItem(n, taken))
  }

  // ---------- State ----------

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE))
      if (!s || !Array.isArray(s.items)) return null
      const taken = new Set()
      const items = s.items
        .filter((it) => it && typeof it.name === 'string' && it.name.trim())
        .slice(0, MAX_ITEMS)
        .map((it) => {
          const name = it.name.slice(0, MAX_NAME)
          const code = typeof it.code === 'string' && /^[A-Z0-9]{3}$/.test(it.code) && !taken.has(it.code) ? it.code : makeCode(name, taken)
          taken.add(code)
          const rate = Number.isFinite(it.rate) ? it.rate : seededRate(name)
          return { id: String(it.id || randInt(1e9)), name, code, on: it.on !== false, rate }
        })
      const history = Array.isArray(s.history)
        ? s.history.filter((h) => h && typeof h.name === 'string' && Number.isFinite(h.time)).slice(0, MAX_HISTORY)
        : []
      return {
        items,
        history,
        serial: Number.isInteger(s.serial) && s.serial > 0 ? s.serial : 4472,
        ticket: typeof s.ticket === 'string' ? s.ticket.slice(0, 140) : '',
        takeOff: !!s.takeOff,
        muted: !!s.muted,
      }
    } catch {
      return null
    }
  }

  const state = load() || {
    items: defaultItems(),
    history: [],
    serial: 4472 + randInt(500),
    ticket: '',
    takeOff: false,
    muted: false,
  }

  let saveTimer = 0
  function save() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORE, JSON.stringify(state))
      } catch {
        /* private mode or file:// without storage: the page still works, it just forgets */
      }
    }, 150)
  }

  const active = () => state.items.filter((it) => it.on)

  /** Segment colours, never the same colour twice in a row (including last next to first). */
  function colours(list) {
    const P = PALETTE.length
    return list.map((_, i) => {
      let k = i % P
      if (list.length > 1 && i === list.length - 1 && k === 0) k = 1
      return PALETTE[k]
    })
  }

  // ---------- The wheel ----------

  let rot = random() * TAU // current rotation, radians clockwise
  let spinning = false
  let highlight = null // id of the winner while the receipt is up
  let shown = null // the list the wheel showed when it landed (the winner may be taken off afterwards)

  const setRot = (r) => {
    el.canvas.style.transform = `rotate(${r}rad)`
  }

  // Guilloche: many phase-shifted wavy rings, the security pattern on banknotes.
  const BANDS = [
    { r: 0.82, a: 0.065, n: 28, b: 0, m: 0, count: 12 },
    { r: 0.6, a: 0.12, n: 11, b: 0.025, m: 33, count: 16 },
    { r: 0.42, a: 0.05, n: 18, b: 0, m: 0, count: 9 },
  ]
  function guilloche(ctx, R, bands, steps) {
    for (const band of bands) {
      for (let k = 0; k < band.count; k++) {
        const ph = (k / band.count) * TAU
        ctx.beginPath()
        for (let s = 0; s <= steps; s++) {
          const t = (s / steps) * TAU
          const r = R * (band.r + band.a * Math.sin(band.n * t + ph) + band.b * Math.sin(band.m * t - ph))
          const x = r * Math.cos(t)
          const y = r * Math.sin(t)
          if (s) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
        }
        ctx.stroke()
      }
    }
  }

  function wedge(ctx, a0, a1, r) {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, r, a0, a1)
    ctx.closePath()
  }

  function peg(ctx, a, r, size) {
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    const g = ctx.createRadialGradient(x - size * 0.35, y - size * 0.35, size * 0.1, x, y, size)
    g.addColorStop(0, '#fbefc4')
    g.addColorStop(0.55, FOIL)
    g.addColorStop(1, '#6f5522')
    ctx.beginPath()
    ctx.arc(x, y, size, 0, TAU)
    ctx.fillStyle = g
    ctx.fill()
    ctx.lineWidth = Math.max(1, size * 0.22)
    ctx.strokeStyle = INK
    ctx.stroke()
  }

  /** Microprinted legend around the rim, spaced so it closes up exactly. */
  function microprint(ctx, R, rSeg) {
    const r = (R + rSeg) / 2
    const phrase = 'PHYSICAL FOREX • URGENCIES SPINNER • LEGAL TENDER FOR ONE URGENT TICKET • '
    const size = Math.max(5.5, (R - rSeg) * 0.4)
    ctx.save()
    ctx.font = `600 ${size}px ${ENGRAVED}`
    ctx.fillStyle = 'rgba(234, 238, 226, 0.62)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const chars = [...phrase]
    const widths = chars.map((ch) => ctx.measureText(ch).width)
    const L = widths.reduce((a, b) => a + b, 0)
    const reps = Math.max(1, Math.floor((TAU * r) / L))
    const extra = (TAU * r - reps * L) / (reps * chars.length)
    let ang = -Math.PI / 2
    for (let k = 0; k < reps; k++) {
      for (let i = 0; i < chars.length; i++) {
        const half = (widths[i] + extra) / 2 / r
        ang += half
        if (chars[i] !== ' ') {
          ctx.save()
          ctx.rotate(ang + Math.PI / 2)
          ctx.fillText(chars[i], 0, -r)
          ctx.restore()
        }
        ang += half
      }
    }
    ctx.restore()
  }

  function labels(ctx, list, seg, R) {
    const outer = R * 0.865
    const inner = R * 0.37
    const maxLen = outer - inner
    const half = Math.min(seg, Math.PI) / 2
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < list.length; i++) {
      const it = list[i]
      let size = Math.min(R * 0.105, 2 * R * 0.62 * Math.sin(half) * 0.62)
      ctx.font = `700 ${size}px ${ENGRAVED}`
      let w = ctx.measureText(it.name).width
      if (w > maxLen) {
        size = Math.max(9, ((size * maxLen) / w) * 0.97) // text width doesn't scale exactly with size
        ctx.font = `700 ${size}px ${ENGRAVED}`
        w = ctx.measureText(it.name).width
      }
      // the letters must fit the wedge where the word starts
      const room = 2 * Math.max(inner, outer - w) * Math.sin(half) * 0.8
      if (size > room) {
        size = Math.max(8, room)
        ctx.font = `700 ${size}px ${ENGRAVED}`
        w = ctx.measureText(it.name).width
      }
      let text = it.name
      if (w > maxLen) {
        while (text.length > 1 && ctx.measureText(text + '…').width > maxLen) text = text.slice(0, -1)
        text = text.trimEnd() + '…'
      }
      ctx.save()
      ctx.rotate(-Math.PI / 2 + (i + 0.5) * seg)
      ctx.globalAlpha = highlight && it.id !== highlight ? 0.42 : 1
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
      ctx.shadowBlur = Math.max(2, size * 0.2)
      ctx.shadowOffsetY = 1
      ctx.fillStyle = PAPER
      ctx.fillText(text, outer, 0)
      ctx.restore()
    }
  }

  function drawWheel() {
    const size = el.wheel.clientWidth
    if (!size) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const px = Math.round(size * dpr)
    const cv = el.canvas
    if (cv.width !== px || cv.height !== px) {
      cv.width = px
      cv.height = px
    }
    const ctx = cv.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size, size)

    const R = size / 2 - 0.5
    const rSeg = R * 0.915
    const rMed = R * 0.33
    const list = shown || active()
    const n = list.length
    const cols = colours(list)
    ctx.save()
    ctx.translate(size / 2, size / 2)

    ctx.beginPath()
    ctx.arc(0, 0, R, 0, TAU)
    ctx.fillStyle = INK
    ctx.fill()

    const seg = TAU / Math.max(1, n)
    if (n) {
      for (let i = 0; i < n; i++) {
        const a0 = -Math.PI / 2 + i * seg
        wedge(ctx, a0, a0 + seg, rSeg)
        ctx.fillStyle = cols[i]
        ctx.fill()
      }
    } else {
      ctx.beginPath()
      ctx.arc(0, 0, rSeg, 0, TAU)
      ctx.fillStyle = '#c9d1c0'
      ctx.fill()
    }

    // security pattern and a little depth
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, rSeg, 0, TAU)
    ctx.clip()
    ctx.strokeStyle = n ? 'rgba(255, 255, 255, 0.17)' : 'rgba(30, 58, 52, 0.2)'
    ctx.lineWidth = Math.max(0.6, R / 420)
    guilloche(ctx, R, BANDS, 600)
    const shade = ctx.createRadialGradient(0, 0, rMed, 0, 0, rSeg)
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.10)')
    shade.addColorStop(0.7, 'rgba(255, 255, 255, 0)')
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.22)')
    ctx.fillStyle = shade
    ctx.fillRect(-rSeg, -rSeg, rSeg * 2, rSeg * 2)
    ctx.restore()

    if (n) {
      if (highlight) {
        for (let i = 0; i < n; i++) {
          if (list[i].id === highlight) continue
          const a0 = -Math.PI / 2 + i * seg
          wedge(ctx, a0, a0 + seg, rSeg)
          ctx.fillStyle = 'rgba(14, 26, 23, 0.6)'
          ctx.fill()
        }
      }
      if (n > 1) {
        ctx.strokeStyle = 'rgba(234, 238, 226, 0.8)'
        ctx.lineWidth = Math.max(1, R / 260)
        ctx.beginPath()
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + i * seg
          ctx.moveTo(Math.cos(a) * rMed, Math.sin(a) * rMed)
          ctx.lineTo(Math.cos(a) * rSeg, Math.sin(a) * rSeg)
        }
        ctx.stroke()
      }
      const w = highlight ? list.findIndex((it) => it.id === highlight) : -1
      if (w >= 0) {
        const a0 = -Math.PI / 2 + w * seg
        wedge(ctx, a0, a0 + seg, rSeg - R * 0.012)
        ctx.strokeStyle = FOIL
        ctx.lineWidth = Math.max(2.5, R / 80)
        ctx.lineJoin = 'round'
        ctx.stroke()
      }
      labels(ctx, list, seg, R)
      for (let i = 0; i < n; i++) peg(ctx, -Math.PI / 2 + i * seg, rSeg, R * 0.022)
    }

    microprint(ctx, R, rSeg)

    // the medallion the coin sits in
    ctx.beginPath()
    ctx.arc(0, 0, rMed, 0, TAU)
    ctx.fillStyle = PAPER
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.strokeStyle = 'rgba(30, 58, 52, 0.42)'
    ctx.lineWidth = Math.max(0.5, R / 640)
    guilloche(ctx, rMed, [{ r: 0.88, a: 0.09, n: 16, b: 0, m: 0, count: 8 }], 360)
    ctx.restore()
    ctx.beginPath()
    ctx.arc(0, 0, rMed, 0, TAU)
    ctx.lineWidth = Math.max(1.5, R / 150)
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.restore()

    cv.setAttribute('aria-label', n ? `Wheel with ${list.map((it) => it.name).join(', ')}` : 'The wheel is empty')
  }

  /** The faint rosette printed on the note around the wheel. Static. */
  function drawUnderprint() {
    const size = el.under.clientWidth
    if (!size) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const cv = el.under
    cv.width = Math.round(size * dpr)
    cv.height = Math.round(size * dpr)
    const ctx = cv.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, size / 2 * dpr, size / 2 * dpr)
    ctx.strokeStyle = 'rgba(30, 58, 52, 0.12)'
    ctx.lineWidth = 0.8
    guilloche(
      ctx,
      size / 2,
      [
        { r: 0.86, a: 0.1, n: 18, b: 0.012, m: 45, count: 22 },
        { r: 0.975, a: 0.02, n: 60, b: 0, m: 0, count: 6 },
      ],
      900,
    )
  }

  let drawnSize = 0
  new ResizeObserver(() => {
    const s = el.wheel.clientWidth
    if (!s || s === drawnSize) return
    drawnSize = s
    requestAnimationFrame(() => {
      drawWheel()
      drawUnderprint()
    })
  }).observe(el.wheel)

  // ---------- Sound (synthesised, nothing to download) ----------

  let ac = null
  let noiseBuf = null
  function audio() {
    if (state.muted) return null
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      ac = new AC()
    }
    if (ac.state === 'suspended') ac.resume()
    return ac
  }
  function noise(a) {
    if (!noiseBuf) {
      noiseBuf = a.createBuffer(1, Math.floor(a.sampleRate * 1.5), a.sampleRate)
      const d = noiseBuf.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    }
    const src = a.createBufferSource()
    src.buffer = noiseBuf
    return src
  }
  function envelope(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
  }
  function tickSound() {
    const a = audio()
    if (!a) return
    const t = a.currentTime
    const o = a.createOscillator()
    const g = a.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(2400, t)
    o.frequency.exponentialRampToValueAtTime(900, t + 0.025)
    envelope(g, t, 0.12, 0.002, 0.035)
    o.connect(g).connect(a.destination)
    o.start(t)
    o.stop(t + 0.05)
  }
  function kaching() {
    const a = audio()
    if (!a) return
    const t = a.currentTime
    const thump = noise(a)
    const lp = a.createBiquadFilter()
    const tg = a.createGain()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    envelope(tg, t, 0.35, 0.005, 0.12)
    thump.connect(lp).connect(tg).connect(a.destination)
    thump.start(t)
    thump.stop(t + 0.2)
    for (const [freq, dt] of [
      [2637, 0.05],
      [3520, 0.15],
    ]) {
      for (const [mult, vol] of [
        [1, 0.15],
        [2.76, 0.045],
        [5.4, 0.02],
      ]) {
        const o = a.createOscillator()
        const g = a.createGain()
        o.frequency.value = freq * mult
        envelope(g, t + dt, vol, 0.004, 0.9)
        o.connect(g).connect(a.destination)
        o.start(t + dt)
        o.stop(t + dt + 1)
      }
    }
  }
  function printSound() {
    const a = audio()
    if (!a || reduceMotion.matches) return
    const t = a.currentTime
    const dur = 1.25
    const src = noise(a)
    const bp = a.createBiquadFilter()
    const g = a.createGain()
    const lfo = a.createOscillator()
    const depth = a.createGain()
    bp.type = 'bandpass'
    bp.frequency.value = 3000
    bp.Q.value = 1.2
    g.gain.setValueAtTime(0.045, t)
    lfo.type = 'square'
    lfo.frequency.value = 40
    depth.gain.value = 0.035
    lfo.connect(depth).connect(g.gain)
    src.connect(bp).connect(g).connect(a.destination)
    src.start(t)
    lfo.start(t)
    src.stop(t + dur)
    lfo.stop(t + dur)
  }

  function paintSound() {
    el.sound.setAttribute('aria-pressed', String(!state.muted))
    el.sound.textContent = state.muted ? 'Sound off' : 'Sound on'
  }

  // ---------- Spinning ----------

  let kickAnim = null
  function kick() {
    if (reduceMotion.matches || !el.pointer.animate) return
    if (kickAnim) kickAnim.cancel()
    kickAnim = el.pointer.animate([{ rotate: '-24deg' }, { rotate: '0deg' }], {
      duration: 170,
      easing: 'cubic-bezier(.2,.8,.3,1)',
    })
  }

  const indexAt = (r, n) => Math.floor(mod(-r, TAU) / (TAU / n)) % n

  function pickTicket() {
    const now = el.ticket.value.trim()
    let t
    do {
      t = TICKETS[randInt(TICKETS.length)]
    } while (t === now)
    return t
  }

  function setTicket(text) {
    el.ticket.value = text
    state.ticket = text
    save()
  }

  function spin() {
    if (spinning || el.printer.open) return
    const list = active()
    if (!list.length) {
      el.live.textContent = 'Nobody is on the wheel. Add a name first.'
      el.addName.focus()
      return
    }
    if (!el.ticket.value.trim()) setTicket(pickTicket())
    audio()

    const n = list.length
    const seg = TAU / n
    const winner = randInt(n)
    const target = (winner + 0.12 + random() * 0.76) * seg // somewhere inside the segment, never on a line
    const quick = reduceMotion.matches
    const from = rot
    const to = from + mod(-target - from, TAU) + (quick ? 1 : 5 + randInt(3)) * TAU
    const dur = quick ? 1200 : 5000 + random() * 1500
    const wind = quick ? 0 : 0.14 // a short pull back before the release
    const windDur = quick ? 0 : 280

    spinning = true
    document.body.classList.add('is-spinning')
    el.spin.disabled = true
    el.spin.textContent = 'Spinning…'
    el.live.textContent = 'Spinning.'

    let lastIdx = indexAt(from, n)
    let lastTick = 0
    const t0 = performance.now()
    const frame = (now) => {
      const e = now - t0
      let r
      let done = false
      if (e < windDur) r = from - wind * Math.sin(((e / windDur) * Math.PI) / 2)
      else {
        const p = Math.min(1, (e - windDur) / dur)
        r = from - wind + (to - from + wind) * (1 - Math.pow(1 - p, 3.4))
        done = p >= 1
      }
      setRot(r)
      const idx = indexAt(r, n)
      if (idx !== lastIdx) {
        lastIdx = idx
        if (now - lastTick > 28) {
          lastTick = now
          tickSound()
          kick()
        }
      }
      if (!done) return requestAnimationFrame(frame)
      rot = mod(to, TAU)
      setRot(rot)
      finish(list, list[winner])
    }
    requestAnimationFrame(frame)
  }

  let lastRecord = null
  function finish(list, winner) {
    spinning = false
    document.body.classList.remove('is-spinning')
    el.spin.disabled = false
    el.spin.textContent = 'Spin the wheel'

    const record = {
      serial: state.serial,
      id: winner.id,
      name: winner.name,
      code: winner.code,
      ticket: el.ticket.value.trim(),
      rate: winner.rate,
      time: Date.now(),
    }
    state.serial += 1
    state.history.unshift(record)
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY
    winner.rate = Math.min(9.99, winner.rate * (1.05 + random() * 0.08)) // demand for this currency just went up
    if (state.takeOff) winner.on = false
    save()

    shown = list
    highlight = winner.id
    drawWheel()
    renderBoard()
    renderStubs()
    renderSerials()
    rowRefs.get(winner.id)?.li.classList.add('is-hit')

    kaching()
    burst()
    el.live.textContent = `${winner.name} gets the urgent ticket.`
    setTimeout(() => openReceipt(record), reduceMotion.matches ? 250 : 950)
  }

  // ---------- The receipt ----------

  const dateFmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })

  function stamp(time) {
    const d = new Date(time)
    return `${dateFmt.format(d).toUpperCase()} ${timeFmt.format(d)}`
  }
  function shortStamp(time) {
    const d = new Date(time)
    const today = new Date().toDateString() === d.toDateString()
    return today ? timeFmt.format(d) : `${dayFmt.format(d)}, ${timeFmt.format(d)}`
  }

  function barcode(seed) {
    let x = seed % 233280
    const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280
    const stops = []
    let pos = 0
    while (pos < 99) {
      const bar = 0.5 + rnd() * 1.9
      const gap = 0.6 + rnd() * 1.7
      const end = Math.min(100, pos + bar)
      stops.push(`#1b1b18 ${pos.toFixed(2)}% ${end.toFixed(2)}%`, `transparent ${end.toFixed(2)}% ${Math.min(100, end + gap).toFixed(2)}%`)
      pos = end + gap
    }
    el.barcode.style.backgroundImage = `linear-gradient(90deg, ${stops.join(', ')})`
  }

  function openReceipt(rec) {
    lastRecord = rec
    $('r-serial').textContent = serialShort(rec.serial)
    $('r-date').textContent = stamp(rec.time)
    $('r-ticket').textContent = `“${rec.ticket}”`
    $('r-rate').textContent = `1 URG = ${rec.rate.toFixed(4)} ${rec.code}`
    $('r-winner').textContent = rec.name
    barcode(rec.serial)
    el.copy.textContent = 'Copy for chat'
    el.receipt.classList.remove('is-printing')
    void el.receipt.offsetWidth // restart the print animation
    el.receipt.classList.add('is-printing')
    el.printer.showModal()
    el.feed.scrollTop = 0
    printSound()
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text))
    return Promise.resolve(legacyCopy(text))
  }
  function legacyCopy(text) {
    const ta = make('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.className = 'visually-hidden'
    el.printer.append(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }

  el.copy.addEventListener('click', () => {
    const r = lastRecord
    if (!r) return
    const text = `🚨 Urgent ticket: "${r.ticket}"\n💱 Exchanged for: ${r.name} (receipt ${serialShort(r.serial)}, Physical Forex Urgencies Spinner)`
    copyText(text).then((ok) => {
      el.copy.textContent = ok ? 'Copied' : "Couldn't copy"
      setTimeout(() => (el.copy.textContent = 'Copy for chat'), 1800)
    })
  })
  el.done.addEventListener('click', () => el.printer.close())
  el.again.addEventListener('click', () => {
    el.printer.close()
    setTimeout(spin, 120)
  })
  el.printer.addEventListener('click', (e) => {
    if (e.target === el.printer) el.printer.close()
  })
  el.printer.addEventListener('close', () => {
    highlight = null
    shown = null
    drawWheel()
  })

  // ---------- Banknotes in the air ----------

  let confettiRaf = 0
  function burst() {
    if (reduceMotion.matches) return
    const cv = el.confetti
    const dpr = Math.min(1.5, window.devicePixelRatio || 1)
    const W = window.innerWidth
    const H = window.innerHeight
    cv.width = Math.round(W * dpr)
    cv.height = Math.round(H * dpr)
    cv.hidden = false
    const ctx = cv.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const box = el.wheel.getBoundingClientRect()
    const ox = box.left + box.width / 2
    const oy = box.top + box.height * 0.06
    const inks = PALETTE.slice(0, 5)
    const parts = []
    for (let i = 0; i < 80; i++) {
      const ang = -Math.PI / 2 + (random() - 0.5) * 2.3
      const v = 7 + random() * 9
      const coin = random() < 0.3
      parts.push({
        x: ox,
        y: oy,
        vx: Math.cos(ang) * v,
        vy: Math.sin(ang) * v,
        r: random() * TAU,
        vr: (random() - 0.5) * 0.3,
        f: random() * TAU,
        vf: 0.08 + random() * 0.15,
        coin,
        c: coin ? FOIL : inks[randInt(inks.length)],
        s: coin ? 5 + random() * 3 : 9 + random() * 5,
      })
    }
    cancelAnimationFrame(confettiRaf)
    const t0 = performance.now()
    let last = t0
    const frame = (now) => {
      const k = Math.min(3, (now - last) / 16.67)
      last = now
      ctx.clearRect(0, 0, W, H)
      let alive = 0
      const drag = Math.pow(0.985, k)
      for (const p of parts) {
        p.vy += 0.32 * k
        p.vx *= drag
        p.vy *= drag
        p.x += p.vx * k
        p.y += p.vy * k
        p.r += p.vr * k
        p.f += p.vf * k
        if (p.y > H + 30) continue
        alive++
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.scale(1, Math.cos(p.f))
        if (p.coin) {
          ctx.beginPath()
          ctx.arc(0, 0, p.s, 0, TAU)
          ctx.fillStyle = p.c
          ctx.fill()
          ctx.lineWidth = 1.2
          ctx.strokeStyle = '#7a5f25'
          ctx.stroke()
        } else {
          const w = p.s * 2
          const h = p.s
          ctx.fillStyle = p.c
          ctx.fillRect(-w / 2, -h / 2, w, h)
          ctx.fillStyle = 'rgba(234, 238, 226, 0.55)'
          ctx.fillRect(-w / 2 + w * 0.1, -h / 2 + h * 0.2, w * 0.28, h * 0.6)
          ctx.beginPath()
          ctx.arc(w * 0.22, 0, h * 0.24, 0, TAU)
          ctx.fill()
        }
        ctx.restore()
      }
      if (alive && now - t0 < 4000) confettiRaf = requestAnimationFrame(frame)
      else {
        ctx.clearRect(0, 0, W, H)
        cv.hidden = true
      }
    }
    confettiRaf = requestAnimationFrame(frame)
  }

  // ---------- The rate board ----------

  const rowRefs = new Map()

  function paintRate(it, dir) {
    const ref = rowRefs.get(it.id)
    if (!ref) return
    const cls = 'rate-num' + (dir && it.on ? ` ${dir}` : '')
    ref.buy.className = cls
    ref.sell.className = cls
    ref.buy.textContent = it.on ? (it.rate * (1 - SPREAD)).toFixed(3) : '-.---'
    ref.sell.textContent = it.on ? (it.rate * (1 + SPREAD)).toFixed(3) : '-.---'
  }

  function renderBoard() {
    const list = active()
    const cols = colours(list)
    const colourOf = new Map(list.map((it, i) => [it.id, cols[i]]))
    const held = new Map()
    for (const h of state.history) held.set(h.id, (held.get(h.id) || 0) + 1)

    rowRefs.clear()
    const rows = state.items.map((it) => {
      const li = make('li', it.on ? 'rate' : 'rate is-off')
      li.dataset.id = it.id
      const swatch = make('span', 'rate-swatch')
      swatch.style.background = colourOf.get(it.id) || '#3a3d38'
      const cur = make('span', 'rate-cur')
      const name = make('span', 'rate-name', it.name)
      name.title = it.name
      cur.append(make('span', 'rate-code', it.code), name)
      const buy = make('span', 'rate-num')
      const sell = make('span', 'rate-num')
      const lamp = make('button', 'rate-btn rate-lamp')
      lamp.type = 'button'
      lamp.dataset.action = 'toggle'
      lamp.setAttribute('aria-pressed', String(it.on))
      lamp.setAttribute('aria-label', `${it.name} is on the wheel`)
      lamp.title = it.on ? 'On the wheel. Click to take off' : 'Off the wheel. Click to put back on'
      const del = make('button', 'rate-btn', '×')
      del.type = 'button'
      del.dataset.action = 'remove'
      del.setAttribute('aria-label', `Remove ${it.name}`)
      del.title = 'Remove'
      const actions = make('span', 'rate-actions')
      actions.append(lamp, del)
      li.append(swatch, cur, buy, sell, make('span', 'rate-held', String(held.get(it.id) || 0)), actions)
      rowRefs.set(it.id, { li, buy, sell })
      return li
    })
    el.rates.replaceChildren(...rows)
    for (const it of state.items) paintRate(it, null)

    const off = state.items.length - list.length
    el.boardEmpty.hidden = list.length > 0
    el.count.textContent = `${list.length} on the wheel${off ? `, ${off} off` : ''}`
    const full = state.items.length >= MAX_ITEMS
    el.addName.disabled = full
    el.addName.placeholder = full ? `The board is full (${MAX_ITEMS})` : 'Add a name or anything else'
  }

  // Rates drift while the page is open. Only text changes, so this is cheap.
  setInterval(() => {
    if (document.hidden) return
    for (const it of state.items) {
      if (!it.on || random() < 0.45) continue
      const change = (random() - 0.5) * 0.012
      it.rate = Math.min(9.99, Math.max(0.2, it.rate * (1 + change)))
      paintRate(it, change >= 0 ? 'up' : 'down')
    }
  }, 1600)

  function itemsChanged() {
    save()
    renderBoard()
    drawWheel()
  }

  el.rates.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]')
    if (!btn || spinning) return
    const id = btn.closest('li').dataset.id
    const it = state.items.find((x) => x.id === id)
    if (!it) return
    if (btn.dataset.action === 'toggle') {
      it.on = !it.on
      itemsChanged()
      rowRefs.get(id)?.li.querySelector('.rate-lamp').focus()
    } else {
      const i = state.items.indexOf(it)
      state.items.splice(i, 1)
      itemsChanged()
      const next = state.items[i] || state.items[i - 1]
      if (next) rowRefs.get(next.id)?.li.querySelector('[data-action="remove"]').focus()
      else el.addName.focus()
      el.live.textContent = `${it.name} removed.`
    }
  })

  el.add.addEventListener('submit', (e) => {
    e.preventDefault()
    if (spinning) return
    const name = el.addName.value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
    if (!name || state.items.length >= MAX_ITEMS) return
    state.items.push(makeItem(name, new Set(state.items.map((it) => it.code))))
    el.addName.value = ''
    itemsChanged()
    el.live.textContent = `${name} added to the wheel.`
  })

  el.reset.addEventListener('click', () => {
    if (spinning) return
    state.items = defaultItems()
    itemsChanged()
  })

  // ---------- Receipts and clocks ----------

  function renderStubs() {
    const stubs = state.history.slice(0, SHOWN_STUBS).map((r) => {
      const li = make('li', 'stub')
      const top = make('span', 'stub-top')
      top.append(make('span', null, serialShort(r.serial)), make('span', null, shortStamp(r.time)))
      li.append(top, make('span', 'stub-who', r.name), make('span', 'stub-what', r.ticket))
      return li
    })
    el.stubs.replaceChildren(...stubs)
    el.spikeEmpty.hidden = state.history.length > 0
    el.clear.hidden = state.history.length === 0
  }

  el.clear.addEventListener('click', () => {
    state.history = []
    save()
    renderStubs()
    renderBoard()
  })

  function renderSerials() {
    for (const s of document.querySelectorAll('[data-serial]')) s.textContent = serialLong(state.serial)
  }

  const ZONES = [
    ['LDN', 'Europe/London'],
    ['NYC', 'America/New_York'],
    ['TYO', 'Asia/Tokyo'],
  ].map(([label, timeZone]) => [label, new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone })])
  function renderClocks() {
    const now = new Date()
    el.clocks.replaceChildren(
      ...ZONES.map(([label, fmt]) => {
        const s = make('span', null, `${label} `)
        s.append(make('b', null, fmt.format(now)))
        return s
      }),
    )
  }
  setInterval(renderClocks, 15000)

  // ---------- The slip and the keyboard ----------

  el.slip.addEventListener('submit', (e) => {
    e.preventDefault()
    spin()
  })
  el.coin.addEventListener('click', spin)
  el.ticket.addEventListener('input', () => {
    state.ticket = el.ticket.value
    save()
  })
  el.ticket.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      spin()
    }
  })
  el.random.addEventListener('click', () => setTicket(pickTicket()))
  el.takeOff.addEventListener('change', () => {
    state.takeOff = el.takeOff.checked
    save()
  })
  el.sound.addEventListener('click', () => {
    state.muted = !state.muted
    paintSound()
    save()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.target.closest('input, textarea, button, select, a, dialog, [contenteditable]')) return
    e.preventDefault()
    spin()
  })

  // ---------- Start ----------

  el.ticket.value = state.ticket
  el.takeOff.checked = state.takeOff
  paintSound()
  setRot(rot)
  renderBoard()
  renderStubs()
  renderSerials()
  renderClocks()
  drawWheel()
  drawUnderprint()
  // Canvas text only uses Cinzel once the font has arrived.
  if (document.fonts) document.fonts.load(`700 20px Cinzel`).then(() => drawWheel(), () => {})
})()
