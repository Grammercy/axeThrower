import { label, line, mono, path, sizeCanvas } from './drawing'
import { hex, palette } from './palette'
import type { Comparison } from './synchrony'

export function drawRuler(canvas:HTMLCanvasElement, sequence:Comparison, axis:ReturnType<Comparison['timeline']>) {
  const {ctx:c,width:w,height:h} = sizeCanvas(canvas)
  if (w<1 || h<1) return
  const {trials} = sequence
  const {mix,impacts,length:duration} = axis
  const zero = w*axis.zero, cursor = w*axis.cursor
  const y = Math.round(h*.35)+.5
  const small = w<480
  const pen = mono(small?10:11)
  const text = h-7
  const tick = (x:number,value:string) => {
    if (x<1 || x>w-1) return
    line(c,{x,y:y-4},{x,y:y+5},'#526072',.9)
    if (value && x>16 && x<w-14 && Math.abs(x-zero)>21) label(c,{x,y:text},value,'#96a3b6',pen)
  }
  c.globalAlpha=Math.min(1,Math.abs(2*mix-1)*1.5)
  if (mix<.5) {
    const step = .1*w/duration
    const every = step>72 ? 1 : step>26 ? 2 : 5
    for (let k=Math.ceil(-zero/step); k*step<=w-zero; k++) {
      if (k) tick(zero+step*k,k%every ? '' : (k/10).toFixed(1).replace('-','−'))
    }
  } else {
    for (let k=1;k<4;k++) tick(zero*k/4,zero>170 || k===2 ? k*25+'%' : '')
    const unit = w/(duration*sequence.reference)
    for (let k=1; k*.5*unit<w-zero; k++) {
      const metres = k*.5
      const x = zero+metres*unit
      tick(x,k%2 || unit<34 && k%4 || x>w-50 ? '' : String(metres))
    }
    if (w-zero>62) label(c,{x:w-1,y:text},sequence.travel.toFixed(2)+' m','#96a3b6',pen,'right')
  }
  c.globalAlpha=1
  label(c,{x:zero,y:text},'0',hex(palette.gold),pen)
  const segment = (x:number,end:number,level:number,color:string,weight:number) => {
    if (end>x) line(c,{x,y:level},{x:end,y:level},color,weight)
  }
  segment(0,zero,y,'#5c687a',1)
  segment(0,Math.min(cursor,zero),y,'#e3e9f0',1.35)
  for (const [i,trial] of trials.entries()) {
    const end = Math.min(w-1,w*impacts[i])
    const level = y+(i-1)*6
    const color = hex(trial.color)
    c.globalAlpha = .5
    segment(zero,end,level,color,1.25)
    c.globalAlpha = 1
    segment(zero,Math.min(end,cursor),level,color,1.8)
    line(c,{x:end,y:level-2.2},{x:end,y:level+2.2},color,1.8)
  }
  const x = Math.max(1,Math.min(w-1,cursor))
  line(c,{x,y:y-11},{x,y:y+11},'#f6f8fa',1.6)
  const tip = Math.max(3,Math.min(w-3,x))
  path(c,[{x:tip-3,y:y-15},{x:tip+3,y:y-15},{x,y:y-10}],'',0,'#f6f8fa')
}
