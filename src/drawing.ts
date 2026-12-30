import { palette, hex } from './palette.ts'
import type { Point } from './engine'

export type Pen = CanvasRenderingContext2D
export type XY = Pick<Point, 'x' | 'y'>
export const tau = 2 * Math.PI
export const radians = Math.PI / 180
export const deg = (angle: number) => angle / radians
export const degrees = (radians: number) => (Math.round(deg(radians) * 10 + 1e-9) / 10) + "°"
export const accent = hex(palette.vermilion)
export const light = hex(palette.chalk)
export const muted = '#98a7bc'
export const velocity = hex(palette.mint)
export const mono = (size: number) => `450 ${size}px 'Paper Mono', monospace`
export const math = (size: number) => mono(Math.round(size*.87))
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

export function sizeCanvas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser does not support canvas drawing.')
  const { width, height } = canvas.getBoundingClientRect()
  const ratio = clamp(window.devicePixelRatio, 1.5, 3)
  const w = Math.round(width * ratio), h = Math.round(height * ratio)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.lineJoin = 'round'
  return { ctx, width, height, ratio }
}

export function path(c: Pen, points: XY[], color: string | CanvasGradient, width = 1, fill?: string) {
  if (!points.length) return
  c.beginPath()
  c.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y)
  if (fill) {
    c.closePath()
    c.fillStyle = fill
    c.fill()
  }
  if (width) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
}

export function line(c: Pen, a: XY, b: XY, color: string | CanvasGradient, width = 1) {
  path(c, [a, b], color, width)
}

export function dot(c: Pen, p: XY, r: number, fill: string, stroke = '', width = 1) {
  c.beginPath()
  c.arc(p.x, p.y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = width
    c.stroke()
  }
}

export function label(c: Pen, p: XY, value: string, color = light, font = mono(12), align: CanvasTextAlign = 'center', halo = false) {
  c.font = font
  c.textAlign = align
  c.textBaseline = 'middle'
  if (halo) {
    c.strokeStyle = '#000000de'
    c.lineWidth = 4
    c.strokeText(value, p.x, p.y)
  }
  c.fillStyle = color
  c.fillText(value, p.x, p.y)
}

export function tip(c: Pen, a: XY, b: XY, color: string, size = 9) {
  const angle = Math.atan2(b.y - a.y, b.x - a.x)
  const u = Math.cos(angle) * size, v = Math.sin(angle) * size
  path(c, [
    b, { x: b.x - u + v * .36, y: b.y - v - u * .36 },
    { x: b.x - u * .78, y: b.y - v * .78 },
    { x: b.x - u - v * .36, y: b.y - v + u * .36 },
  ], color, 0, color)
}

export function arrow(c: Pen, a: XY, b: XY, color: string, width = 1.4, head = 10) {
  line(c, a, b, color, width)
  tip(c, a, b, color, head)
}

export function reticle(c: Pen, p: XY, color: string, radius = 5) {
  dot(c, p, radius, '#000000', color, 1.4)
  dot(c, p, Math.max(1.7, radius * .4), color)
}

export function polar(p: XY, radius: number, theta: number): XY {
  return { x: p.x + radius * Math.cos(theta), y: p.y + radius * Math.sin(theta) }
}
