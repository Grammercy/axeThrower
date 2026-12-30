import data from '../assets/athlete.bin?url&inline'
import { athlete, elbowFlexion, type Joints } from './athlete'
import type { Engine, Throw, Frame, Pose, Camera, XYZ } from './engine'
import { Geometry, Model, type Object3D, floorModel, boardModel, axeModel, athleteModel, arrowHead, xyArc } from './geometry'
import { renderer } from './gpu'
import { clamp, deg, label, mono, reticle, sizeCanvas, line, type XY, type Pen } from './drawing'
import { hex, palette } from './palette'
import type { Layers, Rig, Drag } from './camera'
import { overview, tracking, windUp, laneWidth, laneZ } from './course'
import type { Comparison, Moment } from './synchrony'
import type { Setting } from './controls'

const gold = hex(palette.gold)
const shift = (x:number,y:number,z:number,clockwise=0):Pose => ({x,y,z,size:1,clockwise})
const position = (frame:Frame):XYZ => [frame.x,frame.height,0]
const distance = (p:XY,q:XY) => Math.hypot(p.x-q.x,p.y-q.y)
const inFrame = (p:XY,w:number,h:number,border=10) => p.x>border && p.x<w-border && p.y>border && p.y<h-border

function jointDrawing(c:Pen,engine:Engine,cam:Camera,j:Joints,pose:Pose,color:string,large:boolean,measure:boolean) {
  const [s,e,w,g] = engine.points(cam,[j.pivot,j.elbow,j.wrist,j.grip],pose)
  if (Math.min(s.depth,e.depth,w.depth)*cam.perspective < -.89) return
  const r = large ? 4 : 2.6
  for (const [a,b] of [[s,e],[e,w],[w,g]]) {
    line(c,a,b,'#000',large ? 3 : 2.5)
    line(c,a,b,color,large ? 1.5 : 1.15)
  }
  for (const p of [s,e,w]) reticle(c,p,color,r)
  reticle(c,g,gold,r)
  if (measure) {
    const width = c.canvas.clientWidth, height = c.canvas.clientHeight
    const side = e.x+142 < width ? 1 : -1
    const knee = { x:e.x+side*24, y:e.y+(e.y<height-46 ? 24 : -24) }
    const end = { x:knee.x+side*22, y:knee.y }
    line(c,e,knee,color,.9)
    line(c,knee,end,color,.9)
    label(c,{x:end.x+side*7,y:end.y},'Elbow '+deg(elbowFlexion(j)).toFixed(1)+'°','#e6edf5',mono(12),side>0?'left':'right',true)
  }
}

const sectionOffset = -.15
function guides(shot:Throw,z:number,side:number) {
  const g = new Geometry()
  const d = shot.distance
  const lead = shot.stop.lead
  const y = side*sectionOffset
  for (const x of [lead,lead+d]) {
    const sign = x === lead ? 1 : -1
    if (side>0) g.line([x,-.028*side,z],[x,y-.047*side,z],0x91a6c3,.94,side)
    if (side<1) g.line([x,y,z-.052],[x,y,z+.052],0x91a6c3,.94,1-side)
    g.line([x,y,z],[lead+d*.5-sign*.27,y,z],0x91a6c3,.92,.87)
    arrowHead(g,[x,y,z],sign===1 ? Math.PI : 0,.082,0x91a6c3,side>.5 ? 'vertical' : 'floor')
  }
  if (side>0) {
    const {board,center,thickness,radius} = shot.stop
    const edge=radius+.001
    g.line([board,center,edge],[board+thickness,center,edge],palette.gold,1.55,side)
    for (const offset of [-.496,-.372,-.248,-.124,.124,.248,.372,.496]) {
      g.line([board,center+offset,edge],[board+thickness*.44,center+offset,edge],
        Math.abs(offset)<=.124 ? palette.gold : 0xa9bed7,1.2,side)
    }
  }
  return g
}

function pathFor(engine:Engine,shot:Throw,color:number) {
  const points = Array.from({length:241},(_,i)=>position(engine.sample(shot,i/240)))
  const sweep = Array.from({length:121},(_,i):XYZ=>{
    const m = engine.stroke(shot,windUp(shot)*(i/120-1))
    return [m.axeX,m.axeY,0]
  })
  const trail = new Geometry()
  for (let i=0;i<240;i+=4) trail.line(points[i],points[i+2],color,1.25,.86)
  const motion = new Geometry()
  motion.lineStrip(sweep.slice(61),palette.gold,1.12,.54)
  const spin = new Geometry()
  xyArc(spin,2.81,.495,.211,color,1.65,1)
  arrowHead(spin,[.211*Math.cos(.495),.211*Math.sin(.495),0],.47-Math.PI/2,.03,color)
  return { points,sweep,trail,motion,spin,ghosts:[.25,.5,.75].map(u=>engine.sample(shot,u)) }
}

type Adjust = (key: Setting, value: number) => void
type Pick = (p: XY) => Drag | null

export function world(gpuCanvas:HTMLCanvasElement,marks:HTMLCanvasElement,engine:Engine,
  adjust:Adjust,scrub:(fraction:number)=>void,repaint:()=>void) {
  const gl = gpuCanvas.getContext('webgl2',{ antialias:false, alpha:true, depth:true })
  let display = gpuCanvas
  const cpuCanvas = gl ? gpuCanvas.cloneNode() as HTMLCanvasElement : gpuCanvas
  let software: ReturnType<typeof renderer> | undefined
  let gpu = !!gl
  let render: ReturnType<typeof renderer>
  function fallback() {
    if (gl) {
      display = cpuCanvas
      gpuCanvas.replaceWith(display)
    }
    gpu = false
    software ??= engine.software(display)
    render = software
  }
  if (gl) {
    try { render = renderer(gl,engine) }
    catch { fallback() }
    gpuCanvas.addEventListener('webglcontextlost',e => {
      e.preventDefault()
      if (gpu) fallback()
      repaint()
    })
    gpuCanvas.addEventListener('webglcontextrestored',() => {
      render = renderer(gl,engine)
      display.replaceWith(gpuCanvas)
      display = gpuCanvas
      gpu = true
      repaint()
    })
  } else fallback()

  const mesh = Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0)).buffer
  const rigs = Array.from({length:3},()=>({
    human:athlete(mesh),last:NaN,
    joints:undefined as Joints|undefined,
    live:new Model(),trail:new Model(),swing:new Model(),spin:new Model(),
  }))
  const body = new Model(athleteModel(rigs[0].human))
  const axe = new Model(axeModel(engine)), board = new Model()
  const floor = new Model(), dimensions = new Model()
  let guideAngle = NaN
  let previous: Comparison | undefined
  let width = 0
  let paths: ReturnType<typeof pathFor>[]
  let budget = 5e6, prevDraw = 0, slowFrames = 0
  let pick: Pick = () => null

  function prepare(sequence:Comparison) {
    previous = sequence
    const {shot} = sequence.trials[0]
    board.set(boardModel(shot.stop))
    floor.set(floorModel(shot.stop,width*.5))
    guideAngle = NaN
    paths = sequence.trials.map(({shot,color},i)=>{
      const rig = rigs[i]
      const path = pathFor(engine,shot,color)
      rig.last = NaN
      rig.trail.set(path.trail)
      rig.swing.set(path.motion)
      rig.spin.set(path.spin)
      return path
    })
  }

  function draw(sequence:Comparison,frames:Moment[],camera:Rig,layers:Layers,playing:boolean) {
    const {width:w,height:h,ctx:c,ratio} = sizeCanvas(marks)
    if (!w || !h) return
    const now = performance.now()
    if (playing && prevDraw && now-prevDraw>25) slowFrames++
    if (slowFrames>=4) budget=1.35e6
    if (!playing) slowFrames=0
    prevDraw=playing ? now : 0
    const limit = gpu ? (playing ? budget : 8e6) : (playing ? 1.15e6 : 3.5e6)
    const dpr = clamp(Math.sqrt(limit/(w*h)),.68,gpu ? Math.max(1.7,Math.min(ratio,2.25)) : 1.35)
    const W=Math.round(w*dpr), H=Math.round(h*dpr)
    if (display.width!==W || display.height!==H) { display.width=W; display.height=H }
    const spacing=laneWidth(w,h)
    if (sequence!==previous || width!==spacing) {
      width=spacing
      prepare(sequence)
    }
    const half=width*.5
    const center = frames[camera.focus]
    const base = camera.lens==='track' ? tracking(w,h,engine,center.shot,center.frame,center.time)
      : overview(w,h,engine,sequence.trials,camera.lens)
    const cam = camera.sample(base,laneZ(camera.focus,width))
    const follow = !camera.manual && camera.lens==='track'
    const top = Math.abs(cam.pitch)>1.21
    // Tilt the dimension line below the floor as the three lanes coincide.
    const amount = clamp(1-Math.max(Math.abs(cam.pitch)/.13,Math.abs(cam.yaw)/.15,cam.perspective/.02),0,1)
    const side = amount*amount*(3-2*amount)
    const profile = side>.5
    const objects:Object3D[] = []
    const picks:Pick[] = []

    for (const [i,moment] of frames.entries()) {
      const {shot,frame:f,stroke:p,lead,time,fraction,stopped} = moment
      const {points,sweep,ghosts} = paths[i]
      const rig = rigs[i]
      const {human} = rig
      const {color} = moment
      const z = laneZ(i,width)
      const tint = hex(color)
      const origin = shift(0,0,z)
      const held = time<0
      const cur:XYZ = held ? [p.axeX,p.axeY,0] : position(f)
      const turn = held ? p.turn : f.rotation
      const phase = clamp(time/lead,-1,.46)
      if (phase!==rig.last) {
        rig.joints = human.pose(p)
        human.skin()
        rig.last = phase
      }
      const selected = !follow || i === camera.focus
      const first = objects.length
      const moving = new Geometry()
      const [head,bull,start,dim] = engine.points(cam,[cur,[shot.stop.board,shot.stop.center,0],points[0],
        [shot.distance*.5+shot.stop.lead,sectionOffset*side,half+.25]],origin)
      objects.push({model:board,pose:shift(shot.stop.board,0,z)})
      if (layers.floor) {
        objects.push({model:floor,pose:origin})
        moving.line([-.20,0,-half],[-.20,0,-half+.29],color,2.1,.9)
        moving.line([-.20,0,half-.29],[-.20,0,half],color,2.1,.9)
      }
      const pen = clamp(Math.sqrt(cam.scale/185),1,1.53)
      objects.push({model:body,skin:human.pixels,tint:color,pose:origin,pen})
      const measure = layers.dimensions && !follow && i===2 && inFrame(dim,w,h,28-18*side) && cam.scale>80
      if (measure) {
        if (guideAngle!==side) {
          dimensions.set(guides(shot,half+.25,side))
          guideAngle=side
        }
        objects.push({model:dimensions,pose:origin})
        label(c,dim,shot.distance.toFixed(2)+' m','#b0bfd4',mono(12),'center',true)
      }
      if (layers.path) {
        if (held && time > -lead*.57) objects.push({model:rig.swing,pose:origin})
        objects.push({model:rig.trail,pose:origin})
        if (fraction>0) moving.lineStrip([...points.slice(0,Math.ceil(fraction*240)),cur],color,1.8,.94)
      }
      if (layers.ghosts && (!follow || fraction<.39)) {
        for (const [k,ghost] of ghosts.entries()) {
          const fade = clamp((Math.abs(f.x-ghost.x)/shot.distance-.075)*10,0,1)
          const opacity = fade*(follow ? clamp((.39-fraction)*4,0,1) : 1)
          if (!opacity) continue
          objects.push({model:axe,pose:shift(ghost.x,ghost.height,z,ghost.rotation),ghost:true,opacity:opacity*.28,pen:.66})
          if (selected && held && !top && cam.scale>(profile ? 105 : 180)) {
            const low = profile ? Math.min(...paths.map(path=>path.ghosts[k].height))-.46 : ghost.height-.235
            const [at] = engine.points(cam,[[ghost.x,low,0]],origin)
            if (profile) at.y+=i*17
            if (inFrame(at,w,h,25)) label(c,at,Math.round(deg(ghost.rotation))+'°',profile?tint:'#b0bdcd',mono(12),'center',true)
          }
        }
      }
      const left = shot.stop.board-f.x
      let tip:XY|undefined
      if (layers.vectors && !stopped && left>.32) {
        const ref = held ? points[0] : cur
        const k = Math.min(.069,(left-.08)/f.vx)
        const forward:XYZ = [ref[0]+f.vx*k,ref[1]+f.vy*k,0]
        moving.line(ref,forward,color,1.9)
        arrowHead(moving,forward,Math.atan2(f.vy,f.vx),.073,color,'both')
        tip = engine.points(cam,[forward],origin)[0]
        if (!held && !top && cam.scale>165) objects.push({model:rig.spin,pose:shift(cur[0],cur[1],z)})
      }
      rig.live.set(moving)
      objects.push({model:rig.live,pose:origin},{model:axe,pose:shift(cur[0],cur[1],z,turn),pen})
      for (let k=first;k<objects.length;k++) {
        const obj=objects[k]
        if (obj.model!==floor) obj.opacity=(obj.opacity ?? 1)*cam.light[i]
      }
      if (!selected) continue
      if (layers.path && head.depth*cam.perspective>-.90) {
        reticle(c,head,gold,follow ? 4.4 : 2.6)
        if (held && distance(start,head)>17) reticle(c,start,tint,follow ? 3.7 : 2.8)
      }
      if (layers.joints && !top && (!follow || fraction<.18) && cam.scale>76) {
        jointDrawing(c,engine,cam,rig.joints!,origin,tint,follow,follow && held)
      }
      picks.push(point => {
        const dragValue = (key:Setting,lo:number,hi:number,step:number,value:number):Drag => ({
          cursor:'ew-resize',
          move(next) {
            const amount=(next.x-point.x)/Math.min(w*.39,390)
            const v=clamp(Math.round((value+amount*(hi-lo))/step)*step,lo,hi)
            adjust(key,Number(v.toFixed(3)))
          },
        })
        if (distance(point,bull)<Math.min(94,cam.scale*.32/(1+cam.perspective*bull.depth)) ||
          (measure && distance(point,dim)<24)) return dragValue('distance',2,5,.05,shot.distance)
        if (tip && distance(point,tip)<16 && distance(point,head)>16) return dragValue(i,8,18,.5,shot.speed)
        if (distance(point,head)<Math.max(18,cam.scale*.103) || (layers.path && distance(point,start)<12)) {
          let pts:XY[]|undefined
          return {cursor:'grabbing',move(target) {
            pts ??= engine.points(cam,[...sweep,...points.slice(1)],origin)
            let k=0
            for (let n=1;n<pts.length;n++) if (distance(pts[n],target)<distance(pts[k],target)) k=n
            scrub(sequence.seek(i,k<=120 ? lead*(k/120-1):(k-120)/240*f.duration))
          }}
        }
        return null
      })
    }
    render(cam,w,h,objects)
    pick = point => {
      for (const test of picks) {
        const drag = test(point)
        if (drag) return drag
      }
      return null
    }
  }
  return {draw,pick:(point:XY)=>pick(point)}
}
