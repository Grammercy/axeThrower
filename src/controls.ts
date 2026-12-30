import { get, icon, setTrack } from './dom'
import { deg } from './drawing'
import { hex } from './palette'
import type { DrawAxe } from './axe'
import { angleDial } from './angles'
import { defaults, type Comparison, type Moment, type Settings } from './synchrony'

export type Setting = number | 'distance' | 'grip'
const shared = [
  { key:'distance', label:'Range', unit:'m', min:2, max:5, step:.05, decimals:2, scale:1 },
  { key:'grip', label:'Grip', unit:'cm', min:15, max:30, step:.5, decimals:1, scale:100 },
] as const
const speeds = defaults().speeds.map((_,key)=>({
  key,label:'Speed',unit:'m/s',min:8,max:18,step:.5,decimals:1,scale:1,
}))
const parameters = [...shared,...speeds]
const id = (key:Setting) => typeof key==='number' ? 'speed-'+key : key
const read = (s:Settings,key:Setting) => typeof key==='number' ? s.speeds[key] : s[key]
const angle = (n:number) => (Math.round(n*10)/10).toFixed(1).replace('-','−')+'°'

function parameter({key,min,max,step,label,unit}:typeof parameters[number]) {
  const k = id(key)
  const speed = typeof key==='number'
  const name = speed ? 'Throw '+(key+1)+' speed' : label
  return `<div class="param" id="${k}-param">
    <button aria-expanded="false" aria-controls="${k}-track" id="${k}-control" title="${name}">
      ${speed ? '' : '<span>'+label+'</span>'}<output id="${k}-read" for="${k}"></output><span class="unit">${unit}</span>
    </button>
    <div class="edit" hidden id="${k}-track">
      <label for="${k}">${name}</label>
      <output class="edit-value" for="${k}"></output>
      <div class="track">
        <input type="range" id="${k}" min="${min}" max="${max}" step="${step}">
        <div class="track-line"></div><div class="cursor"></div>
      </div>
      ${speed ? '<div class="launch"><output class="angle" aria-label="Release angle"></output><output class="omega" aria-label="Release spin"></output></div>' : ''}
    </div>
  </div>`
}

export function setupControls(axe:DrawAxe,change:(key:Setting,value:number)=>void,follow:(i:number)=>void) {
  get('parameters').innerHTML = shared.map(parameter).join('')
  get('readings').innerHTML = speeds.map((speed,i)=>
    `<section class="reading" id="reading-${i}" aria-label="Throw ${i+1}">
      <button class="follow" aria-label="Track throw ${i+1}" title="Track throw ${i+1}" aria-pressed="false">
        <canvas class="dial" aria-hidden="true"></canvas>
      </button>
      <div class="flight-data">
        <output class="turn" aria-label="Rotation since release"></output>
        <output class="distance" aria-label="Horizontal travel"></output>
      </div>
      <div class="release-data">
        ${parameter(speed)}
        <output class="ratio" aria-label="Rotation per horizontal metre" title="Rotation per horizontal metre"></output>
      </div>
    </section>`).join('')
  let open:HTMLElement|null = null
  function close() {
    if (!open) return
    open.hidden = true
    open.previousElementSibling?.setAttribute('aria-expanded','false')
    open = null
  }
  for (const {key,scale} of parameters) {
    const k = id(key)
    const input = get<HTMLInputElement>(k)
    const button = get(k+'-control'), editor = get(k+'-track')
    input.oninput = () => change(key,input.valueAsNumber/scale)
    input.ondblclick = () => change(key,read(defaults(),key))
    button.onclick = () => {
      const show = editor.hidden
      close()
      if (!show) return
      open = editor
      button.setAttribute('aria-expanded','true')
      editor.hidden = false
      const r = button.getBoundingClientRect()
      editor.style.left = Math.max(12,Math.min(innerWidth-editor.offsetWidth-12,r.x+(r.width-editor.offsetWidth)/2))+'px'
      editor.style.top = (r.top < innerHeight/2 ? r.bottom+6 : r.top-editor.offsetHeight-6)+'px'
      input.focus({preventScroll:true})
    }
    input.onkeydown = e => {
      if (e.key==='Escape' || e.key==='Enter') { close(); button.focus() }
    }
    button.parentElement!.addEventListener('focusout',e=>{
      if (open===editor && !button.parentElement?.contains(e.relatedTarget as Node)) close()
    })
  }
  document.addEventListener('pointerdown',e=>{
    if (e.target instanceof Element && !e.target.closest('.param')) close()
  })
  window.addEventListener('resize',close)
  const rows = speeds.map((_,i)=>{
    const root = get('reading-'+i)
    root.querySelector<HTMLButtonElement>('.follow')!.onclick=()=>follow(i)
    const part = (name:string) => root.querySelector<HTMLElement>('.'+name)!
    return {
      angle:part('angle'),ratio:part('ratio'),turn:part('turn'),distance:part('distance'),omega:part('omega'),
      root,dial:angleDial(root.querySelector('canvas')!,axe),
    }
  })
  function update(settings:Settings,sequence:Comparison) {
    for (const {key,unit,decimals,scale} of parameters) {
      const k=id(key), field=get<HTMLInputElement>(k)
      const value=read(settings,key)*scale
      field.value=String(value)
      const display=value.toFixed(decimals)
      field.setAttribute('aria-valuetext',display+' '+unit)
      get(k+'-read').textContent=display
      get(k+'-track').querySelector('output')!.textContent=display+' '+unit
      setTrack(field)
    }
    sequence.trials.forEach(({shot,end,color},i)=>{
      rows[i].root.style.setProperty('--tint',hex(color))
      const row=rows[i]
      row.angle.textContent=(shot.angle>=0 ? '↗ ' : '↘ ')+angle(shot.angle)
      row.ratio.textContent=angle(deg(end.radiansPerMetre))+'/m'
      row.omega.textContent=end.omega.toFixed(1)+' rad/s'
    })
    const fixed = settings.spin.kind==='fixed'
    get('spin-name').textContent=fixed?'Fixed':'Linked'
    const label=(fixed?'Link spin to the swing':'Lock to middle spin')+' ('+sequence.trials[1].end.omega.toFixed(2)+' rad/s)'
    get('spin').title=label
    get('spin').setAttribute('aria-label',label)
    get('spin').setAttribute('aria-pressed',String(fixed))
    icon(get('spin-icon'),fixed?'lock':'link')
    get('sync').setAttribute('aria-pressed',String(sequence.alignment==='distance'))
    get('by-time').setAttribute('aria-pressed',String(sequence.alignment==='time'))
  }
  function paint(frames:Moment[]) {
    frames.forEach((moment,i)=>{
      const row=rows[i]
      row.dial(moment,hex(moment.color))
      row.root.classList.toggle('held',moment.time<0)
      row.turn.textContent=angle(deg(moment.frame.rotation))
      row.distance.textContent=moment.frame.x.toFixed(2)+' m'
    })
  }
  return {update,paint}
}
