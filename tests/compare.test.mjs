import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createEngine } from '../src/engine.ts'
import { defaults, compareThrows } from '../src/synchrony.ts'
import { deg } from '../src/drawing.ts'

const wasm=readFileSync(new URL('../src/flight.wasm',import.meta.url))
const engine=createEngine((await WebAssembly.instantiate(wasm)).instance)
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,`${a} differs from ${b}`)

test('three aimed throws hit with the blade and show nearly one turn at first contact',()=>{
  const {trials}=compareThrows(engine,defaults(),'time')
  assert.deepEqual(trials.map(t=>t.shot.speed),[8,12,16])
  assert.equal(new Set(trials.map(t=>t.color)).size,3)
  assert.ok(trials[0].shot.angle>trials[1].shot.angle)
  assert.ok(trials[1].shot.angle>0 && trials[2].shot.angle<0)
  for (const {shot,end} of trials) {
    const {stop}=shot
    assert.equal(stop.kind,'board')
    near(stop.point[0],stop.board,1e-7)
    assert.ok(Math.hypot(stop.point[1]-stop.center,stop.point[2])<.001)
    assert.ok(stop.point[0]-end.x>.13,'the forward blade edge arrives first')
    near(deg(end.rotation),360,4)
    near(deg(end.radiansPerMetre),90,1.1)
    const arm=engine.stroke(shot,0)
    near(arm.handVx+arm.omega*shot.grip,end.vx)
    near(arm.omega/end.vx,end.radiansPerMetre)
    near(end.elapsed*arm.omega,end.rotation)
  }
  assert.ok(trials[0].end.rotation>trials[2].end.rotation,'aim changes the angle slightly')
})

test('one clock gives distinct wind-ups, simultaneous releases and staggered stops',()=>{
  const seq=compareThrows(engine,defaults(),'time')
  const ready=seq.sample(-seq.lead)
  for(const t of ready) near(t.time,-t.lead)
  const before=seq.sample(-.275)
  assert.equal(new Set(before.map(t=>t.stroke.turn)).size,3)
  for(const t of seq.sample(0)) {
    near(t.frame.x,0)
    near(t.stroke.turn,0)
    near(t.stroke.axeX,t.frame.x)
    near(t.stroke.axeY,t.frame.height)
    assert.ok(!t.stopped)
  }
  const impact=seq.trials[2].end.duration
  const [slow,middle,fast]=seq.sample(impact)
  assert.ok(fast.stopped && !middle.stopped && !slow.stopped)
  near(slow.frame.x,2,.05)
  near(deg(slow.frame.rotation),180,3)
  near(fast.frame.x,4,.001)
  near(deg(fast.frame.rotation),360,1)
  near(seq.sample(impact*1.6)[2].time,impact)
  for(const t of seq.sample(seq.span)) assert.ok(t.stopped)
})

test('distance sync matches the swing phase and accounts for each solved horizontal velocity',()=>{
  const seq=compareThrows(engine,defaults(),'distance')
  for (let n=-20;n<20;n++) {
    const clock=n/20*(n<0?seq.lead:4/seq.reference)
    const moments=seq.sample(clock)
    for (const [i,t] of moments.entries()) {
      near(seq.seek(i,t.time),(clock+seq.lead)/seq.duration)
      if (n<0) {
        near(t.time/t.lead,n/20)
        near(t.stroke.twist,moments[0].stroke.twist)
        near(t.stroke.stride,moments[0].stroke.stride)
      } else {
        near(t.frame.x,n/5)
        near(t.time,t.frame.x/t.end.vx)
        near(deg(t.frame.rotation),n*18,4)
      }
    }
  }
  for(const t of seq.sample(seq.span)) assert.ok(t.stopped)
})

test('retiming either way follows the solved hand path or flight and can reverse at any intermediate pose',()=>{
  for(const settings of [defaults(),{...defaults(),speeds:[17,8,9],grip:.18,distance:3.5,spin:{kind:'fixed',rate:19}}]) {
    const a=compareThrows(engine,settings,'time')
    const b=compareThrows(engine,settings,'distance')
    for (const phase of [-1,-.55,-.14,0,.26,.5,.8,1]) {
      const t=phase*(phase<0?a.lead:a.span)
      const u=phase*(phase<0?b.lead:b.span)
      const from=a.sample(t),to=b.sample(u)
      for (let step=0;step<=20;step++) {
        const mix=step/20
        const there=b.sample(u,mix),back=a.sample(t,mix)
        const axis=b.timeline(u,mix)
        near(axis.cursor,a.timeline(t,mix).cursor)
        for (const [i,m] of there.entries()) {
          const local=from[i].time*(1-mix)+to[i].time*mix
          near(m.time,local)
          near(back[i].time,local)
          near(axis.impacts[i],a.timeline(t,mix).impacts[i])
          assert.ok(axis.zero<axis.impacts[i] && axis.impacts[i]<=1+1e-8)
          if (phase<=0) {
            const p=engine.stroke(m.shot,local)
            near(m.stroke.axeX,p.axeX)
            near(m.stroke.turn,p.turn)
            near(m.frame.rotation,0)
          } else {
            near(m.frame.x,local*m.end.vx)
            near(m.frame.rotation,local*m.end.omega)
            const initial=engine.sample(m.shot,0)
            near(m.frame.height,initial.height+initial.vy*local-.5*9.81*local*local)
          }
        }
      }
    }
  }
})

test('user-edited speeds can change order or coincide, and fixed spin breaks the near equality',()=>{
  const s=defaults()
  const base=compareThrows(engine,s,'time')
  s.speeds=[16,8,16]
  const seq=compareThrows(engine,s,'time')
  assert.equal(seq.trials[0].color,base.trials[2].color)
  assert.equal(seq.trials[1].color,base.trials[0].color)
  assert.equal(seq.trials[2].color,seq.trials[0].color)
  assert.equal(seq.lead,seq.trials[1].lead)
  assert.equal(seq.span,seq.trials[1].end.duration)
  const locked=compareThrows(engine,{...s,spin:{kind:'fixed',rate:base.trials[1].end.omega}},'distance')
  const [a,b,c]=locked.sample(2/locked.reference)
  near(a.frame.rotation,c.frame.rotation)
  near(a.frame.omega,b.frame.omega)
  near(a.frame.x,b.frame.x)
  assert.ok(b.frame.rotation>1.9*a.frame.rotation)
})

test('the aimed rig handles downward launches and rejects impossible input',()=>{
  const s=defaults()
  for(let v=8;v<=18;v+=.5) {
    const angle=engine.aim(v,4,s.grip,s.spin)
    const shot=engine.solve({speed:v,distance:4,grip:s.grip,spin:s.spin,angle})
    const end=engine.sample(shot,1)
    assert.equal(shot.stop.kind,'board')
    assert.ok(Math.abs(shot.stop.point[1]-shot.stop.center)<.001)
    if (angle<0) {
      near(end.peakTime,0)
      near(end.peakHeight,engine.sample(shot,0).height)
    }
  }
  assert.throws(()=>engine.aim(0,4,s.grip,s.spin),RangeError)
})
