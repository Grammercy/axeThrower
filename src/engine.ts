import { softwareRenderer } from './software.ts'

export type Spin = { kind: 'linked' } | { kind: 'fixed'; rate: number }

export interface Launch {
  speed: number
  distance: number
  angle: number
  grip: number
  spin: Spin
}

export interface Stop {
  kind: 'board' | 'ground' | 'miss'
  board: number
  radius: number
  center: number
  thickness: number
  lead: number
  travel: number
  point: XYZ
}

export type Throw = Launch & { stop: Stop }

export interface Camera {
  aimX: number
  aimY: number
  aimZ?: number
  cx: number
  cy: number
  scale: number
  yaw: number
  pitch: number
  perspective: number
}

export interface Pose {
  x: number
  y: number
  z: number
  size: number
  clockwise: number
}

export const origin: Pose = { x: 0, y: 0, z: 0, size: 1, clockwise: 0 }

export type XYZ = [number, number, number]
export interface Point { x: number; y: number; depth: number }

export const effects = { air:0, wood:1, plant:2, sleeve:3 }
export type Effect = keyof typeof effects

const sampleLength = 14
const capacity = 32768

function validate(wasm: WebAssembly.Exports): wasm is WebAssembly.Exports & {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(bytes: number, alignment: number): number
  blood_free(address: number, bytes: number): void
  raster(...args: number[]): void
  sample(...args: number[]): void
  snapshot(...args: number[]): void
  aim(...args: number[]): number
  contact(...args: number[]): number
  project(...args: number[]): number
  axe(ptr: number, count: number): number
  matrix(...args: number[]): void
  track(...args: number[]): void
  boom(...args: number[]): void
  sound(...args: number[]): void
  stroke(...args: number[]): void
} {
  return wasm.memory instanceof WebAssembly.Memory &&
    ['__wasm_call_ctors', 'blood_alloc', 'blood_free', 'raster', 'sample', 'snapshot', 'aim', 'contact', 'project', 'axe', 'track', 'boom', 'matrix', 'sound', 'stroke'].every(key => typeof wasm[key] === 'function')
}

export function createEngine({exports}: WebAssembly.Instance) {
  if (!validate(exports)) throw new Error('The flight module is missing a required export.')
  const wasm = exports
  wasm.__wasm_call_ctors()
  const allocate = (count: number) => {
    const ptr = wasm.blood_alloc(8 * count, 16) >>> 0
    if (!ptr) throw new Error('The flight module could not allocate its drawing buffers.')
    return ptr
  }
  const frame = allocate(32)
  const local = allocate(capacity)
  const projected = allocate(capacity)
  const audioRate = 24000
  const maxSamples = audioRate * 8
  const soundBuffer = allocate(maxSamples / 2)
  const matrixBuffer = allocate(8)
  const meshLength = wasm.axe(local, capacity)
  if (!meshLength || meshLength % 15) throw new Error('Invalid axe geometry.')
  const mesh = new Float64Array(wasm.memory.buffer, local, meshLength).slice()

  function aim(speed: number, distance: number, grip: number, spin: Spin) {
    const angle = wasm.aim(speed,distance,grip,spin.kind === 'fixed' ? spin.rate : 0)
    if (!Number.isFinite(angle)) throw new RangeError('Throw settings are outside the model range.')
    return angle
  }

  function solve(launch: Launch): Throw {
    const { speed, distance, angle, grip, spin } = launch
    const kind = wasm.contact(speed, distance, angle, grip, spin.kind === 'fixed' ? spin.rate : 0, frame, sampleLength)
    if (!kind) throw new RangeError('Throw settings are outside the model range.')
    const [board, lead, travel, radius, x, y, z, center, thickness] = new Float64Array(wasm.memory.buffer, frame, sampleLength)
    return { ...launch, stop: {
      kind: kind === 2 ? 'board' : kind === 3 ? 'ground' : 'miss',
      board, lead, travel, radius, center, thickness, point: kind === 1 ? [0, 0, 0] : [x, y, z],
    } }
  }

  function sample(launch: Launch | Throw, fraction: number) {
    const { speed, distance, angle, grip, spin } = launch
    const travel = 'stop' in launch ? launch.stop.travel : distance
    wasm.snapshot(speed, distance, angle, grip, spin.kind === 'fixed' ? spin.rate : 0, fraction, travel, frame, sampleLength)
    const [elapsed, duration, x, height, vx, vy, omega, rotation, totalRotation, finalHeight,
      weight, radiansPerMetre, peakTime, peakHeight] = new Float64Array(wasm.memory.buffer, frame, sampleLength)
    if (!Number.isFinite(elapsed)) throw new RangeError('Throw settings are outside the model range.')
    return { elapsed, duration, x, height, vx, vy, omega, rotation, totalRotation, finalHeight,
      weight, radiansPerMetre, peakTime, peakHeight }
  }

  function stroke(launch: Launch, seconds: number) {
    const { speed, angle, grip, spin } = launch
    wasm.stroke(speed, angle, grip, spin.kind === 'fixed' ? spin.rate : 0, seconds, frame, 20)
    const [x, y, turn, axeX, axeY, hipX, hipY, waist, twist, lean, stride, open, follow, releaseVx, releaseVy, handVx, handVy, axeVx, axeVy, omega] =
      new Float64Array(wasm.memory.buffer, frame, 20)
    return { x, y, turn, axeX, axeY, hipX, hipY, waist, twist, lean, stride, open, follow, releaseVx, releaseVy, handVx, handVy, axeVx, axeVy, omega }
  }

  function project(camera: Camera, vertices: ArrayLike<number>, pose: Pose = origin) {
    const { aimX, aimY, cx, cy, scale, yaw, pitch, perspective } = camera
    const { x, y, z, size, clockwise } = pose
    const n = vertices.length
    if (n > capacity || n % 3) throw new RangeError('Invalid projection buffer.')
    new Float64Array(wasm.memory.buffer, local, n).set(vertices)
    const written = wasm.project(aimX, aimY, cx, cy, scale, yaw, pitch, perspective,
      x, y, z-(camera.aimZ ?? 0), size, clockwise, local, n, projected, n)
    if (written !== n) throw new Error('Incomplete projection.')
    return new Float64Array(wasm.memory.buffer, projected, n).slice()
  }

  function points(camera: Camera, vertices: XYZ[], pose?: Pose): Point[] {
    const screen = project(camera, vertices.flat(), pose)
    return vertices.map((_, i) => ({ x: screen[i * 3], y: screen[i * 3 + 1], depth: screen[i * 3 + 2] }))
  }

  function matrix(camera: Camera, width: number, height: number, pose: Pose = origin) {
    const { aimX, aimY, cx, cy, scale, yaw, pitch, perspective } = camera
    const { x, y, z, size, clockwise } = pose
    wasm.matrix(aimX, aimY, cx, cy, scale, yaw, pitch, perspective,
      x, y, z-(camera.aimZ ?? 0), size, clockwise, width, height, matrixBuffer, 16)
    return new Float32Array(wasm.memory.buffer, matrixBuffer, 16).slice()
  }

  function track(distance: number, height: number, fraction: number) {
    wasm.track(distance, height, fraction, frame, 5)
    const [aimX, aimY, yaw, pitch, range] = new Float64Array(wasm.memory.buffer, frame, 5)
    return { aimX, aimY, yaw, pitch, range }
  }

  function boom(from: Camera, to: Camera, phase: number, crossing: boolean) {
    const z0 = from.aimZ ?? 0, z1 = to.aimZ ?? 0
    wasm.boom(phase, crossing ? Math.abs(z1-z0) : 0,
      from.yaw, from.pitch, from.perspective, from.scale, to.yaw, to.pitch, to.perspective, to.scale, frame, 5)
    const [u, yaw, pitch, perspective, scale] = new Float64Array(wasm.memory.buffer, frame, 5)
    const mix = (a:number, b:number) => a + (b-a)*u
    return { progress:u, aimX:mix(from.aimX,to.aimX), aimY:mix(from.aimY,to.aimY), aimZ:mix(z0,z1),
      cx:mix(from.cx,to.cx), cy:mix(from.cy,to.cy), yaw, pitch, perspective, scale }
  }

  function sound(effect: Effect, speed: number, rotation: number, length: number, seed = Math.random() * 2 ** 32) {
    const count = Math.min(maxSamples, Math.round(audioRate * length))
    wasm.sound(effects[effect], speed, rotation, seed, soundBuffer, count)
    return new Float32Array(wasm.memory.buffer, soundBuffer, count).slice()
  }

  const software = (canvas: HTMLCanvasElement) => softwareRenderer(canvas,wasm,matrix)
  return { mesh, aim, solve, sample, stroke, project, points, matrix, track, boom, sound, audioRate, software }
}

export type Engine = ReturnType<typeof createEngine>
export type Frame = ReturnType<Engine['sample']>
export type Stroke = ReturnType<Engine['stroke']>
