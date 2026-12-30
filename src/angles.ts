import { line, polar, reticle, sizeCanvas, tau } from './drawing'
import { origin } from './engine'
import type { DrawAxe } from './axe'
import type { Moment } from './synchrony'

// The dial is an orthographic view along the rotation axis. Its silhouette
// stays the same throughout a turn, so cache that projection at full scale.
export function angleDial(canvas:HTMLCanvasElement,axe:DrawAxe) {
  const profile = document.createElement('canvas')
  profile.width=profile.height=256
  axe(profile.getContext('2d')!,{cx:128,cy:128,aimX:0,aimY:0,scale:101/axe.radius,yaw:0,pitch:0,perspective:0},origin,2.25)
  return ({stroke,frame,time}:Moment,tint:string) => {
    const {ctx:c,width:w,height:h} = sizeCanvas(canvas)
    const p = {x:w/2,y:h/2}, r = Math.min(w,h)*.5-1
    if (r<=5) return
    const step = r>29 ? 36 : 24
    for (let i=0;i<step;i++) {
      const t = tau*i/step
      const major = i%(step/4)===0
      const third = i%(step/12)===0
      line(c,polar(p,r,t),polar(p,r-(major?5:third?3:2),t),major ? '#c9d8e9' : third ? '#8295ae' : '#4c607d',major?1.25:.9)
    }
    const theta = time<0 ? stroke.turn : frame.rotation
    c.save()
    c.translate(p.x,p.y)
    c.rotate(theta)
    c.globalCompositeOperation='screen'
    c.drawImage(profile,-r,-r,2*r,2*r)
    c.restore()
    const start = Math.PI*.5
    for (let j=0; j*tau<frame.rotation && r>5+j*3; j++) {
      c.beginPath()
      c.arc(p.x,p.y,r-5-j*3,start,start+Math.min(tau,frame.rotation-j*tau))
      c.strokeStyle=tint
      c.lineWidth=1.65
      c.stroke()
    }
    line(c,polar(p,r-5,start+theta),polar(p,r,start+theta),tint,1.8)
    reticle(c,p,tint,2.2)
  }
}
