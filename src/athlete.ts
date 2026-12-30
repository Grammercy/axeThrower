import { mat3, mat4, quat, vec3 } from 'gl-matrix'
import type { Stroke, XYZ } from './engine.ts'

const plus = (a: vec3, b: vec3): XYZ => [a[0]+b[0], a[1]+b[1], a[2]+b[2]]
const minus = (a: vec3, b: vec3): XYZ => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
const times = (a: vec3, k: number): XYZ => [a[0]*k, a[1]*k, a[2]*k]
const unit = (v: vec3) => times(v, 1 / vec3.length(v))
const turn = (q: quat, v: vec3) => vec3.transformQuat([0,0,0], v, q) as XYZ
const yaw = (a: number) => quat.rotateY(quat.create(), quat.create(), a)
const roll = (a: number) => quat.rotateZ(quat.create(), quat.create(), a)
const chain = (a: quat, b: quat) => quat.mul(quat.create(), a, b)
const axis = (v: vec3, a: number) => quat.setAxisAngle(quat.create(), v, a)

function basis(direction: vec3, up: vec3) {
  const x = unit(direction)
  const z = unit(vec3.cross([0,0,0], x, up))
  const y = vec3.cross([0,0,0], z, x)
  return quat.fromMat3(quat.create(), mat3.fromValues(...x, y[0], y[1], y[2], ...z))
}

function joint(start: XYZ, end: XYZ, pole: XYZ, near: number, far: number) {
  const dir = minus(end, start)
  const reach = Math.min(vec3.length(dir), near + far - .0001)
  const u = unit(dir)
  const v = unit(minus(pole, times(u, vec3.dot(u, pole))))
  const x = (near*near - far*far + reach*reach) / (2 * reach)
  return plus(start, plus(times(u, x), times(v, Math.sqrt(Math.max(0, near*near - x*x)))))
}

type Bones = Record<string, [XYZ, XYZ]>

export function athlete(data: ArrayBuffer) {
  const [header, count, quads] = new Uint32Array(data, 0, 3)
  const bones: Bones = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 12, header)))
  const names = Object.keys(bones)
  const indices = new Map(names.map((k, i) => [k, i]))
  const start = 12 + header
  const rest = new Float32Array(data, start, count * 3)
  const links = new Uint8Array(data, start + count * 12, count * 4)
  const weights = new Uint8Array(data, start + count * 16, count * 4)
  const faces = new Uint16Array(data, start + count * 20, quads * 4)
  const materials = new Uint8Array(data, start + count * 20 + quads * 8, quads)
  const pixels = new Float32Array(4 * 256 * Math.ceil(count / 256))
  const palette = new Float32Array(names.length * 16)
  const head = (key: string) => bones[key][0]
  const bone = (key: string) => minus(bones[key][1], bones[key][0])
  const length = (key: string) => vec3.length(bone(key))
  const matrices = names.map((_, i) => palette.subarray(i * 16, (i + 1) * 16))
  const matrix = (key: string) => matrices[indices.get(key)!]
  function bind(key: string, origin: XYZ, rotation: quat) {
    const m = matrix(key)
    mat4.fromRotationTranslation(m, rotation, origin)
    mat4.translate(m, m, times(head(key), -1))
    return plus(origin, turn(rotation, bone(key)))
  }
  function at(key: string, point: XYZ) {
    return vec3.transformMat4([0,0,0], point, matrix(key)) as XYZ
  }
  function link(key: string, from: XYZ, to: XYZ) {
    const delta = minus(to, from)
    const rot = quat.rotationTo(quat.create(), unit(bone(key)), unit(delta))
    bind(key, from, rot)
  }
  function skin() {
    for (let i = 0; i < count; i++) {
      const x = rest[3*i], y = rest[3*i+1], z = rest[3*i+2]
      let a = 0, b = 0, c = 0
      for (let j = 4*i; j < 4*i + 4 && weights[j]; j++) {
        const k = 16 * links[j], w = weights[j]
        a += w * (palette[k] * x + palette[k+4] * y + palette[k+8] * z + palette[k+12])
        b += w * (palette[k+1] * x + palette[k+5] * y + palette[k+9] * z + palette[k+13])
        c += w * (palette[k+2] * x + palette[k+6] * y + palette[k+10] * z + palette[k+14])
      }
      pixels[4*i] = a/255
      pixels[4*i+1] = b/255
      pixels[4*i+2] = c/255
    }
  }

  function hand(side: 'r' | 'l', wrist: XYZ, rotation: quat, curl: number) {
    const key = 'hand_' + side
    bind(key, wrist, rotation)
    const up = turn(rotation, unit(minus(head('index_01_' + side), head('pinky_01_' + side))))
    const sign = side === 'r' ? 1 : -1
    for (const finger of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
      const ids = [1,2,3].map(i => finger + '_0' + i + '_' + side)
      let position = at(key, head(ids[0]))
      for (let j = 0; j < 3; j++) {
        const amount = finger === 'thumb' ? [-.04, -.55, -.99][j] : [1.33, 2.43, 3.25][j]
        const q = chain(axis(up, sign * curl * amount), rotation)
        position = bind(ids[j], position, q)
      }
    }
  }

  const gripBasis = basis(minus(head('middle_01_r'), head('hand_r')), minus(head('index_01_r'), head('pinky_01_r')))
  const palm = quat.invert(quat.create(), gripBasis)

  function pose(p: Stroke) {
    const waist = yaw(p.waist)
    const chest = chain(yaw(p.twist), roll(-p.lean))
    const hip: XYZ = [p.hipX, p.hipY, -.184]
    let back = bind('pelvis', hip, waist)
    back = bind('spine_01', back, quat.slerp(quat.create(), waist, chest, .38))
    back = bind('spine_02', back, quat.slerp(quat.create(), waist, chest, .72))
    bind('spine_03', back, chest)
    const neck = at('spine_03', head('neck_01'))
    const skull = bind('neck_01', neck, chain(yaw(p.twist * .36), roll(-p.lean * .55)))
    bind('head', skull, chain(yaw(-.055), roll(-.05 - p.lean * .18)))

    const legs = []
    for (const side of ['r','l'] as const) {
      const right = side === 'r'
      const thigh = 'thigh_' + side, calf = 'calf_' + side, foot = 'foot_' + side
      const high = at('pelvis', head(thigh))
      const step = Math.sin(Math.PI * p.stride)
      const load = Math.max(0, Math.min(1, (p.twist+.455)/.80))
      const rise = p.stride*load*load*(3-2*load)
      const sole = right ? chain(yaw(-.31), roll(-.76*rise)) : chain(yaw(.095), roll(.16*step))
      const heel = minus(turn(yaw(-.31),bone(foot)), turn(sole,bone(foot)))
      const ankle: XYZ = right
        ? plus([-1.002, .0913, .039],heel)
        : [-.581 + .283 * p.stride, .0913 + .078 * step, -.372]
      const knee = joint(high, ankle, [1,0,right ? .48 : -.25], length(thigh), length(calf))
      legs.push({ high, knee, ankle })
      link(thigh, high, knee)
      link(calf, knee, ankle)
      const toes = bind(foot, ankle, sole)
      bind('ball_' + side, toes, right ? yaw(-.31) : sole)
    }

    function shoulder(side: 'r' | 'l') {
      const key = 'clavicle_' + side
      const lift = 1 - p.follow * .85
      const shrug = chain(yaw(.20 * lift), axis([1,0,0], -.395 * lift))
      return bind(key, at('spine_03', head(key)), side === 'r' ? chain(chest, shrug) : chest)
    }
    const left = shoulder('l')
    const leftHand: XYZ = [left[0] + .238 - .332 * p.follow - .16 * p.stride, left[1] - .413, left[2] - .121]
    const leftElbow = joint(left, leftHand, [-.83,-.2,-.51], length('upperarm_l'), length('lowerarm_l'))
    link('upperarm_l', left, leftElbow)
    link('lowerarm_l', leftElbow, leftHand)
    const aim = unit(minus(leftHand, leftElbow))
    const leftPalm = quat.rotationTo(quat.create(), unit(minus(head('middle_01_l'), head('hand_l'))), aim)
    hand('l', leftHand, leftPalm, .22)

    const pivot = shoulder('r')
    const grip: XYZ = [p.x, p.y, 0]
    const pitch = roll(.395 - p.turn)
    const wrist = plus(grip, turn(pitch, [-.083,-.014,.024]))
    const reach = minus(wrist, pivot)
    const elbow = joint(pivot, wrist, [reach[1], -reach[0], .148], length('upperarm_r'), length('lowerarm_r'))
    link('upperarm_r', pivot, elbow)
    const palmTurn = chain(pitch, palm)
    const arm = unit(minus(wrist, elbow))
    const along = quat.rotationTo(quat.create(), unit(turn(palmTurn, minus(head('middle_01_r'), head('hand_r')))), arm)
    const free = quat.slerp(quat.create(), palmTurn, chain(along, palmTurn), .82 * p.open)
    const adjust = quat.rotationTo(quat.create(), unit(turn(free, bone('lowerarm_r'))), arm)
    bind('lowerarm_r', elbow, chain(adjust, free))
    hand('r', wrist, free, 1 - .85 * p.open)
    return { pivot, elbow, wrist, grip, hip, left, leftElbow, leftHand, neck, legs }
  }

  return { count, faces, materials, pixels, pose, skin }
}

export type Athlete = ReturnType<typeof athlete>
export type Joints = ReturnType<Athlete['pose']>

export function elbowFlexion({ pivot, elbow, wrist }: Joints) {
  return vec3.angle(minus(elbow, pivot), minus(wrist, elbow))
}
