/**
 * The order Swipes walks through the photos: every photo once, in random order, then a fresh shuffle.
 * Nothing repeats until everything has been seen, and the seam between two rounds never shows the same
 * photo twice in a row.
 */

/** A shuffled copy (Fisher-Yates). */
export function shuffled(list, rng = Math.random) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Endless order over `all`, starting after the photo `firstId` (already on screen, so left out of round one). */
export function createOrder(all, firstId, rng = Math.random) {
  let queue = shuffled(all.filter((p) => p.id !== firstId), rng)
  let lastId = firstId
  return {
    next() {
      if (!queue.length) {
        queue = shuffled(all, rng)
        if (queue.length > 1 && queue[0].id === lastId) {
          const j = 1 + Math.floor(rng() * (queue.length - 1))
          ;[queue[0], queue[j]] = [queue[j], queue[0]]
        }
      }
      const p = queue.shift()
      if (!p) return null
      lastId = p.id
      return p
    },
  }
}
