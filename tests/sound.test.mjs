import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createEngine } from '../src/engine.ts'
import { soundtrack } from '../src/effects.ts'
import { compareThrows, defaults } from '../src/synchrony.ts'

const wasm = readFileSync(new URL('../src/flight.wasm', import.meta.url))
const engine = createEngine((await WebAssembly.instantiate(wasm)).instance)
const effect = (name,speed,turns,duration) => engine.sound(name,speed,turns * 2 * Math.PI,duration,39911)
const rms = data => Math.sqrt(data.reduce((sum,value) => sum + value*value,0) / data.length)

test('air and impact contain finite, unclipped sound at the speed limits', () => {
  for (const speed of [8,18]) for (const name of ['air','wood']) for (const turns of [.5,1,1.35]) {
    const samples = effect(name,speed,turns,name==='wood' ? .65 : 3)
    assert.ok(samples.every(x => Math.abs(x) < 1))
    assert.ok(rms(samples) > .01)
    assert.ok(Math.abs(samples[0]) < .001)
    assert.ok(Math.abs(samples.at(-1)) < .001)
  }
})

test('the spin changes the rush of air and a wood impact has a short attack and a fading tail', () => {
  const a = effect('air',10,1,3), b = effect('air',10,.5,3)
  assert.ok(rms(a.map((x,i) => x - b[i])) > .01)
  assert.ok(rms(a.subarray(0,1000)) < rms(a.subarray(32000,43000)) * .1)
  const hit = effect('wood',12,1,.65)
  assert.ok(rms(hit.subarray(0,1100)) > rms(hit.subarray(-1100)) * 10)
})

test('cloth and footfall have distinct attacks, clean starts and decaying tails', () => {
  const plant = effect('plant',10,1,.33)
  const cloth = effect('sleeve',10,1,1.12)
  for (const clip of [plant,cloth]) {
    assert.ok(clip.every(x => Number.isFinite(x) && Math.abs(x)<1))
    assert.ok(Math.abs(clip[0]) < .001)
    assert.ok(rms(clip.subarray(-100)) < .002)
  }
  assert.ok(rms(plant.subarray(0,800)) > rms(plant.subarray(-800))*10)
  assert.ok(rms(cloth.subarray(0,800)) < rms(cloth.subarray(14200,19000))*.1)
})

test('each board sounds on first contact in its own stereo position at every playback speed', () => {
  const sequence = compareThrows(engine,defaults(),'time')
  for (const rate of [.1,.2,.5,1]) {
    const {left,right,release} = soundtrack(engine,sequence,rate)
    assert.equal(release,sequence.lead/rate)
    for (const [lane,trial] of sequence.trials.entries()) {
      const pos = Math.round((release+trial.end.duration/rate)*engine.audioRate)
      const attack = [left,right].map(channel=>{
        const during = rms(channel.subarray(pos,pos+256))
        assert.ok(during>.10 && during > 3*rms(channel.subarray(pos-256,pos)))
        return during
      })
      const ratio = attack[0]/attack[1]
      if (lane===0) assert.ok(ratio>1.3)
      if (lane===1) assert.ok(Math.abs(1-ratio)<.08)
      if (lane===2) assert.ok(ratio<.76)
    }
  }
})

test('matching distance retimes every impact and simultaneous hits keep headroom', () => {
  const sequence = compareThrows(engine,defaults(),'distance')
  const rate = .2
  const {left,right,release} = soundtrack(engine,sequence,rate)
  const impact = Math.round((release+sequence.span/rate)*engine.audioRate)
  for (const channel of [left,right]) {
    assert.ok(channel.every(x=>Math.abs(x)<=.84))
    assert.ok(rms(channel.subarray(impact-2400,impact-240))<.01)
    assert.ok(rms(channel.subarray(impact,impact+240))>.1)
    assert.ok(rms(channel.subarray(impact+2000,impact+3300))>.001)
    assert.ok(rms(channel.subarray(-480))<.0001)
  }
  const replay = soundtrack(engine,sequence,rate)
  assert.deepEqual(left,replay.left)
  assert.deepEqual(right,replay.right)
})
