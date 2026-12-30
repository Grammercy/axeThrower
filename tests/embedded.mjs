import assert from 'node:assert/strict'
import { createEngine } from '../src/engine.ts'

export async function checkEmbeddedFlight(page,html) {
  const [,encoded]=html.match(/data:application\/wasm;base64,([A-Za-z0-9+/=]+)/) ?? []
  assert.ok(encoded,'missing Wasm in the standalone file')
  const {instance}=await WebAssembly.instantiate(Buffer.from(encoded,'base64'))
  const engine=createEngine(instance)
  const ranges=await page.locator('.param input').evaluateAll(inputs=>
    Object.fromEntries(inputs.map(input=>{
      const min=Number(input.min),max=Number(input.max),step=Number(input.step)
      return [input.id,Array.from({length:Math.round((max-min)/step)+1},(_,i)=>min+i*step)]
    })))
  const speeds=ranges['speed-0']
  assert.deepEqual(speeds,ranges['speed-1'])
  assert.deepEqual(speeds,ranges['speed-2'])
  const spin={kind:'linked'}
  let count=0, worst=0, bullseyes=0
  for (const cm of ranges.grip) for(const distance of ranges.distance) for(const speed of speeds) {
    const grip=cm/100
    const angle=engine.aim(speed,distance,grip,spin)
    const launch={speed,distance,angle,grip,spin}
    const shot=engine.solve(launch)
    const release=engine.stroke(launch,0)
    const f=engine.sample(shot,1)
    const error=Math.abs(f.rotation/f.x-release.omega/release.axeVx)
    worst=Math.max(worst,error)
    if (!(error<1e-10 && shot.stop.kind==='board' && Math.abs(f.x-shot.stop.travel)<1e-10 &&
      Math.abs(f.elapsed-f.x/release.axeVx)<1e-10 && Math.abs(f.vx-speed*Math.cos(angle*Math.PI/180))<1e-10)) {
      assert.fail(JSON.stringify({shot,frame:f,release,error}))
    }
    const delta=Math.hypot(shot.stop.point[1]-shot.stop.center,shot.stop.point[2])
    if(cm===26.5 && distance===4) assert.ok(delta<.001,JSON.stringify({launch,delta}))
    if(delta<.048) bullseyes++
    count++
  }
  assert.ok(count>0 && bullseyes/count>.98)
  console.log('PASS  Embedded Wasm at '+count+' aimed settings, '+bullseyes+' bullseyes, worst rotation error '+worst.toExponential(2)+' rad/m')
}
