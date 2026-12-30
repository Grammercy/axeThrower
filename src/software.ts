import type { Camera, Pose } from './engine'
import { materialIndex, type Object3D } from './geometry.ts'

interface Raster {
  memory: WebAssembly.Memory
  blood_alloc(bytes: number, alignment: number): number
  blood_free(address: number, bytes: number): void
  raster(...args: number[]): void
}

type Transform = (view: Camera, width: number, height: number, pose?: Pose) => Float32Array

function scratch(wasm: Raster) {
  let capacity = 0, address = 0
  return (count: number) => {
    if (capacity < count) {
      if (address) wasm.blood_free(address,capacity * 4)
      capacity = 2 ** Math.ceil(Math.log2(count))
      address = wasm.blood_alloc(capacity * 4,16) >>> 0
      if (!address) throw new Error('Not enough memory to draw the 3D scene.')
    }
    return address
  }
}

export function softwareRenderer(canvas: HTMLCanvasElement, wasm: Raster, transform: Transform) {
  const paint = canvas.getContext('2d', {alpha:false})
  if (!paint) throw new Error('This browser has no drawing context.')
  const frame = scratch(wasm), vertex = scratch(wasm), joint = scratch(wasm)
  const matrix = scratch(wasm)(16)
  return (view: Camera, width: number, height: number, objects: Object3D[]) => {
    const W = canvas.width, H = canvas.height, n = W * H
    const pixels = frame(n*2), depth = pixels+4*n
    const bones = joint(Math.max(4,...objects.map(o => o.skin?.length ?? 0)))
    const data = vertex(Math.max(...objects.flatMap(({model:{geometry}})=>[geometry.depth.length,geometry.strokes.length])))
    const memory = wasm.memory.buffer
    new Uint32Array(memory,pixels,n).fill(0xff000000)
    new Float32Array(memory,depth,n).fill(1)
    const transforms = objects.map(o => transform(view,width,height,o.pose))
    for (const lines of [0,1]) {
      for (const [i,obj] of objects.entries()) {
        const geo = obj.model.geometry
        const values = lines ? geo.strokes : geo.depth
        if (!values.length || !lines && obj.ghost) continue
        if (obj.skin) new Float32Array(memory,bones,obj.skin.length).set(obj.skin)
        new Float32Array(memory,matrix,16).set(transforms[i])
        new Float32Array(memory,data,values.length).set(values)
        wasm.raster(W,H,W/width,obj.tint ?? 0xffffff,materialIndex[geo.material],lines,obj.opacity ?? 1,obj.pen ?? 1,
          matrix,16,data,values.length,bones,obj.skin?.length ?? 0,pixels,n,depth,n)
      }
    }
    const rgba = new Uint8ClampedArray(wasm.memory.buffer,pixels,n*4)
    paint.putImageData(new ImageData(rgba,W,H),0,0)
  }
}
