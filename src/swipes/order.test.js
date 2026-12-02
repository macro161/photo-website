import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shuffled, createOrder } from './order.js'

/** Small seeded generator so failures are reproducible. */
function rng(seed) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 2 ** 32
  }
}

const items = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }))

test('shuffled keeps the same elements and leaves the input alone', () => {
  const input = [...items]
  const out = shuffled(input, rng(7))
  assert.deepEqual(input, items)
  assert.deepEqual(out.map((p) => p.id).sort(), ['a', 'b', 'c', 'd', 'e'])
})

test('createOrder: first round skips the start photo, then every photo once per round, no repeat at the seam', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const order = createOrder(items, 'a', rng(seed))
    const first = Array.from({ length: 4 }, () => order.next().id)
    assert.deepEqual([...first].sort(), ['b', 'c', 'd', 'e'], `seed ${seed}`)
    const second = Array.from({ length: 5 }, () => order.next().id)
    assert.deepEqual([...second].sort(), ['a', 'b', 'c', 'd', 'e'], `seed ${seed}`)
    assert.notEqual(second[0], first[3], `seed ${seed}: repeat at the seam`)
    const third = order.next().id
    assert.notEqual(third, second[4], `seed ${seed}: repeat at the second seam`)
  }
})

test('createOrder with an unknown start id still covers everything', () => {
  const order = createOrder(items, 'zzz', rng(3))
  const round = Array.from({ length: 5 }, () => order.next().id)
  assert.deepEqual(round.sort(), ['a', 'b', 'c', 'd', 'e'])
})

test('createOrder with a single photo keeps returning it', () => {
  const order = createOrder([{ id: 'x' }], 'x', rng(1))
  assert.equal(order.next().id, 'x')
  assert.equal(order.next().id, 'x')
})
