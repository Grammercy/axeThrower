import { clamp, type XY } from './drawing'
import { get, selectOne } from './dom'
import type { Camera, Engine } from './engine'

export type Lens = 'track' | 'wide' | 'side' | 'overhead'
export type Layers = Record<'path' | 'ghosts' | 'vectors' | 'joints' | 'floor' | 'dimensions', boolean>
export type Drag = { cursor: string; move(point: XY): void; end?(): void }
type SceneCamera = Required<Camera> & { light:number[] }
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

export function cameraControls(canvas: HTMLCanvasElement, repaint: () => void, pick: (p: XY) => Drag | null, boom: Engine['boom']) {
  let lens: Lens = 'wide'
  let focus = 1
  let rendered: SceneCamera | undefined, frozen: SceneCamera | undefined
  let tween: { start: number; from: SceneCamera; crossing: boolean } | undefined
  let raf = 0, last = 0, drag: Drag | null = null
  const points = new Map<number, XY>()
  const zero = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0 }
  const view = { ...zero }, goal = { ...zero }
  const keys = Object.keys(zero) as (keyof typeof zero)[]
  const ease = () => { if (!raf) raf = requestAnimationFrame(move) }

  function move(now: number) {
    const dt = clamp(now - last, 4, 45)
    last = now
    const k = reduceMotion.matches ? 1 : 1 - Math.exp(-dt / (points.size ? 20 : 65))
    let active = false
    for (const key of keys) {
      const remaining = goal[key] - view[key]
      if (Math.abs(remaining) < .00012) view[key] = goal[key]
      else { view[key] += remaining * k; active = true }
    }
    repaint()
    raf = active || tween ? requestAnimationFrame(move) : 0
  }

  function sample(base: Camera, focusZ: number): SceneCamera {
    const light = [0,1,2].map(i=>lens==='track' && !frozen && i!==focus ? .47 : 1)
    let cam:SceneCamera = { ...base, aimZ:lens==='track' ? focusZ : 0, ...frozen, light }
    cam.scale *= view.zoom
    cam.cx += view.panX * canvas.clientWidth
    cam.cy += view.panY * canvas.clientHeight
    cam.yaw += view.yaw
    cam.pitch = clamp(cam.pitch + view.pitch, -.81, Math.PI/2)
    if (tween) {
      const {start,from,crossing} = tween
      const duration = crossing ? 780 + 84*Math.abs(cam.aimZ-from.aimZ) : 960
      const u = (performance.now() - start) / duration
      if (u >= 1 || reduceMotion.matches) tween = undefined
      else {
        const {progress,...position} = boom(from,cam,u,crossing)
        cam = { ...position, light:light.map((value,i)=>from.light[i]+(value-from.light[i])*progress) }
      }
    }
    rendered = cam
    return cam
  }

  function markFocus() {
    document.querySelectorAll<HTMLButtonElement>('.follow').forEach((button,i)=>{
      const active=lens==='track' && focus===i && !frozen
      button.setAttribute('aria-pressed',String(active))
      button.title=active ? 'Back to overview' : 'Track throw '+(i+1)
    })
  }

  function name(mode: Lens) {
    const active = document.querySelector<HTMLButtonElement>(`[data-lens="${mode}"]`)!
    selectOne(get('camera-menu'), active)
    get('camera-label').textContent = active.textContent
  }

  function choose(mode: Lens, animate = true) {
    const crossing = lens==='track' && mode==='track'
    const moving = mode!==lens || crossing || frozen || view.zoom!==1 || tween
    tween = rendered && moving && !reduceMotion.matches && animate
      ? { start: performance.now(), from: rendered, crossing } : undefined
    lens = mode
    name(lens)
    frozen = undefined
    markFocus()
    Object.assign(view, zero)
    Object.assign(goal, zero)
    ease()
  }
  name(lens)
  const modes: Lens[] = ['wide', 'track', 'side', 'overhead']
  for (const mode of modes) {
    document.querySelector<HTMLButtonElement>(`[data-lens="${mode}"]`)!.onclick = () => choose(mode)
  }
  function track(i: number) {
    if (lens==='track' && focus===i && !frozen) return choose('wide')
    focus=i
    choose('track')
  }
  const recenter = () => choose('wide')
  canvas.ondblclick = recenter
  canvas.oncontextmenu = e => e.preventDefault()

  function detach() {
    if (!rendered || frozen) return
    frozen = { ...rendered }
    markFocus()
    tween = undefined
    Object.assign(goal, zero)
    Object.assign(view, zero)
    get('camera-label').textContent = 'Orbit'
    for (const el of get('camera-menu').querySelectorAll('button')) el.setAttribute('aria-pressed', 'false')
  }
  function orbit(dx: number, dy: number) {
    if (lens!=='track' || tween) detach()
    const pitch = (rendered?.pitch ?? 0) - view.pitch
    goal.yaw += dx
    goal.pitch = clamp(goal.pitch + dy, -.81 - pitch, Math.PI / 2 - pitch)
    ease()
  }
  function zoom(factor: number) {
    goal.zoom = clamp(goal.zoom * factor, .42, 3.8)
    ease()
  }
  canvas.onwheel = e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? .038 : .0015))) }
  function pointer(e: PointerEvent) {
    const box = canvas.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId)
    const start = pointer(e)
    points.set(e.pointerId, start)
    if (points.size === 1 && !e.shiftKey && e.button === 0) drag = pick(start)
    else { drag?.end?.(); drag = null }
    canvas.style.cursor = drag?.cursor ?? 'grabbing'
  }
  canvas.onpointermove = e => {
    const point = points.get(e.pointerId)
    const next = pointer(e)
    if (!point) { canvas.style.cursor = pick(next)?.cursor ?? 'grab'; return }
    const dx = next.x - point.x, dy = next.y - point.y
    if (points.size === 2) {
      const other = [...points.values()].find(p => p !== point)!
      const was = Math.hypot(point.x - other.x, point.y - other.y)
      const now = Math.hypot(next.x - other.x, next.y - other.y)
      if (was > 4 && now > 4) zoom(now / was)
    } else if (drag) drag.move(next)
    else if (e.buttons === 2 || e.shiftKey || e.buttons === 4) {
      detach()
      goal.panX = clamp(goal.panX + dx / canvas.clientWidth, -1, 1)
      goal.panY = clamp(goal.panY + dy / canvas.clientHeight, -1, 1)
      ease()
    } else if (dx || dy) orbit(dx * .006, dy * .005)
    Object.assign(point, next)
  }
  const endDrag = (e: PointerEvent) => {
    points.delete(e.pointerId)
    drag?.end?.()
    drag = null
    canvas.style.cursor = 'grab'
  }
  canvas.onlostpointercapture = endDrag
  canvas.onpointerup = endDrag
  canvas.onpointercancel = endDrag
  canvas.onkeydown = e => {
    switch (e.key) {
      case 'ArrowLeft': orbit(-.12, 0); break
      case 'ArrowRight': orbit(.12, 0); break
      case 'ArrowUp': orbit(0, .1); break
      case 'ArrowDown': orbit(0, -.1); break
      case '=': case '+': zoom(1.17); break
      case '-': zoom(1 / 1.17); break
      default: return
    }
    e.preventDefault()
    e.stopPropagation()
  }
  return {
    get lens() { return lens }, get focus() { return focus }, get manual() { return !!frozen },
    sample, choose, track, recenter, cycle: () => choose(modes[(modes.indexOf(lens) + 1) % modes.length]),
  }
}

export type Rig = ReturnType<typeof cameraControls>
