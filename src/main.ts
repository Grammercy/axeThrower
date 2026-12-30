import initialize from './flight.wasm?init'
import { guide } from './guide'
import './style.css'
import { createAudio } from './audio'
import { createAxe } from './axe'
import { cameraControls, reduceMotion, type Layers } from './camera'
import { setupControls, type Setting } from './controls'
import { dropdowns, get, icon, icons, message, selectOne } from './dom'
import { clamp } from './drawing'
import { hex } from './palette'
import { createEngine, type Engine } from './engine'
import { compareThrows, defaults, type Alignment, type Settings } from './synchrony'
import { world } from './world'
import { drawRuler } from './ruler'

type State = 'playing' | 'paused' | 'holding'

function run(engine:Engine) {
  icons()
  dropdowns()
  const canvas = get<HTMLCanvasElement>('marks')
  const time = get<HTMLInputElement>('time')
  const ruler = get<HTMLCanvasElement>('ruler')
  const alignment = get('alignment'), clock = get('clock')
  const play = get('play'), mute = get('sound'), loopButton = get('loop')
  const audio = createAudio(engine)
  const viewport = world(get('gl'),canvas,engine,adjust,seek,paint)
  const camera = cameraControls(canvas,()=>{ if (state!=='playing') paint() },viewport.pick,engine.boom)
  const layers:Layers = { ghosts:false, vectors:true, path:true, floor:true, joints:true, dimensions:true }
  let settings = defaults()
  let sequence = compareThrows(engine,settings,'time')
  let fraction = 0
  let state:State = 'paused'
  let rate = .2, loop = false, sound = true
  let animation = 0, startAt = 0, holdTimer = 0
  let shift: {from:number, amount:number, start:number, duration:number, frame:number} | undefined
  const axe = createAxe(engine)
  const controls = setupControls(axe,adjust,camera.track)
  const subject = () => camera.lens==='track' && !camera.manual ? camera.focus : 1
  const sampleFigures=guide(engine,axe,()=>sequence,subject,pause)
  const elapsed = () => {
    const value = sequence.duration*fraction-sequence.lead
    return Math.abs(value)<1e-8 ? 0 : value
  }

  function paint() {
    const t = elapsed()
    const axis = sequence.timeline(t,shift?.amount)
    const moments = sequence.sample(t,axis.mix)
    viewport.draw(sequence,moments,camera,layers,state==='playing' && fraction<1)
    controls.paint(moments)
    sampleFigures(moments[subject()])
    drawRuler(ruler,sequence,axis)
    const {mix,phase} = axis
    const meters = mix>=.5
    const winding = meters && phase<0
    const seconds = phase<0 ? t : phase*sequence.timeSpan
    const text = winding ? Math.round(100*(1+phase)).toString() : meters ? (sequence.travel*phase).toFixed(2) : seconds.toFixed(3)
    alignment.style.setProperty('--mix',String(mix))
    clock.style.opacity=String(Math.min(1,Math.abs(2*mix-1)*2))
    get('milestones').style.setProperty('--cue-alpha',String(1-Math.abs(sequence.blend-mix)))
    get('release').style.left = 100*axis.zero+'%'
    get('elapsed').textContent = text.replace('-','−')
    get('clock-unit').textContent = winding ? '%' : meters ? 'm' : 's'
    time.value = String(Math.round(fraction*10000))
    time.setAttribute('aria-valuetext',text+(winding ? ' percent of wind-up' : meters ? ' metres' : ' seconds'))
  }

  function milestones() {
    const marks=get('milestones')
    marks.replaceChildren()
    const add=(fraction:number,tint:string,name:string)=>{
      const button=document.createElement('button')
      button.className=sequence.alignment==='distance'?'cue midpoint':'cue'
      button.style.left=fraction*100+'%'
      button.style.color=tint
      button.title=name
      button.setAttribute('aria-label',name)
      button.onclick=()=>seek(fraction)
      marks.append(button)
    }
    if (sequence.alignment==='distance') {
      const half=settings.distance/2
      add((sequence.lead+half/sequence.reference)/sequence.duration,'var(--text)','Compare at '+half.toFixed(2)+' m')
    } else {
      const hits=new Set<number>()
      for (const [i,t] of sequence.trials.entries()) {
        if (hits.has(t.shot.speed)) continue
        hits.add(t.shot.speed)
        add(sequence.seek(i,t.end.duration),hex(t.color),t.shot.speed+' m/s impact · '+t.end.duration.toFixed(3)+' s')
      }
    }
  }

  function sync() {
    milestones()
    time.setAttribute('aria-label',sequence.alignment==='distance' ? 'Horizontal travel' : 'Time')
    const warning = get('reversal')
    const reversed = settings.spin.kind==='fixed' ? sequence.trials.filter(t=>engine.stroke(t.shot,0).handVx<0) : []
    warning.hidden = !reversed.length
    if (reversed.length) warning.textContent = reversed.map(t=>t.shot.speed).join(' & ')+' m/s · Hand moves back'
    controls.update(settings,sequence)
    paint()
    playState(state)
  }

  function cancelShift() {
    if (shift) cancelAnimationFrame(shift.frame)
    shift = undefined
  }

  function shiftFrame() {
    if (!shift) return
    const u = clamp((performance.now()-shift.start)/shift.duration,0,1)
    if (u>=1 || reduceMotion.matches) {
      shift = undefined
      paint()
      if (state==='playing') start()
      return
    }
    const ease = u*u*u*(10+u*(6*u-15))
    shift.amount = shift.from+(sequence.blend-shift.from)*ease
    paint()
    shift.frame = requestAnimationFrame(shiftFrame)
  }

  function change(next:Settings,alignment:Alignment=sequence.alignment,animate=false) {
    const from=shift?.amount ?? sequence.blend
    const resume=animate && state==='playing'
    cancelShift()
    pause()
    const at=elapsed()
    const phase=at/(at<0?sequence.lead:sequence.span)
    settings=next
    sequence=compareThrows(engine,next,alignment)
    fraction=clamp((sequence.lead+phase*(phase<0 ? sequence.lead : sequence.span))/sequence.duration,0,1)
    if (animate && !reduceMotion.matches && from!==sequence.blend) {
      const duration = 680*Math.sqrt(Math.abs(sequence.blend-from))
      shift = {from,amount:from,start:performance.now(),duration,frame:requestAnimationFrame(shiftFrame)}
    }
    sync()
    if (resume) start()
  }

  function adjust(key:Setting,value:number) {
    if (typeof key==='number') {
      if (settings.speeds[key]===value) return
      const speeds:Settings['speeds'] = [...settings.speeds]
      speeds[key]=value
      change({...settings,speeds})
    } else if (settings[key]!==value) change({...settings,[key]:value})
  }

  function soundStart() {
    if (sound && !shift) audio.start(sequence,elapsed(),rate)
  }

  function playState(next: State) {
    state = next
    const live = next !== 'paused'
    const title = live ? 'Pause' : fraction >= 1 ? 'Replay' : 'Play'
    icon(play,live ? 'pause' : 'play')
    play.title = title + ' (Space)'
    play.setAttribute('aria-label',title)
  }

  function pause() {
    cancelAnimationFrame(animation)
    clearTimeout(holdTimer)
    audio.stop()
    playState('paused')
  }

  function nextFrame(now: number) {
    fraction = clamp((now-startAt)*rate / (1000*sequence.duration),0,1)
    paint()
    if (fraction < 1) animation = requestAnimationFrame(nextFrame)
    else if (loop) {
      playState('holding')
      holdTimer = window.setTimeout(start,850)
    } else playState('paused')
  }

  function start() {
    if (shift) return playState('playing')
    if (fraction >= 1-.000001) fraction = 0
    cancelAnimationFrame(animation)
    clearTimeout(holdTimer)
    soundStart()
    playState('playing')
    startAt = performance.now() - sequence.duration*fraction/rate*1000
    animation = requestAnimationFrame(nextFrame)
  }

  function seek(value: number) {
    cancelShift()
    fraction = clamp(value,0,1)
    pause()
    paint()
  }
  const toggle = () => state === 'paused' ? start() : pause()
  play.onclick = toggle
  time.oninput = () => seek(time.valueAsNumber / 10000)
  get('release').onclick = () => seek(sequence.lead/sequence.duration)
  loopButton.onclick = () => {
    loop = !loop
    loopButton.setAttribute('aria-pressed',String(loop))
    if (state === 'holding' && !loop) pause()
  }
  mute.onclick = () => {
    sound = !sound
    mute.setAttribute('aria-pressed',String(sound))
    mute.title = sound ? 'Mute sound (M)' : 'Enable sound (M)'
    icon(mute,sound ? 'volume' : 'silent')
    if (!sound) audio.stop()
    if (sound && state === 'playing') soundStart()
  }
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-rate]')) {
    el.onclick = () => {
      rate = Number(el.dataset.rate)
      selectOne(get('rate-menu'),el,'[data-rate]')
      get('slowmo').textContent = rate + '×'
      if (state === 'playing') start()
    }
  }
  get('sync').onclick = () => { if (sequence.alignment!=='distance') change(settings,'distance',true) }
  get('by-time').onclick = () => { if (sequence.alignment!=='time') change(settings,'time',true) }
  get('spin').onclick = () => change({...settings,spin:settings.spin.kind==='linked'
    ? {kind:'fixed',rate:sequence.trials[1].end.omega} : {kind:'linked'}})
  get('reset').onclick = () => {
    fraction=0
    camera.recenter()
    change(defaults(),'time')
  }
  for (const key of Object.keys(layers) as (keyof Layers)[]) {
    const cb = document.querySelector<HTMLInputElement>(`#layers-menu [name="${key}"]`)!
    cb.onchange = () => { layers[key] = cb.checked; paint() }
  }
  get('expand').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { message('Full screen unavailable') }
  }
  if (!document.fullscreenEnabled) get('expand').hidden = true
  document.addEventListener('fullscreenchange', () => {
    const expanding = !document.fullscreenElement
    icon(get('expand'), expanding ? 'expand' : 'collapse')
    get('expand').title = expanding ? 'Full screen (F)' : 'Exit full screen (F)'
  })

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]')) return
    if (e.target instanceof HTMLInputElement && ['ArrowLeft','ArrowRight','Home','End',' '].includes(e.key)) return
    if (e.target instanceof HTMLButtonElement && e.key === ' ' && e.target.matches(':focus-visible')) return
    switch (e.key.toLowerCase()) {
      case ' ': toggle(); break
      case 'arrowleft': seek(fraction-.0125); break
      case 'arrowright': seek(fraction+.0125); break
      case 'home': seek(0); break
      case 'end': seek(1); break
      case '0': camera.recenter(); break
      case 'c': camera.cycle(); break
      case 'd': get(sequence.alignment==='time' ? 'sync' : 'by-time').click(); break
      case 'r': get('reset').click(); break
      case 'f': get('expand').click(); break
      case 'h': document.body.classList.toggle('clean'); break
      case 'escape': document.body.classList.remove('clean'); break
      case 'm': mute.click(); break
      case 'l': loopButton.click(); break
      case '?': get('guide').click(); break
      default: return
    }
    e.preventDefault()
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
  new ResizeObserver(() => {
    if (camera.manual) camera.choose(camera.lens,false)
    paint()
  }).observe(get('flight'))
  sync()
  document.fonts.ready.then(paint)
}

initialize().then(createEngine).then(run).catch(error => {
  console.error(error)
  get('status').hidden = false
  get('status').textContent = 'Cannot start simulation. ' + String(error)
})
