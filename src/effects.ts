import type { Effect, Engine } from './engine.ts'
import type { Comparison } from './synchrony.ts'

// The same sample clock and mix serve Web Audio and the film export.
export function soundtrack(engine: Engine, sequence: Comparison, rate: number, seed = 7710) {
  const release = sequence.lead/rate
  const hz = engine.audioRate
  const count = Math.ceil((sequence.duration/rate+.72)*hz)
  const left = new Float32Array(count)
  const right = new Float32Array(count)
  for (const [lane,trial] of sequence.trials.entries()) {
    const {shot,end} = trial
    const drive = 10/(shot.speed*rate*sequence.pace(trial,true))
    const flight = end.duration/(rate*sequence.pace(trial,false))
    const offset = lane-(sequence.trials.length-1)/2
    const near = offset*.66
    const far = offset*.4
    function add(effect: Effect,start: number,length: number,gain: number,pan: number,to = pan) {
      seed = (seed+0x9e3779b9)>>>0
      const samples = engine.sound(effect,shot.speed,end.totalRotation,length,seed)
      const begin = Math.round((release+start)*hz)
      const slope = (to-pan)/samples.length
      for (let i=0;i<samples.length;i++) {
        const v = samples[i]*gain
        const pos = (1+pan+slope*i)*.5
        left[begin+i] += v*Math.sqrt(1-pos)
        right[begin+i] += v*Math.sqrt(pos)
      }
    }
    const lift = Math.min(.67,.226*drive)
    const whip = Math.min(.56,.173*drive)
    add('sleeve',-.31*drive-.72*lift,lift,.19,near)
    add('plant',-.085*drive,.3,.165,near)
    add('sleeve',-.78*whip,whip,.36,near)
    add('air',0,flight,.52,near,far)
    if (shot.stop.kind==='board') add('wood',flight,.42,1.02,far)
    if (shot.stop.kind==='ground') add('plant',flight,.32,.74,far)
  }
  room(left,right)
  return { left,right,release }
}

// Four short, damped paths return a diffuse tail across both ears.
function room(left: Float32Array,right: Float32Array) {
  const a = new Float32Array(487), b = new Float32Array(619)
  const c = new Float32Array(887), d = new Float32Array(1049)
  let i=0, j=0, k=0, l=0, A=0, B=0, C=0, D=0
  let peak = 0
  for (let t=0;t<left.length;t++) {
    A += .53*(a[i]-A)
    B += .51*(b[j]-B)
    C += .47*(c[k]-C)
    D += .44*(d[l]-D)
    const x=left[t], y=right[t]
    a[i] = x+(A+B+C+D)*.32
    b[j] = y+(A-B+C-D)*.30
    c[k] = y+(A+B-C-D)*.28
    d[l] = x+(A-B-C+D)*.26
    if (++i===a.length) i=0
    if (++j===b.length) j=0
    if (++k===c.length) k=0
    if (++l===d.length) l=0
    left[t]  = x+.136*A-.115*B+.125*C+.102*D
    right[t] = y+.136*B+.115*A+.099*C-.124*D
    peak = Math.max(peak,Math.abs(left[t]),Math.abs(right[t]))
  }
  if (peak>.84) {
    const scale=.84/peak
    for (let t=0;t<left.length;t++) {
      left[t]*=scale
      right[t]*=scale
    }
  }
}
