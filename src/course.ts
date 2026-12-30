import { clamp, radians } from './drawing.ts'
import type { Camera, Engine, Frame, Throw, XYZ } from './engine'
import type { Lens } from './camera'
import type { Comparison } from './synchrony'

export const windUp = (shot: Throw) => 5.5 / shot.speed
// Touching lane edges stay in frame from a portrait phone to a wide display.
export const laneWidth = (w:number,h:number) => clamp(1.82+.85*(w/h-1.04),1.82,2.84)
export const laneZ = (lane:number,width:number) => (lane - 1)*width

function bounds(shot:Throw,width:number) {
  const pts: XYZ[] = []
  const {board,center,radius} = shot.stop
  for (const lane of [0,2]) {
    const z = laneZ(lane,width)
    for (const side of [-1,1]) {
      pts.push([board,center+radius,z+side*radius],[board+.63,0,z+side*radius],
        [-1.56,0,z+side*width*.5],[board+.59,0,z+side*width*.5],[-1.5,1.95,z+side*.07],[-.43,2.21,z+side*.08])
    }
  }
  return pts
}

export function overview(w:number,h:number,engine:Engine,trials:Comparison['trials'],lens:Exclude<Lens,'track'>):Camera {
  const {shot} = trials[0]
  const width = laneWidth(w,h)
  const narrow = clamp((1.65-w/h)/.95,0,1)
  const compact = clamp((2.12-w/h)/1.08,0,1)
  const top = lens==='overhead'
  const side = lens==='side'
  const base: Camera = {
    aimX:(shot.stop.board-1.26)*.5, aimY:1.10, cx:0, cy:0, scale:1,
    pitch: top ? Math.PI/2 : side ? 0 : (11.6+22*narrow)*radians,
    yaw: top ? Math.PI/2 : side ? 0 : (14+9*compact)*radians,
    perspective: top || side ? 0 : .03,
  }
  const extent = bounds(shot,width)
  if (side) extent.push([0,-.23,0],[0,2.34,0])
  // Include the handle above each apex so the camera can stay still for the whole throw.
  for (const [i,{end}] of trials.entries()) {
    extent.push([end.vx*end.peakTime,end.peakHeight+.367,laneZ(i,width)])
  }
  const points = engine.points(base,extent)
  const x = points.map(p=>p.x), y = points.map(p=>p.y)
  const left = Math.min(...x), right = Math.max(...x)
  const low = Math.min(...y), high = Math.max(...y)
  const scale = Math.min(.94*w/(right-left),.935*h/(high-low))
  return { ...base, scale, cx:w*.5-scale*(left+right)*.5, cy:h*.5-scale*(low+high)*.5 }
}

function easeIn(d: number, scale: number) {
  if (d <= -scale) return 0
  if (d >= scale) return d
  return (d+scale)**2 / (4*scale)
}

function frameTarget(w:number, engine:Engine, shot:Throw, lens:Camera) {
  const {board,center,radius,thickness} = shot.stop
  const [rim] = engine.points(lens,[[board+thickness,center+radius,radius]])
  // Leave room ahead of the axe. Limit the adjustment on narrow screens so
  // keeping a distant target in view never makes the shaft too small to read.
  const overflow = easeIn(rim.x/w-.95,.055)
  const lead = .155 - easeIn(.155-.6*overflow,.025)
  const zoom = 1-(overflow-lead)/Math.max(.5,(rim.x-lens.cx)/w)
  return { ...lens, cx:lens.cx-w*lead, scale:lens.scale*(.8+easeIn(zoom-.8,.03)) }
}

function frameSpin(w: number, h: number, engine: Engine, f: Frame, lens: Camera) {
  const range = Math.min(Math.PI*2,f.totalRotation-f.rotation+.75)
  const sweep = Array.from({length:25},(_,i): XYZ => {
    const theta = f.rotation-.49+range*i/24
    return [-.367*Math.sin(theta),-.367*Math.cos(theta),0]
  })
  const head = Array.from({length:12},(_,i): XYZ => [.172*Math.cos(i*Math.PI/6),.172*Math.sin(i*Math.PI/6),0])
  const ring = engine.points(lens,head.concat(sweep),{x:f.x,y:f.height,z:0,clockwise:0,size:1})
  const x = ring.map(p=>p.x-lens.cx), y = ring.map(p=>p.y-lens.cy)
  const left = Math.min(...x), right = Math.max(...x), top = Math.min(...y), bottom = Math.max(...y)
  const tight = Math.max((right-left)/(.858*w), (bottom-top)/(.682*h))
  const zoom = 1/(1+easeIn(tight-1,.079))
  const shift = (a: number,b: number)=>easeIn(a,.055)-easeIn(b,.055)
  const dx = shift(.065-(lens.cx+zoom*left)/w,(lens.cx+zoom*right)/w-.935)
  const dy = shift(.14-(lens.cy+zoom*top)/h,(lens.cy+zoom*bottom)/h-.84)
  return { ...lens, scale:lens.scale*zoom, cx:lens.cx+dx*w, cy:lens.cy+dy*h }
}

export function tracking(w: number, h: number, engine: Engine, shot: Throw, f: Frame, t: number): Camera {
  const aspect = w/h
  const portrait = clamp((1.36 - aspect) / .9, 0, 1)
  const { travel } = shot.stop
  const fraction = t < 0 ? t / windUp(shot) : Math.min(t / f.duration, 1)
  const rig = engine.track(travel, f.height, fraction)
  const start = 1-clamp(fraction * 3.4, 0, 1)
  const near = start * start * (3 - 2 * start)
  const high = Math.max(0, f.finalHeight - 2.18)
  const wide = Math.min(1, 1.86 / aspect)
  const range = rig.range + near * (.22 * high + .36 * portrait)
  const coverage = Math.min(h, w / (1.51 - .49 * portrait))
  const wind = Math.min(0,fraction)
  const rest = Math.sin(.5*Math.PI*wind)**2
  const framing = coverage * (1.425 + (1-wide)*.49*(1-rest)) * (1 + .21*rest - .12*Math.sin(Math.PI*wind)**2)
  const yaw = rig.yaw + near * portrait * .33
  const pitch = rig.pitch + near * .205 * portrait
  // Retract before flying between the lanes. Keep the framing by changing
  // the focal length with the arm, leaving half a metre clear of the next axe.
  const room = (laneWidth(w,h)-.55)/(Math.cos(yaw)*Math.cos(pitch))
  const enter = clamp((fraction+.29)/.39,0,1)
  const arm = range - easeIn(range-room,.14)*enter*enter*(3-2*enter)
  const lens = frameTarget(w,engine,shot,{
    aimX: rig.aimX - near * portrait * .18,
    aimY: rig.aimY + near * (.13 * high - portrait * .31),
    yaw, pitch,
    scale: framing / range,
    perspective: 1 / arm,
    cx: w * (.481 + .025 * portrait - .052*portrait*Math.sin(Math.PI*wind)**2), cy: h * (.523 - near * .049 * portrait - .04*rest),
  })
  return frameSpin(w,h,engine,f,lens)
}
