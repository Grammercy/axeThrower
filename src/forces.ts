import type { DrawAxe } from './axe'
import type { Moment } from './synchrony'
import { origin, type Camera, type Engine, type Frame, type Throw } from './engine'
import { accent, arrow, clamp, label, light, line, math, mono, muted, path, polar,
  reticle, sizeCanvas, tip, velocity, type Pen, type XY } from './drawing'
import { hex, palette } from './palette'

const diagrams = [
  { id:'grip', title:'Grip', alt:'Weight at the centre of mass C. A forward grip force and a clockwise couple act at the hand.' },
  { id:'air', title:'Free flight', alt:'Only weight acts, vertically down through C. Gravity exerts no torque about C.' },
  { id:'contact', title:'Contact', alt:'The board pushes back at the first point of contact. Weight acts down through C.' },
] as const
type Phase = typeof diagrams[number]['id']
const gold = hex(palette.gold)
const equations = {
  grip: 'Σ<i>F</i> = <i>F</i><sub>hand</sub> + <i>mg</i><br>Σ<i>τ</i><sub>C</sub> = <i>r</i> × <i>F</i><sub>hand</sub> + <i>M</i>',
  air: 'Σ<i>F</i><sub>y</sub> = −<i>mg</i><br>Σ<i>τ</i><sub>C</sub> = 0 &nbsp;⇒&nbsp; <i>ω</i> = <i>ω</i>₀',
  contact: 'Δ<i>p</i> = ∫ Σ<i>F</i> d<i>t</i><br>Δ<i>L</i><sub>C</sub> = ∫ Σ<i>τ</i><sub>C</sub> d<i>t</i>',
}

function arc(c: Pen, p: XY, r: number, start: number, end: number, color: string) {
  c.beginPath()
  c.arc(p.x,p.y,r,start,end)
  c.strokeStyle = color
  c.lineWidth = 1.8
  c.stroke()
  tip(c,polar(p,r,end-.09),polar(p,r,end),color,9)
}

function diagram(c: Pen, w: number, h: number, axe: DrawAxe, phase: Phase, f: Frame, shot: Throw, moving: boolean) {
  const air = phase==='air', grip = phase==='grip'
  const ground = shot.stop.kind==='ground'
  const contact = phase==='contact' && shot.stop.kind!=='miss'
  const turn = grip ? 0 : f.rotation
  const size = Math.min(w*1.04,h*1.11)
  const cx = w*(contact && !ground ? .47 : .49)
  const center = {x:cx, y:grip ? h*.5-size*.116 : h*.483}
  const {y:cy} = center
  const fs = clamp(w*.031,11,14)
  const top = cy-size*.39
  const base = cy+size*.39
  const cam: Camera = {aimX:0,aimY:0,cx,cy,yaw:0,pitch:0,scale:size,perspective:0}
  const load = {x:cx,y:cy+size*(grip ? Math.min(.145,shot.grip*.56) : .268)}
  const at = {x:cx+(shot.stop.point[0]-f.x)*size, y:cy-(shot.stop.point[1]-f.height)*size}
  c.setLineDash([3,6])
  line(c,{x:cx,y:Math.max(top,12)},{x:cx,y:Math.min(base,h-12)},'#374863',.96)
  line(c,{x:.073*w,y:cy},{x:.93*w,y:cy},'#374863',.96)
  c.setLineDash([])
  if (contact) {
    const spread = size*.295
    const a = Math.max(16,(ground ? at.x : at.y)-spread)
    const b = Math.min((ground ? w : h)-16,(ground ? at.x : at.y)+spread)
    const point = (u: number,d: number) => ground ? {x:u,y:at.y+d} : {x:at.x+d,y:u}
    const width = Math.min(.055*w,24)
    for (let k=a; k<b-width; k+=9) line(c,point(k+width,0),point(k,width),'#637997',.85)
    line(c,point(a,0),point(b,0),'#afc4e0',1.45)
  }
  axe(c,cam,{...origin,clockwise:turn})
  const mark = {x:cx-size*.24, y:cy-size*.148}
  path(c,[center,{x:cx-size*.148,y:mark.y},mark],light,.95)
  label(c,{x:mark.x-7,y:mark.y},'C',gold,math(21),'right',true)
  if (grip) {
    const hand = {x:cx,y:cy+size*shot.grip}
    const r = Math.min(size*.077,size*shot.grip*.31)
    const end = {x:cx+size*.315,y:hand.y}
    const foot = {x:cx-size*.265,y:hand.y}
    const start = {x:foot.x,y:cy}
    c.setLineDash([4,4])
    line(c,foot,hand,muted,.85)
    c.setLineDash([])
    arrow(c,start,foot,light,1,7)
    tip(c,foot,start,light,7)
    label(c,{x:foot.x-10,y:(cy+hand.y)/2},'r⊥',light,math(18),'right',true)
    arc(c,hand,r,Math.PI*.39,1.92*Math.PI,accent)
    arrow(c,hand,end,accent,2.25,10)
    reticle(c,hand,gold,4)
    label(c,{x:hand.x-1.24*r,y:hand.y+.93*r},'M',accent,math(21),'right',true)
    label(c,{x:end.x-5,y:end.y+22},'F',accent,math(21),'right',true)
    label(c,{x:end.x-3,y:end.y+28},'hand',accent,mono(fs-1),'left',true)
  }
  if (contact) {
    const force = ground ? {x:at.x,y:at.y-size*.274} : {x:at.x-size*.30,y:at.y}
    arrow(c,at,force,'#170e07',4.8,15)
    arrow(c,at,force,accent,2.25,11)
    reticle(c,at,accent,4)
    label(c,{x:force.x+(ground ? -16 : -9),y:force.y-(ground ? 0 : 18)},'N',accent,math(21),'center',true)
  }
  if (air && moving) {
    const span = size*.29
    const v = {x:cx+span,y:cy-span*f.vy/f.vx}
    c.setLineDash([6,4])
    arrow(c,center,v,velocity,1.55,9)
    arc(c,center,size*.207,-2.48,-.51,velocity)
    c.setLineDash([])
    label(c,{x:v.x,y:v.y-18},'v',velocity,math(21),'center',true)
    label(c,{x:cx+size*.149,y:cy-size*.2},'ω',velocity,math(22),'left',true)
  }
  arrow(c,center,load,'#170e07',4.8,15)
  arrow(c,center,load,accent,2.25,11)
  reticle(c,center,gold,5)
  label(c,{x:cx+size*.068,y:load.y-18},'mg',accent,math(20),'left',true)
  label(c,{x:cx+size*.068,y:load.y+3},f.weight.toFixed(2)+' N',accent,mono(fs),'left',true)
}

export function forceFigures(section:HTMLElement,engine:Engine,axe:DrawAxe,current:()=>Throw) {
  section.innerHTML = diagrams.map(d=>`<figure>
    <canvas role="img" aria-label="${d.alt}"></canvas>
    <figcaption><b>${d.title}</b><div>${equations[d.id]}</div></figcaption>
  </figure>`).join('')
  const canvases=section.querySelectorAll('canvas')
  let visible=false, fraction=.375
  function draw(i:number) {
    const shot=current()
    const {id}=diagrams[i]
    const {ctx,width,height}=sizeCanvas(canvases[i])
    if (!width || !height) return
    const f=engine.sample(shot,id==='air' ? fraction : id==='grip' ? 0 : 1)
    diagram(ctx,width,height,axe,id,f,shot,id==='air')
  }
  new ResizeObserver(()=>{
    visible=section.clientWidth>0
    if (visible) diagrams.forEach((_,i)=>draw(i))
  }).observe(section)
  return (moment:Moment)=>{
    const next=moment.time>=0 && !moment.stopped ? moment.fraction : .375
    if (next===fraction) return
    fraction=next
    if (visible) draw(1)
  }
}
