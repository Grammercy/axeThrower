import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../src/flight.wasm', import.meta.url)))
const w = instance.exports
w.__wasm_call_ctors()
const p = w.blood_alloc(32768 * 8, 16)
const q = w.blood_alloc(32768 * 8, 16)
const matrixPtr = w.blood_alloc(16 * 4, 16)
const len = w.axe(p, 32768)
const model = new Float64Array(w.memory.buffer, p, len)
const corners = []
for (let i = 0; i < model.length; i += 15) corners.push(...model.subarray(i + 3, i + 15))

test('the wireframe has volume, a cutting edge and a handle below the centre of mass', () => {
  const axes = [0, 1, 2].map(j => corners.filter((_, i) => i % 3 === j))
  assert.ok(Math.max(...axes[0]) > .1)
  assert.ok(Math.min(...axes[1]) < -.3)
  assert.ok(Math.max(...axes[2]) > .02 && Math.min(...axes[2]) < -.02)
  assert.ok(corners.every(Number.isFinite))
})

test('labels and GPU projections register to the same subpixel through a full orbit', () => {
  const local = new Float64Array(w.memory.buffer, p, corners.length)
  const screen = new Float64Array(w.memory.buffer, q, corners.length)
  const m = new Float32Array(w.memory.buffer, matrixPtr, 16)
  local.set(corners)
  for (let i = 0; i <= 24; i++) {
    const theta = i * Math.PI / 12
    const transforms = [2, 1.46, 700, 400, 522, theta, .83 * Math.sin(theta), .12, 1.64, 1.58, .12, 2.45, theta * 1.7]
    w.matrix(...transforms, 1440, 800, matrixPtr, 16)
    w.project(...transforms, p, local.length, q, screen.length)
    for (let j = 0; j < local.length; j += 33) {
      const clip = k => m[k] * local[j] + m[4+k] * local[j+1] + m[8+k] * local[j+2] + m[12+k]
      assert.ok(Math.abs((1 + clip(0) / clip(3)) * 720 - screen[j]) < .001)
      assert.ok(Math.abs((1 - clip(1) / clip(3)) * 400 - screen[j+1]) < .001)
    }
  }
})

test('scrubbing backwards reproduces the same tracking camera', () => {
  function shot(i) {
    const phase = i / 120
    w.sample(10, 4, 5, .265, 0, phase, p, 14)
    const height = new Float64Array(w.memory.buffer, p, 14)[3]
    w.track(4, height, phase, q, 5)
    return Array.from(new Float64Array(w.memory.buffer, q, 5))
  }
  const frames = Array.from({length: 121}, (_, i) => shot(i))
  for (let i = 120; i >= 0; i--) assert.deepEqual(shot(i), frames[i])
  for (let i = 1; i <= 120; i++) {
    assert.ok(frames[i][4] > 1.35)
    assert.ok(Math.abs(frames[i][2] - frames[i - 1][2]) < .05)
  }
})
