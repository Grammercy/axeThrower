import type { Athlete } from './athlete'
import { palette } from './palette.ts'
import type { Engine, XYZ, Stop, Pose } from './engine'
import { tau } from './drawing.ts'

export function rgb(hex: number): XYZ {
  return [(hex >>> 16) / 255, ((hex >>> 8) & 255) / 255, (hex & 255) / 255]
}

export class Geometry {
  readonly material: keyof typeof materialIndex

  constructor(material: keyof typeof materialIndex = 'flat') {
    this.material = material
  }
  readonly depth: number[] = []
  readonly strokes: number[] = []

  quad(a:XYZ,b:XYZ,c:XYZ,d:XYZ) {
    this.depth.push(...a,...b,...c,...a,...c,...d)
  }

  line(a: XYZ, b: XYZ, tint: number, width = 1, opacity = 1, oppositeA: XYZ = a, oppositeB: XYZ = b) {
    this.strokes.push(...a, ...b, ...oppositeA, ...oppositeB, ...rgb(tint), opacity, width)
  }

  lineStrip(points: XYZ[], tint: number, width = 1, opacity = 1) {
    for (let i = 1; i < points.length; i++) this.line(points[i - 1], points[i], tint, width, opacity)
  }
}

export const materialIndex = { flat: 0, brass: 1, body: 2, timber: 3 }

export class Model {
  geometry: Geometry
  constructor(geometry = new Geometry()) { this.geometry = geometry }
  set(geometry: Geometry) { this.geometry = geometry }
}

export interface Object3D {
  model: Model
  pose?: Pose
  skin?: Float32Array
  tint?: number
  opacity?: number
  ghost?: boolean
  pen?: number
}

interface Edge {
  a: XYZ
  b: XYZ
  c: XYZ
  d?: XYZ
  ink: number
  width: number
}

export function axeModel(engine: Engine) {
  const geo = new Geometry('brass')
  const { mesh } = engine
  const edges = new Map<string, Edge>()
  const vertex = (i: number): XYZ => [mesh[i], mesh[i + 1], mesh[i + 2]]
  const id = (p: XYZ) => p.map(x => Math.round(x * 1e6)).join(',')
  for (let i = 0; i < mesh.length; i += 15) {
    const v = [vertex(i + 3), vertex(i + 6), vertex(i + 9), vertex(i + 12)]
    geo.quad(v[0], v[1], v[2], v[3])
    for (let j = 0; j < 4; j++) {
      const a = v[j], b = v[(j + 1) % 4], c = v[(j + 2) % 4]
      const keyA = id(a), keyB = id(b)
      if (keyA === keyB) continue
      const key = keyA < keyB ? keyA + '/' + keyB : keyB + '/' + keyA
      const previous = edges.get(key)
      if (previous) previous.d = c
      else edges.set(key, { a, b, c, ink: mesh[i + 1], width: mesh[i + 2] })
    }
  }
  for (const { a, b, c, d, ink, width } of edges.values()) {
    geo.line(a, b, ink, width, width > .8 ? .8 : .53, c, d ?? c)
  }
  return geo
}


export function athleteModel(figure: Athlete) {
  const geo = new Geometry('body')
  const edges = new Map<number, number>()
  const { faces, count, materials } = figure
  const index = (i: number): XYZ => [i,0,0]
  for (let i = 0; i < faces.length; i += 4) {
    const slot = materials[i / 4]
    geo.quad(index(faces[i]), index(faces[i+1]), index(faces[i+2]), index(faces[i+3]))
    for (let j = 0; j < 4; j++) {
      const a = faces[i + j], b = faces[i + (j+1)%4], c = faces[i + (j+2)%4]
      if (a === b) continue
      const key = Math.min(a,b)*count + Math.max(a,b)
      const offset = edges.get(key)
      if (offset === undefined) {
        edges.set(key, geo.strokes.length + 9)
        geo.line(index(a), index(b), 0xffffff, slot === 1 ? .74 : .53, slot === 1 ? .81 : .66, index(c), index(c))
      } else geo.strokes[offset] = c
    }
  }
  return geo
}

function box(geo: Geometry, a: XYZ, b: XYZ, ink: number, opacity = .8) {
  const p = (i: number): XYZ => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]
  for (const axis of [1,2,4]) {
    const next = axis === 4 ? 1 : 2 * axis
    for (let i = 0; i < 8; i++) {
      if (!(i & axis)) geo.line(p(i), p(i+axis), ink, .85, opacity)
      if (!(i & (axis + next))) geo.quad(p(i), p(i+axis), p(i+axis+next), p(i+next))
    }
  }
}

export function boardModel(stop: Stop) {
  const geo = new Geometry('timber')
  const { center: y, thickness: depth, radius: r } = stop
  const n = 7, plank = 2*r/n
  for (const sign of [-1,1]) {
    const z = sign * (r - .089)
    box(geo, [depth,0,z-.041], [depth+.091,y+r-.065,z+.041], 0x788ead)
    box(geo, [depth-.23,.001,z-.054], [depth+.54,.069,z+.054], 0x8291a7)
    const h = y + sign * (r - .096)
    box(geo, [depth,h-.045,-r], [depth+.063,h+.045,r], 0x788599)
  }
  for (let i = 0; i < n; i++) {
    const z = -r + plank * i
    box(geo, [0,y-r,z+.001], [depth,y+r,z+plank-.001], 0x7891b2, .73)
    for (const sign of [-1,1]) {
      for (const u of [.24,.76]) {
        const c = y + sign * (r - .06)
        const screw = (t: number): XYZ => [-.001,c+.005*Math.cos(t),z+plank*u+.005*Math.sin(t)]
        for (let j=0; j<8; j++) geo.line(screw(tau*j/8), screw(tau*(j+1)/8), 0x8b9eb8, .88, .83)
      }
    }
  }
  const ring = (radius: number, t: number): XYZ => [-.002, y + radius * Math.sin(t), radius * Math.cos(t)]
  for (let i=0; i<144; i++) {
    const t = i*tau/144, u = (i+1)*tau/144
    for (const radius of [.496,.372,.248,.124,.048]) {
      const color = radius <= .124 ? palette.gold : 0xd4e4f8
      geo.line(ring(radius,t), ring(radius,u), color, radius <= .124 ? 1.7 : 1.36, radius <= .124 ? 1 : .84)
      if (radius === .496) geo.line(ring(radius+.009,t),ring(radius+.009,u),color,.64,.75)
    }
  }
  return geo
}

export function floorModel(stop:Stop,half:number) {
  const geo=new Geometry()
  const front=-.2, far=stop.board, back=-1.56
  for (const z of [-half,half]) {
    geo.line([back,0,z],[far+.59,0,z],0x597393,.86,.75)
    geo.line([front-.04,0,z],[front+.04,0,z],0x8494ac,1.3)
    for (let k=0;k<=Math.round((far-stop.lead)*10);k++) {
      const major=k%10===0, x=stop.lead+k/10
      geo.line([x,0,z],[x,0,z*(major?.865:.957)],0x859fbc,major?1.17:.73,major?.82:.46)
    }
  }
  for (const x of [front,far]) geo.line([x,0,-half],[x,0,half],0x7c91a9,1.15,.85)
  for (let x=-1.5;x<far+.51;x+=.5) {
    for (const z of [-.5,0,.5]) {
      geo.line([x,0,z-.028],[x,0,z+.028],0x758caf,.78,.59)
      geo.line([x-.028,0,z],[x+.028,0,z],0x758caf,.78,.59)
    }
  }
  return geo
}

export function xyArc(geo: Geometry, start: number, end: number, r: number, color: number, width: number, opacity: number) {
  const n = Math.ceil(Math.abs(end - start) * 22)
  const arc = Array.from({ length: n + 1 }, (_, i): XYZ => {
    const t = start + (end - start) * i / n
    return [r * Math.cos(t), r * Math.sin(t), 0]
  })
  geo.lineStrip(arc, color, width, opacity)
}

export function arrowHead(geo: Geometry, [x, y, z]: XYZ, angle: number, size: number, color: number, plane: 'floor' | 'vertical' | 'both' = 'vertical') {
  const u = Math.cos(angle) * size, v = Math.sin(angle) * size
  const end: XYZ = [x, y, z], mid: XYZ = [x - u * .79, y - v * .79, z]
  for (const sign of [-1, 1]) {
    const wing = (edge: XYZ) => {
      geo.line(mid, edge, color, .92)
      geo.line(end, edge, color, .92)
    }
    if (plane !== 'floor') wing([x - u + sign * v * .34, y - v - sign * u * .34, z])
    if (plane !== 'vertical') wing([x - u, y - v, z + sign * size * .34])
  }
}
