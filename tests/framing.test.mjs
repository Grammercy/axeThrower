import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createEngine, origin } from '../src/engine.ts'
import { compareThrows, defaults } from '../src/synchrony.ts'
import { overview, tracking, windUp, laneWidth, laneZ } from '../src/course.ts'

const { instance } = await WebAssembly.instantiate(readFileSync(new URL('../src/flight.wasm',import.meta.url)))
const engine = createEngine(instance)
const vertices = []
for (let i=0; i<engine.mesh.length; i+=15) vertices.push(...engine.mesh.subarray(i+3,i+15))
const views = [[320,690],[744,932],[790,518],[1280,720],[2400,900]]

test('the tracking lens keeps the entire turning blade and handle inside the viewport',()=>{
  for (const [speed,distance,grip,angle,fixed] of [
    [10,4,.265,5,0], [16,4,.265,-1.606,0], [18,2,.3,-14,0], [8,5,.15,0,0], [18,5,.15,0,34],
    [18,5,.30,20,12.5], [8,2,.30,0,34], [8,4,.15,20,0],
  ]) {
    const shot=engine.solve({speed,distance,grip,angle,spin:fixed?{kind:'fixed',rate:fixed}:{kind:'linked'}})
    const duration=engine.sample(shot,1).duration
    for(let i=-20;i<=60;i++) {
      const time=i<0?i/20*windUp(shot):i/60*duration
      const f=engine.sample(shot,Math.max(0,i/60)), p=engine.stroke(shot,time)
      const pose=i<0?{...origin,x:p.axeX,y:p.axeY,clockwise:p.turn}:{...origin,x:f.x,y:f.height,clockwise:f.rotation}
      for(const [w,h] of views) {
        const cam=tracking(w,h,engine,shot,f,time)
        const pixels=engine.project(cam,vertices,pose)
        for(let j=0;j<pixels.length;j+=3) {
          if (!(pixels[j]>w*.04 && pixels[j]<w*.96 && pixels[j+1]>h*.115 && pixels[j+1]<h*.87)) {
            assert.fail(JSON.stringify({speed,distance,grip,angle,fixed,time,w,h,x:pixels[j],y:pixels[j+1]}))
          }
        }
      }
    }
  }
})

test('Overview looks across the throwing line and keeps all three adjoining lanes in view',()=>{
  for (const [w,h] of [...views,[1280,589],[375,339],[1920,812],[390,516],[568,171]]) {
    const width=laneWidth(w,h)
    const lanes=[0,1,2].map(i=>laneZ(i,width))
    for (const distance of [2,4,5]) {
      const seq=compareThrows(engine,{...defaults(),distance},'time')
      const {shot,frame}=seq.sample(0)[1]
      const cam=overview(w,h,engine,seq.trials,'wide')
      for(const x of [-1.56,-.2,shot.stop.board]) {
        const edges=engine.points(cam,lanes.flatMap(z=>[[x,0,z-width/2],[x,0,z+width/2]]))
        for(const i of [1,3]) {
          const a=edges[i],b=edges[i+1]
          assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-8)
        }
        for (const p of edges) assert.ok(p.x>0 && p.x<w && p.y>0 && p.y<h)
      }
      const {board,center,radius}=shot.stop
      const bulls=engine.points(cam,lanes.map(z=>[board,center,z]))
      const sides=engine.points(cam,lanes.flatMap(z=>[[board,center,z-radius],[board+.19,center,z+radius]]))
      for (let i=0;i<3;i++) {
        const bull=bulls[i]
        const [release]=engine.points(cam,[[0,frame.height,lanes[i]]])
        assert.ok(bull.x-release.x>distance*cam.scale*.75,'show the flight from the side')
        if (i>0) {
          assert.ok(sides[2*i].x>sides[2*i-1].x,'the neighbouring targets clear one another')
          assert.ok(bull.y>bulls[i-1].y,'the throwing arm faces the camera')
        }
      }
      for (let step=0;step<=60;step++) {
        const t=seq.duration*step/60-seq.lead
        for(const [lane,m] of seq.sample(t).entries()) {
          const {stroke:p,frame:f}=m
          const pose=m.time<0 ? {x:p.axeX,y:p.axeY,clockwise:p.turn} : {x:f.x,y:f.height,clockwise:f.rotation}
          const pixels=engine.project(cam,vertices,{...pose,z:lanes[lane],size:1})
          for(let j=0;j<pixels.length;j+=3) {
            if (!(pixels[j]>0 && pixels[j]<w && pixels[j+1]>0 && pixels[j+1]<h)) {
              assert.fail(JSON.stringify({distance,lane,t,w,h,x:pixels[j],y:pixels[j+1]}))
            }
          }
        }
      }
    }
  }
})

test('Side is an undistorted orthographic profile, independent of lane depth',()=>{
  for (const [w,h] of views) for (const distance of [2,4,5]) {
    const seq=compareThrows(engine,{...defaults(),distance},'time')
    const view=overview(w,h,engine,seq.trials,'side')
    const width=laneWidth(w,h)
    const [start,end,up,other]=engine.points(view,[[0,1.2,-width],[1,1.2,0],[0,2.2,0],[0,1.2,width]])
    assert.equal(view.perspective,0)
    assert.equal(start.x,other.x)
    assert.equal(start.y,other.y)
    assert.equal(start.y,end.y)
    assert.equal(start.x,up.x)
    assert.ok(Math.abs(end.x-start.x-(start.y-up.y))<1e-8,'one metre on either axis has the same scale')
    for (const trial of seq.trials) {
      for (let i=-30;i<=40;i++) {
        const t=i<0?i*trial.lead/30:i*trial.end.duration/40
        const stroke=engine.stroke(trial.shot,t)
        const frame=engine.sample(trial.shot,Math.max(0,i/40))
        const pose=t<0?{x:stroke.axeX,y:stroke.axeY,clockwise:stroke.turn}:{x:frame.x,y:frame.height,clockwise:frame.rotation}
        const screen=engine.project(view,vertices,{...origin,...pose})
        for(let j=0;j<screen.length;j+=3) {
          if (!(screen[j]>0 && screen[j]<w && screen[j+1]>0 && screen[j+1]<h)) {
            assert.fail(JSON.stringify({w,h,distance,t,x:screen[j],y:screen[j+1]}))
          }
        }
      }
    }
  }
})

test('Overview preserves the reference spacing of the targets and the flight length',()=>{
  const w=1280,h=586.4
  const seq=compareThrows(engine,defaults(),'time')
  const view=overview(w,h,engine,seq.trials,'wide')
  const {shot,frame}=seq.sample(0)[0]
  const {board,center}=shot.stop
  const z=laneWidth(w,h)
  const [far,near,start]=engine.points(view,[[board,center,-z],[board,center,z],[0,frame.height,z]])
  const length=near.x-start.x
  // The two outer bullseyes in the reference are 246 px across and 137 px
  // apart vertically. The near axe covers 596 px between release and impact.
  assert.ok(Math.abs((near.x-far.x)/length-246/596)<.025)
  assert.ok(Math.abs((near.y-far.y)/length-137/596)<.02)
})

test('tracking keeps the eye clear of the neighbouring throw during flight',()=>{
  for (const [w,h] of views) for (const distance of [2,4,5]) {
    const seq=compareThrows(engine,{...defaults(),distance},'time')
    const width=laneWidth(w,h)
    for(const {shot,end} of seq.trials) {
      for(let i=4;i<=40;i++) {
        const f=engine.sample(shot,i/40)
        const c=tracking(w,h,engine,shot,f,end.duration*i/40)
        const eye=Math.cos(c.pitch)*Math.cos(c.yaw)/c.perspective
        assert.ok(width-eye>=.55-1e-8)
      }
    }
  }
})

test('the boom rises, extends and swings through the middle lane when changing subjects',()=>{
  const w=1280,h=586
  const seq=compareThrows(engine,defaults(),'time')
  const [a,,b]=seq.sample(-seq.lead).map(({shot,frame,time},i)=>({
    ...tracking(w,h,engine,shot,frame,time),aimZ:laneZ(i,laneWidth(w,h)),
  }))
  const mid=engine.boom(a,b,.5,true)
  assert.ok(Math.abs(mid.aimZ)<1e-8)
  assert.ok(mid.yaw>a.yaw && mid.pitch>a.pitch)
  assert.ok(mid.perspective<a.perspective && mid.scale<a.scale)
  assert.ok(mid.scale>overview(w,h,engine,seq.trials,'wide').scale*.94)
  let previous=a
  for(let i=1;i<=120;i++) {
    const p=engine.boom(a,b,i/120,true)
    assert.ok(p.aimZ>=previous.aimZ && p.aimZ-previous.aimZ<.08)
    previous=p
  }
  for(const key of Object.keys(b)) assert.ok(Math.abs(previous[key]-b[key])<1e-7)
})

test('the tracking camera can move to either outer lane without shifting its place on screen',()=>{
  const w=1280,h=640
  const shot=engine.solve({speed:16,distance:4,grip:.265,angle:-1.606,spin:{kind:'linked'}})
  const f=engine.sample(shot,.67)
  const base=tracking(w,h,engine,shot,f,f.elapsed)
  const pose={...origin,x:f.x,y:f.height,clockwise:f.rotation}
  const screen=engine.project(base,vertices,pose)
  const matrix=engine.matrix(base,w,h,pose)
  for (const i of [0,2]) {
    const z=laneZ(i,laneWidth(w,h))
    assert.deepEqual(engine.matrix({...base,aimZ:z},w,h,{...pose,z}),matrix)
    assert.deepEqual(engine.project({...base,aimZ:z},vertices,{...pose,z}),screen)
  }
})
