import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../src/flight.wasm', import.meta.url)))
const wasm = instance.exports
wasm.__wasm_call_ctors?.()
const fields = 14
const pointer = wasm.blood_alloc(8 * fields, 16)

function sample(speed = 10, distance = 4, angle = 5, fixed = 0, phase = 1) {
  wasm.sample(speed, distance, angle, .265, fixed, phase, pointer, fields)
  const [t, duration, x, y, vx, vy, spin, rotation, total, arrivalY, weight, ratio, peakT, peakY]
    = new Float64Array(wasm.memory.buffer, pointer, fields)
  return { t, duration, x, y, vx, vy, spin, rotation, total, arrivalY, weight, ratio, peakT, peakY }
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, received ${actual}`)
}

test('one clockwise turn at the reference geometry, despite different flight times and heights', () => {
  for (const speed of [8, 9.5, 10, 12, 15.5, 18]) {
    const shot = sample(speed)
    near(shot.rotation, 2 * Math.PI)
    near(shot.total, 2 * Math.PI)
    near(shot.duration * speed, 4 / Math.cos(Math.PI / 36))
    near(shot.x, 4)
    near(shot.arrivalY, shot.y)
    near(shot.ratio, shot.spin / shot.vx)
  }
  assert.ok(sample(8).y < sample(18).y)
  near(sample(16).spin, 2 * sample(8).spin)
  near(sample(16).t, sample(8).t / 2)
})

test('fixed spin yields half the rotation at double the speed', () => {
  const a = sample(8, 4, 12, 12)
  const b = sample(16, 4, 12, 12)
  near(b.spin, 12)
  near(a.spin, b.spin)
  near(a.rotation, 2 * b.rotation)
  near(b.total, 12 * b.t)
})

test('angle and distance matter even when spin scales with speed', () => {
  near(sample(10, 2).total, Math.PI)
  near(sample(10, 5).total, 2.5 * Math.PI)
  assert.ok(sample(10, 4, 20).total > sample(10, 4, 12).total)
  assert.ok(sample(10, 4, 8).total < sample(10, 4, 12).total)
})

test('scrubbing returns ballistic position and conserves mechanical energy over the slider range', () => {
  for (const speed of [8, 10, 18]) for (const angle of [8, 12, 20]) for (const distance of [2, 4, 5]) {
    const release = sample(speed, distance, angle, 0, 0)
    near(release.x, 0)
    near(release.y, 1.98)
    near(release.weight, 7.848)
    near(release.rotation, 0)
    for (let i = 0; i <= 20; i++) {
      const state = sample(speed, distance, angle, 0, i / 20)
      near(state.rotation, state.total * i / 20)
      near(state.x, distance * i / 20)
      near(state.ratio, state.spin / state.vx)
      near(state.ratio * state.x, state.rotation)
      near(state.vx, release.vx)
      near(state.vy, release.vy - 9.81 * state.t)
      near(state.vx ** 2 + state.vy ** 2 + 2 * 9.81 * (state.y - 1.98), speed ** 2)
      assert.ok(state.y > 0 && state.peakY >= state.y - 1e-9)
    }
    const apex = sample(speed, distance, angle, 0, release.peakT / release.duration)
    near(apex.y, release.peakY)
    near(apex.peakT, Math.min(apex.duration, release.vy / 9.81))
  }
})
