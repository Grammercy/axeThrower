import type { Camera, Engine, Pose } from './engine'
import { axeModel, Model } from './geometry'

export function createAxe(engine:Engine) {
  const model=new Model(axeModel(engine))
  const layer=document.createElement('canvas')
  const render=engine.software(layer)
  let radius=0
  for (let i=0;i<engine.mesh.length;i+=15) {
    for (let k=i+3;k<i+15;k+=3) radius=Math.max(radius,Math.hypot(engine.mesh[k],engine.mesh[k+1],engine.mesh[k+2]))
  }

  function draw(c:CanvasRenderingContext2D,cam:Camera,pose:Pose,pen=1) {
    const scale=c.getTransform().a
    const w=c.canvas.width/scale, h=c.canvas.height/scale
    layer.width=c.canvas.width
    layer.height=c.canvas.height
    render(cam,w,h,[{model,pose,pen}])
    c.save()
    c.globalCompositeOperation='screen'
    c.drawImage(layer,0,0,w,h)
    c.restore()
  }
  return Object.assign(draw,{radius})
}

export type DrawAxe=ReturnType<typeof createAxe>
