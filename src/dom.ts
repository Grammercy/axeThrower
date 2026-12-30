import {
  ChevronDown, CircleQuestionMark,
  Layers, Link2, Lock, Maximize, Minimize, Pause, Play, RotateCcw,
  Volume2, VolumeX, X, createElement,
} from 'lucide'

const glyphs = {
  volume: Volume2, silent: VolumeX, expand: Maximize, collapse: Minimize, help: CircleQuestionMark,
  down: ChevronDown, play: Play, pause: Pause, reset: RotateCcw,
  link: Link2, lock: Lock, layers: Layers, close: X,
}
type Glyph = keyof typeof glyphs

export function get<E extends HTMLElement = HTMLElement>(id: string) {
  const el = document.getElementById(id)
  if (!el) throw new Error('Missing element #' + id)
  return el as E
}

export function icon(el: HTMLElement, name: Glyph) {
  const svg = createElement(glyphs[name], { 'aria-hidden': 'true', class: 'glyph-' + name })
  el.replaceChildren(svg)
}

export function icons(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-icon]')) {
    const key = el.dataset.icon
    if (key && Object.hasOwn(glyphs, key)) icon(el, key as Glyph)
  }
}

export function selectOne(root: HTMLElement, active: HTMLElement, selector='button') {
  for (const el of root.querySelectorAll(selector)) el.setAttribute('aria-pressed', String(el === active))
}

export function setTrack(input: HTMLInputElement) {
  const proportion = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))
  input.parentElement?.style.setProperty('--pos', proportion * 100 + '%')
}

export function dropdowns() {
  const menus = document.querySelectorAll<HTMLElement>('.dropdown')
  let close = () => {}
  for (const group of menus) {
    const trigger = group.querySelector('button')!
    const menu = group.querySelector<HTMLElement>('.menu')!
    trigger.onclick = () => {
      const expand = menu.hidden
      close()
      if (!expand) return
      menu.hidden = false
      trigger.setAttribute('aria-expanded', 'true')
      close = () => {
        trigger.setAttribute('aria-expanded', 'false')
        menu.hidden = true
        close = () => {}
      }
    }
    menu.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('button')) {
        close()
        if (event.isTrusted && !event.detail) trigger.focus({ preventScroll: true })
      }
    })
    group.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        close()
        trigger.focus()
      }
      if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
      if (event.target instanceof HTMLInputElement) return
      event.preventDefault()
      if (menu.hidden) trigger.click()
      const items = Array.from(menu.querySelectorAll<HTMLElement>('button,input'))
      const current = items.findIndex(item => item === document.activeElement)
      items[(current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    })
    group.addEventListener('focusout', event => {
      if (event.relatedTarget instanceof Node && !group.contains(event.relatedTarget) && !menu.hidden) close()
    })
  }
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Element && !event.target.closest('.dropdown')) close()
  })
  document.addEventListener('keydown', event => { if (event.key === 'Escape') close() })
  return () => close()
}

let statusTimer = 0
export function message(text: string) {
  const status = get('status')
  status.textContent = text
  status.hidden = false
  clearTimeout(statusTimer)
  statusTimer = window.setTimeout(() => { status.hidden = true }, 2000)
}
