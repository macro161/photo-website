/**
 * A small WebGL2 globe in the grey style of the Swiss map: the baked shaded relief (public/globe/earth.webp, scripts/bake-globe.mjs)
 * on an orthographic sphere, drawn per pixel on one full-screen triangle, with a faint 15° graticule and a hairline outline.
 * Two looks: 'bg', the quiet backdrop of the home page (turned by the page scroll), and 'front', the interactive globe of the
 * "Places I've been" page (drag to turn, wheel or pinch to zoom, hover and click a visited country).
 * project() places HTML pins on the sphere and pick() tells which visited country is under a point (public/globe/countries.bin).
 * No dependencies, no requests beyond the two baked files.
 */

const D2R = Math.PI / 180

const VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`

const FS = `#version 300 es
precision highp float;
uniform sampler2D uEarth;
uniform sampler2D uIds;
uniform vec2 uCenter;
uniform float uRadius;
uniform mat3 uInv;
uniform vec3 uLight;
uniform float uCalm;
uniform float uHover;
uniform vec4 uIdBox;
uniform vec2 uIdSize;
out vec4 o;
const float PI = 3.141592653589793;
float idIs(vec2 uv, float id) {
  return abs(texture(uIds, uv).r * 255.0 - id) < 0.5 ? 1.0 : 0.0;
}
void main() {
  vec2 p = (gl_FragCoord.xy - uCenter) / uRadius;
  float r = length(p);
  float px = 1.0 / uRadius;
  float ring = 1.0 - smoothstep(0.0, 1.2 * px, abs(r - 1.0));
  if (r > 1.0 + 2.0 * px) { o = vec4(0.0); return; }
  float inside = 1.0 - smoothstep(1.0 - px, 1.0 + px * 0.5, r);
  vec3 nv = vec3(p, sqrt(max(0.0, 1.0 - min(r * r, 1.0))));
  vec3 nw = uInv * nv;
  float lat = asin(clamp(nw.y, -1.0, 1.0));
  float lng = atan(nw.x, nw.z);
  vec2 uv = vec2(lng / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  // Texture derivatives that do not jump at the antimeridian.
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
  float g = textureGrad(uEarth, uv, dx, dy).r;
  // The hovered country, a shade darker (soft edge from four nearest samples of the country map).
  if (uHover > 0.5) {
    vec2 q = vec2((degrees(lng) - uIdBox.x) / (uIdBox.z - uIdBox.x), (uIdBox.w - degrees(lat)) / (uIdBox.w - uIdBox.y));
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
      vec2 h = 0.5 / uIdSize;
      float m = (idIs(q + vec2(-h.x, -h.y), uHover) + idIs(q + vec2(h.x, -h.y), uHover) + idIs(q + vec2(-h.x, h.y), uHover) + idIs(q + h, uHover)) * 0.25;
      g *= 1.0 - m * 0.14;
    }
  }
  // Graticule every 15 degrees; meridians stop short of the poles.
  float lngW = min(fwidth(lng), fwidth(atan(-nw.x, -nw.z)));
  vec2 deg = vec2(degrees(lng), degrees(lat)) / 15.0;
  vec2 fw = max(vec2(degrees(lngW), degrees(fwidth(lat))) / 15.0, vec2(1e-5));
  vec2 d = abs(fract(deg - 0.5) - 0.5) / fw;
  float mer = (1.0 - smoothstep(0.4, 1.2, d.x)) * (1.0 - smoothstep(70.0, 80.0, abs(degrees(lat))));
  float par = 1.0 - smoothstep(0.4, 1.2, d.y);
  g -= max(mer, par) * 0.045;
  // Soft light on the sphere, brighter towards the limb like haze.
  float lam = max(dot(nv, uLight), 0.0);
  g *= mix(0.93, 1.015, lam);
  g = mix(g, 1.0, smoothstep(0.55, 1.0, r) * (0.22 + uCalm * 0.2));
  g = mix(g, 1.0, uCalm * 0.3);
  g = clamp(g, 0.0, 1.0);
  float line = mix(0.62, 0.8, uCalm);
  float a = max(inside, ring * (0.55 - uCalm * 0.2));
  float c = mix(line, g, inside * (1.0 - ring * 0.6));
  o = vec4(vec3(c) * a, a);
}`

function program(gl) {
  const mk = (type, src) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  const p = gl.createProgram()
  gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
  const u = {}
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name) }
  return { p, u }
}

let dataPromise = null
/** Fetches the relief texture and the country map once per page load (both pages share them). */
export function loadEarth(earthUrl, idsUrl) {
  if (!dataPromise) {
    dataPromise = Promise.all([
      fetch(earthUrl).then((r) => { if (!r.ok) throw new Error(`${earthUrl}: ${r.status}`); return r.blob() }).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })),
      fetch(idsUrl).then((r) => { if (!r.ok) throw new Error(`${idsUrl}: ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }),
    ]).then(([bitmap, ids]) => ({ bitmap, ids: new Uint8Array(ids) }))
    dataPromise.catch(() => { dataPromise = null })
  }
  return dataPromise
}

/** Unit vector of a lat/lng: x east at lng 90, y north, z towards lng 0 on the equator. */
const vec = (lat, lng) => {
  const a = lat * D2R, b = lng * D2R
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)]
}
/** Rows of the world-to-view rotation that brings (lat, lng) to the centre of the disc, north up. */
const rotation = (lat, lng) => {
  const sa = Math.sin(lat * D2R), ca = Math.cos(lat * D2R), sb = Math.sin(lng * D2R), cb = Math.cos(lng * D2R)
  return [[cb, 0, -sb], [-sa * sb, ca, -sa * cb], [ca * sb, sa, ca * cb]]
}

/**
 * @param canvas target canvas (sized by CSS)
 * @param meta   src/globe/meta.json
 * @param data   { bitmap, ids } from loadEarth
 * @param opts   { onHover(id), onPick(id) } ids are 1 + the country's index in meta.countries, 0 for none
 */
export async function createGlobe(canvas, meta, data, opts = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true })
  if (!gl) throw new Error('WebGL2 unavailable')
  let bitmap = data.bitmap
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  if (bitmap.width > max) bitmap = await createImageBitmap(bitmap, { resizeWidth: max, resizeHeight: max / 2, resizeQuality: 'high' })
  const prog = program(gl)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const vb = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, vb)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog.p, 'aPos')
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  gl.bindVertexArray(null)

  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  const earth = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, earth)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, bitmap)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const idm = meta.idmap
  const idTex = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, idTex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, idm.width, idm.height, 0, gl.RED, gl.UNSIGNED_BYTE, data.ids)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

  /* ----- camera: the lat/lng at the centre of the disc and a zoom; the radius follows the canvas size ----- */
  const HOME = { lat: 47.5, lng: 12 }
  const state = { w: 1, h: 1, dpr: 1 }
  const cam = { lat: HOME.lat, lng: HOME.lng, zoom: 1, calm: 1 }
  const goal = { ...cam }
  let look = 'bg', scroll = 0, hover = 0, dprCap = 1.25, reduced = false, rate = 8
  let dirty = true, raf = 0, last = 0, disposed = false, frames = 0
  const listeners = new Set()
  const light = (() => { const v = [-0.45, 0.55, 0.7], l = Math.hypot(...v); return v.map((x) => x / l) })()

  /** Disc radius (CSS px) at zoom 1, and its centre. The backdrop is large, with Europe near the middle of the screen. */
  const base = () => look === 'bg' ? Math.min(state.h * 0.8, state.w * 0.98) : Math.min(state.h * 1.2, state.w * 1.25)
  const radius = () => base() * cam.zoom
  const center = () => [state.w / 2, look === 'bg' ? state.h * 0.56 : state.h / 2]
  const minZoom = () => (look === 'bg' ? 1 : (0.44 * Math.min(state.w, state.h)) / base())
  const MAX_ZOOM = 3.5

  const pose = () => look === 'bg'
    ? { lat: HOME.lat + 1 - scroll * 13, lng: HOME.lng + 2 - scroll * 12, zoom: 1, calm: 1 }
    : { lat: HOME.lat, lng: HOME.lng, zoom: 1, calm: 0 }

  const resize = () => {
    const dpr = Math.min(dprCap, window.devicePixelRatio || 1)
    const cw = canvas.clientWidth, ch = canvas.clientHeight
    const w = Math.max(1, Math.round(cw * dpr)), h = Math.max(1, Math.round(ch * dpr))
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; dirty = true }
    state.w = Math.max(1, cw); state.h = Math.max(1, ch); state.dpr = w / Math.max(1, cw)
  }

  const draw = () => {
    resize()
    const rot = rotation(cam.lat, cam.lng)
    const R = radius(), [cx, cy] = center(), s = state.dpr
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(prog.p)
    gl.uniform1i(prog.u.uEarth, 0)
    gl.uniform1i(prog.u.uIds, 1)
    gl.uniform2f(prog.u.uCenter, cx * s, canvas.height - cy * s)
    gl.uniform1f(prog.u.uRadius, R * s)
    gl.uniformMatrix3fv(prog.u.uInv, false, new Float32Array([...rot[0], ...rot[1], ...rot[2]]))
    gl.uniform3fv(prog.u.uLight, light)
    gl.uniform1f(prog.u.uCalm, cam.calm)
    gl.uniform1f(prog.u.uHover, hover)
    gl.uniform4f(prog.u.uIdBox, idm.west, idm.south, idm.east, idm.north)
    gl.uniform2f(prog.u.uIdSize, idm.width, idm.height)
    gl.bindVertexArray(vao)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    frames++
  }

  /** Screen position (CSS px in the canvas) of a lat/lng, and how squarely it faces the viewer (z: 1 at the centre, < 0 behind). */
  const project = (lat, lng) => {
    const rot = rotation(cam.lat, cam.lng), v = vec(lat, lng)
    const x = rot[0][0] * v[0] + rot[0][1] * v[1] + rot[0][2] * v[2]
    const y = rot[1][0] * v[0] + rot[1][1] * v[1] + rot[1][2] * v[2]
    const z = rot[2][0] * v[0] + rot[2][1] * v[1] + rot[2][2] * v[2]
    const R = radius(), [cx, cy] = center()
    return { x: cx + x * R, y: cy - y * R, z, visible: z > 0.02 }
  }
  /** The lat/lng under a point (CSS px in the canvas), or null off the globe. */
  const unproject = (px, py) => {
    const R = radius(), [cx, cy] = center()
    const x = (px - cx) / R, y = -(py - cy) / R, r2 = x * x + y * y
    if (r2 > 1) return null
    const rot = rotation(cam.lat, cam.lng), v = [x, y, Math.sqrt(1 - r2)]
    const w = [0, 1, 2].map((i) => rot[0][i] * v[0] + rot[1][i] * v[1] + rot[2][i] * v[2])
    return { lat: Math.asin(Math.max(-1, Math.min(1, w[1]))) / D2R, lng: Math.atan2(w[0], w[2]) / D2R }
  }
  /** The visited country under a point: 1 + its index in meta.countries, or 0. */
  const pick = (px, py) => {
    const ll = unproject(px, py)
    if (!ll) return 0
    const i = Math.floor(((ll.lng - idm.west) / (idm.east - idm.west)) * idm.width)
    const j = Math.floor(((idm.north - ll.lat) / (idm.north - idm.south)) * idm.height)
    return i >= 0 && j >= 0 && i < idm.width && j < idm.height ? data.ids[j * idm.width + i] : 0
  }

  const tick = (now) => {
    raf = 0
    if (disposed) return
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    const k = reduced ? 1 : 1 - Math.exp(-dt * rate)
    let moving = false
    const ease = (key, eps) => {
      const d = goal[key] - cam[key]
      if (Math.abs(d) > eps) { cam[key] += d * k; moving = true } else cam[key] = goal[key]
    }
    ease('lat', 0.005); ease('lng', 0.005); ease('zoom', 0.0005); ease('calm', 0.003)
    if (!moving) rate = 8
    if (moving) dirty = true
    if (dirty) { dirty = false; draw(); listeners.forEach((fn) => fn(api)) }
    if (moving) schedule()
  }
  const schedule = () => { if (!raf && !disposed) raf = requestAnimationFrame(tick) }
  const wake = () => { dirty = true; schedule() }
  const retarget = (snap) => {
    Object.assign(goal, pose())
    if (snap) Object.assign(cam, goal)
    wake()
  }

  /* ----- input (front look only) ----- */
  const pointers = new Map()
  let drag = null
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const setHover = (id) => { if (id !== hover) { hover = id; wake(); opts.onHover?.(id) } }
  const zoomBy = (f) => {
    goal.zoom = cam.zoom = Math.max(minZoom(), Math.min(MAX_ZOOM, cam.zoom * f))
    wake()
  }
  const onDown = (e) => {
    if (look !== 'front') return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, local(e))
    drag = { moved: 0, id: e.pointerId, touch: e.pointerType === 'touch' }
  }
  const onMove = (e) => {
    if (look !== 'front') return
    const [x, y] = local(e)
    const p = pointers.get(e.pointerId)
    if (!p) {
      if (e.pointerType === 'mouse') setHover(pick(x, y))
      return
    }
    const dx = x - p[0], dy = y - p[1]
    if (pointers.size === 1) {
      const R = radius()
      goal.lng = cam.lng = cam.lng - (dx / R / Math.max(0.25, Math.cos(cam.lat * D2R))) / D2R
      goal.lat = cam.lat = Math.max(-80, Math.min(80, cam.lat + dy / R / D2R))
      if (drag) drag.moved += Math.abs(dx) + Math.abs(dy)
    } else if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)[1]
      const before = Math.hypot(p[0] - other[0], p[1] - other[1]), after = Math.hypot(x - other[0], y - other[1])
      if (before > 0 && after > 0) zoomBy(after / before)
      if (drag) drag.moved += 100
    }
    p[0] = x; p[1] = y
    wake()
  }
  const onUp = (e) => {
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    if (drag && drag.id === e.pointerId && drag.moved < 6 && e.type === 'pointerup') {
      const [x, y] = local(e)
      const id = pick(x, y)
      if (!drag.touch) setHover(id)
      opts.onPick?.(id, drag.touch)
    }
    if (!pointers.size) drag = null
  }
  const onLeave = (e) => { if (e.pointerType === 'mouse' && !pointers.size) setHover(0) }
  const onWheel = (e) => { if (look !== 'front') return; e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015)) }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('pointerleave', onLeave)
  // The wheel is taken from the canvas's container, so it zooms over the HTML pins too.
  const wheelEl = canvas.parentElement || canvas
  wheelEl.addEventListener('wheel', onWheel, { passive: false })
  const ro = new ResizeObserver(() => { resize(); cam.zoom = goal.zoom = Math.max(minZoom(), cam.zoom); wake() })
  ro.observe(canvas)
  const onLost = (e) => e.preventDefault()
  canvas.addEventListener('webglcontextlost', onLost)

  const api = {
    meta,
    project,
    pick,
    /** 'bg' = the backdrop of the home page; 'front' = the interactive globe. */
    setLook(l, snap = false) {
      look = l
      dprCap = l === 'bg' ? 1.25 : 2
      resize()
      retarget(snap)
    },
    get look() { return look },
    /** The first appearance: the globe turns in from the east (not for reduced motion). */
    intro() {
      if (reduced) return
      cam.lng = goal.lng + 38; cam.lat = goal.lat - 4; cam.zoom = goal.zoom * 0.94
      rate = 2.6
      wake()
    },
    /** Page scroll progress 0..1 in the backdrop: the globe turns a little. */
    setScroll(p, snap = false) { scroll = p; if (look === 'bg') retarget(snap) },
    /** Highlight a country (1 + index, 0 for none), e.g. from a list or a pin. */
    highlight(id) { if (id !== hover) { hover = id; wake() } },
    /** Turn the globe to put a lat/lng in the middle. */
    flyTo(lat, lng) { goal.lat = lat; goal.lng = cam.lng + ((((lng - cam.lng) % 360) + 540) % 360) - 180; wake() },
    resetView() {
      goal.lng = cam.lng + ((((HOME.lng - cam.lng) % 360) + 540) % 360) - 180
      goal.lat = HOME.lat
      goal.zoom = 1
      wake()
    },
    setReducedMotion(r) { reduced = r },
    redraw: wake,
    onFrame(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    get frames() { return frames },
    get zoom() { return cam.zoom },
    dispose() {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('pointerleave', onLeave); wheelEl.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('webglcontextlost', onLost)
      gl.deleteTexture(earth); gl.deleteTexture(idTex); gl.deleteBuffer(vb); gl.deleteVertexArray(vao); gl.deleteProgram(prog.p)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
  resize()
  return api
}
