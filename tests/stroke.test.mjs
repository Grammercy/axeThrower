import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { athlete } from '../src/athlete.ts'

const file = path => readFileSync(new URL(path,import.meta.url))
const { instance:{ exports:w } } = await WebAssembly.instantiate(file('../src/flight.wasm'))
w.__wasm_call_ctors()
const address = w.blood_alloc(20*8,16)
const raw = file('../assets/athlete.bin')
const body = athlete(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength))
const span = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]))
const near = (a,b,e=1e-8) => assert.ok(Math.abs(a-b)<e, `${a} differs from ${b}`)

function stroke(t,speed,grip=.265,angle=5,fixed=0) {
  w.stroke(speed,angle,grip,fixed,t,address,20)
  const [x,y,turn,axeX,axeY,hipX,hipY,waist,twist,lean,stride,open,follow,releaseVx,releaseVy,handVx,handVy,axeVx,axeVy,omega] =
    new Float64Array(w.memory.buffer,address,20)
  return {x,y,turn,axeX,axeY,hipX,hipY,waist,twist,lean,stride,open,follow,releaseVx,releaseVy,handVx,handVy,axeVx,axeVy,omega}
}

function contact(speed,distance,angle,grip,fixed=0) {
  const kind = w.contact(speed,distance,angle,grip,fixed,address,20)
  const [board,lead,travel,radius,x,y,z,center,thickness] = new Float64Array(w.memory.buffer,address,20)
  return {kind,board,lead,travel,radius,x,y,z,center,thickness}
}

test('doubling tempo gives the same hand, axe and body poses in half the time',()=>{
  for (let i=-55; i<=24; i++) {
    const a=stroke(i/80,8), b=stroke(i/160,16)
    for(const key of ['x','y','turn','axeX','axeY','hipX','hipY','waist','twist','lean','stride','open','follow']) near(a[key],b[key])
    for(const key of ['handVx','handVy','axeVx','axeVy','omega']) near(2*a[key],b[key])
    const low=body.pose(a), high=body.pose(b)
    for(const key of ['pivot','elbow','wrist','grip','hip']) near(span(low[key],high[key]),0)
  }
})

test('the held axe and free flight meet with continuous position, velocity and spin',()=>{
  for(const speed of [8,13,18]) for(const angle of [-14,-2,0,5,20]) for(const grip of [.15,.265,.3]) for(const fixed of [0,16]) {
    const at=stroke(0,speed,grip,angle,fixed)
    const dt=1e-7, before=stroke(-dt,speed,grip,angle,fixed)
    w.sample(speed,4,angle,grip,fixed,0,address,14)
    const [,,x,y,vx,vy,omega,theta]=new Float64Array(w.memory.buffer,address,14)
    near(at.axeX,x); near(at.axeY,y); near(at.turn,theta)
    near(at.handVx+omega*grip,vx); near(at.axeVx,vx); near(at.axeVy,vy)
    near(at.omega,omega)
    near((x-before.axeX)/dt,vx,.001)
    near((y-before.axeY)/dt,vy,.001)
    near((theta-before.turn)/dt,omega,.001)
  }
})

test('the grip stays on the shaft and the limbs keep their lengths across the stroke',()=>{
  const lengths=({pivot,elbow,wrist,left,leftElbow,leftHand,legs})=>[
    span(pivot,elbow),span(elbow,wrist),span(left,leftElbow),span(leftElbow,leftHand),
    ...legs.flatMap(({high,knee,ankle})=>[span(high,knee),span(knee,ankle)]),
  ]
  const baseline=lengths(body.pose(stroke(-.55,10)))
  for (const speed of [8,18]) for (const grip of [.15,.265,.3]) for(const angle of [-14,-2,0,5,20]) for (const fixed of [0,11,34]) {
    for(let i=-110; i<=50; i++){
      const p=stroke(i/(20*speed),speed,grip,angle,fixed)
      const rig=body.pose(p)
      lengths(rig).forEach((n,k)=>near(n,baseline[k],1e-5))
      if (i<=0) near(span([p.axeX,p.axeY,0],rig.grip),grip)
    }
  }
})

test('the complete clothed mesh moves in three dimensions and replays deterministically',()=>{
  function pose(t) {
    body.pose(stroke(t,10))
    body.skin()
    const out=body.pixels.slice(0,body.count*4)
    assert.ok(out.every(Number.isFinite))
    const z = out.filter((_,i)=>i%4===2)
    assert.ok(Math.max(...z)-Math.min(...z)>.34)
    const low = Math.min(...out.filter((_,i)=>i%4===1))
    assert.ok(low>-.011 && low<.01)
    return out
  }
  const ready = pose(-.55)
  for(const t of [-.25,-.17,-.09,0,.025,.08,.22]) assert.notDeepEqual(pose(t),ready)
  assert.deepEqual(pose(-.55),ready)
})

test('lifting the axe keeps the shirt mesh continuous across the shoulders',()=>{
  const rest=new Float32Array(raw.buffer,raw.byteOffset+12+raw.readUInt32LE(0),3*body.count)
  const length=(v,a,b)=>Math.hypot(v[a]-v[b],v[a+1]-v[b+1],v[a+2]-v[b+2])
  const seams=[]
  for(let i=0;i<body.materials.length;i++) {
    if(body.materials[i]!==1) continue
    for(let j=0;j<4;j++) {
      const a=body.faces[4*i+j], b=body.faces[4*i+(j+1)%4]
      if(rest[3*a+1]<1.1 || a===b) continue
      const width=length(rest,3*a,3*b)
      seams.push([4*a,4*b,Math.min(.1,3*width)])
    }
  }
  assert.ok(seams.length>1000)
  for(let i=-55;i<=25;i++) {
    body.pose(stroke(i/100,10))
    body.skin()
    for(const [a,b,limit] of seams) {
      const actual=length(body.pixels,a,b)
      if(actual>limit) assert.fail(`Edge ${a/4}–${b/4} stretched to ${actual} m at ${i/100} s (limit ${limit} m)`)
    }
  }
})

test('all offered speeds reach the board at a full turn in the reference stroke',()=>{
  for (let speed=8;speed<=18;speed+=.5) {
    const hit = contact(speed,4,5,.265)
    assert.equal(hit.kind,2)
    near(hit.travel,4)
    near(hit.x,hit.board,1e-7)
    assert.ok(Math.abs(hit.y-hit.center)<=hit.radius)
    for(let i=0;i<=16;i++){
      w.snapshot(speed,4,5,.265,0,i/16,hit.travel,address,14)
      const [,,x,,,,,turn]=new Float64Array(w.memory.buffer,address,14)
      near(turn,x*Math.PI/2)
    }
  }
})

test('a changed grip or a different wrist rate changes the angle per metre',()=>{
  const rate = (speed, grip, locked) => {
    const f = stroke(0,speed,grip,5,locked)
    return f.omega/f.axeVx
  }
  assert.ok(rate(10,.15,0)>rate(10,.265,0))
  assert.ok(rate(10,.3,0)<rate(10,.265,0))
  near(rate(16,.265,14)*2,rate(8,.265,14))
  near(rate(16,.265,0),rate(8,.265,0))
})

test('an early handle strike, a miss and a ground contact are different endpoints',()=>{
  const first = contact(10,3,5,.265)
  assert.equal(first.kind,2); assert.ok(first.travel<3)
  assert.equal(contact(18,5,20,.265).kind,1)
  const ground=contact(8,5,0,.15)
  assert.equal(ground.kind,3); assert.ok(ground.travel<5)
  near(ground.y,0,1e-7)
})
