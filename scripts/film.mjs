import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { createEngine } from '../src/engine.ts'
import { compareThrows, defaults } from '../src/synchrony.ts'
import { soundtrack } from '../src/effects.ts'

const proof = process.argv.includes('--proof')
const draft = process.argv.includes('--draft')
const fps = draft ? 12 : 60
const temporary = resolve('.artifacts/film/lanes')
mkdirSync(temporary,{recursive:true})
mkdirSync('exports',{recursive:true})
const {instance} = await WebAssembly.instantiate(readFileSync('src/flight.wasm'))
const engine = createEngine(instance)
const settings = defaults()
const common = compareThrows(engine,settings,'time')
const middle = common.trials[1]
const matched = compareThrows(engine,settings,'distance')
const fixed = compareThrows(engine,{...settings,spin:{kind:'fixed',rate:middle.end.omega}},'distance')
const half = settings.distance/2/matched.reference
const shots = [
  { start:0,   scene:'overview',seq:common, lens:'wide',rate:.2, pre:.30, from:-common.lead, until:common.span },
  { start:7.5, scene:'release',seq:common, lens:'track',rate:.1, pre:.15, from:-middle.lead, until:middle.end.duration },
  { start:17,  scene:'fixed',seq:fixed, lens:'wide',rate:.2, pre:.50, from:0, until:fixed.span },
  { start:21.5,scene:'linked',seq:matched, lens:'wide',rate:.2, pre:.25, from:-matched.lead, until:matched.span, pause:1.5 },
]
const finale=shots.at(-1)
const midpoint=finale.start+finale.pre+(half-finale.from)/finale.rate
// Sweep through a true side elevation during the two-metre comparison.
const moves=[{at:midpoint-.22,lens:'side'},{at:midpoint+finale.pause-.16,lens:'wide'}]
const length = 31
const clamp = (x,lo=0,hi=1) => Math.min(hi,Math.max(lo,x))
const seconds = (shot,t) => {
  const local = (t-shot.start-shot.pre)*shot.rate+shot.from
  if (!shot.pause || local<half) return clamp(local,shot.from,shot.until)
  return clamp(local-shot.pause*shot.rate,half,shot.until)
}

const hz=engine.audioRate
const stereo=new Float32Array(length*hz*2)
const events=[]
for (const [i,shot] of shots.entries()) {
  const {start,pre,rate,from,pause,seq}=shot
  const sources=shot.scene==='release' ? {...seq,trials:[middle],lead:middle.lead,duration:middle.lead+middle.end.duration} : seq
  const {left,right,release}=soundtrack(engine,sources,rate,7710+i)
  const at=start+pre-from/rate
  for (const trial of sources.trials) {
    const flight=trial.end.duration/seq.pace(trial,false)/rate
    events.push({scene:shot.scene,speed:trial.shot.speed,impact:at+flight+(pause??0)})
  }
  for(let j=0;j<left.length;j++) {
    const t=j/hz-release
    if (t<from/rate) continue
    const hold=pause && t>=half/rate ? pause : 0
    const sample=Math.round((at+t+hold)*hz)*2
    if(sample>=stereo.length) throw Error('Sound outside render')
    const fade=pause ? clamp(Math.abs(t-half/rate)/.065) : 1
    const entry=clamp((t-from/rate)/.012)
    stereo[sample]+=left[j]*fade*entry
    stereo[sample+1]+=right[j]*fade*entry
  }
}
let peak=0
for(const v of stereo) peak=Math.max(peak,Math.abs(v))
if(!Number.isFinite(peak)||!peak) throw Error('Invalid audio')
for(let i=0;i<stereo.length;i++) stereo[i]*=.83/peak
const audio=resolve(temporary,'track.f32')
writeFileSync(audio,stereo)
writeFileSync(resolve(temporary,'events.json'),JSON.stringify(events,null,2))

const layout=`
  :root { --top:58px; --bottom:108px; --gutter:36px }
  * { transition:none!important; animation:none!important }
  header,#transport,#status {display:none}
  footer {grid-template-rows:1fr}
  #readings {border-bottom:0;padding-bottom:7px}
  .reading {font-size:16px;gap:18px;padding-inline:26px}
  .follow::after,.release-data .param button::after {display:none}
  .release-data,.flight-data {row-gap:6px}
  .release-data button {font-size:22px}
  .turn {font-size:28px}
  .dial {width:78px}
  #slate {position:absolute; top:0; left:var(--gutter); right:var(--gutter); height:var(--top);
    display:flex; align-items:center; justify-content:space-between; color:var(--gray); font-size:17px}
  #slate output {color:var(--text)}
  #slate b {color:var(--mint);font-weight:500}
  #slate #measure {position:absolute;left:50%;transform:translateX(-50%)}
  #slate #measure output {display:inline-block;min-width:9ch;text-align:right}
  body[data-shot="release"] #slate b {color:var(--throw-colour)}
  body[data-shot="fixed"] #slate b {color:var(--gold)}
  body[data-shot="release"] #flight {right:358px;bottom:32px}
  body[data-shot="release"] footer {left:unset;width:352px;right:18px;bottom:14px}
  body[data-shot="release"] #readings {display:flex;justify-content:center}
  body[data-shot="release"] .reading {width:100%;font-size:14px;gap:10px;padding:0 7px}
  body[data-shot="release"] .reading::before {display:none}
  body[data-shot="release"] .reading:not(#reading-1) {display:none}
  body[data-shot="release"] #reading-1 .dial {width:60px}
  #figures {display:none;margin:0;border:0}
  body[data-shot="release"] #figures {display:grid;grid-template-columns:1fr;position:absolute;right:20px;top:74px;width:340px;height:505px;align-items:center}
  #figures figure,#figures figure+figure {margin:0;grid-area:1/1;display:flex;flex-direction:column;align-items:center;visibility:hidden;gap:14px;border:0}
  #figures canvas {width:340px;height:318px}
  #figures figure.current {visibility:visible}
  #figures figcaption {text-align:center;font-size:18px}
  #figures figcaption b {font-weight:480}
  #figures figcaption div {font-size:18px;line-height:1.6}
`
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--enable-gpu','--use-gl=angle','--use-angle=gl-egl']})
let encoder
try {
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:proof||draft?1:1.5,reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,200))})
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await page.waitForSelector('#speed-0-control')
  await page.evaluate(async()=>{
    await document.fonts.ready
    document.getElementById('time').step='any'
    document.body.append(document.getElementById('figures'))
    const head=document.createElement('div')
    head.id='slate'
    document.body.append(head)
  })
  await page.addStyleTag({content:layout})
  const tmp=resolve(temporary,draft?'draft.mp4':'working.mp4')
  let exit
  if(!proof) {
    encoder=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y',
      '-f','image2pipe','-framerate',String(fps),'-c:v','png','-i','-',
      '-f','f32le','-ar',String(hz),'-ac','2','-i',audio,
      '-c:v','libx264','-threads','4','-preset',draft?'ultrafast':'medium','-crf',draft?'20':'13',
      '-vf','scale=out_color_matrix=bt709,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
      '-c:a','aac','-ar','48000','-b:a','192k','-movflags','+faststart',
      '-metadata','title=Axe throwing · Rotation per metre',tmp],{stdio:['pipe','inherit','inherit']})
    exit=once(encoder,'exit')
  }
  const times=proof ? [0,2.55,3.74,4.64,5.14,6.9,7.5,10.2,11.9,12.55,13.85,15.8,17.1,18.8,20.9,23.4,25.5,26.85,27.5,28.3,28.9,30.6]
    : Array.from({length:fps*length},(_,i)=>i/fps)
  let last,current,png
  for(const t of times) {
    const shot=shots.findLast(s=>s.start<=t)
    const {scene,seq,lens}=shot
    if(current!==shot) {
      console.log(t.toFixed(2),scene)
      current=shot
      last=undefined
      await page.evaluate(({scene,lens,spin})=>{
        const get=id=>document.getElementById(id)
        const sync=scene==='linked'||scene==='fixed'
        get(sync?'sync':'by-time').click()
        if((scene==='fixed')!==(get('spin').getAttribute('aria-pressed')==='true')) get('spin').click()
        document.body.dataset.shot=scene
        document.querySelector('[data-lens='+lens+']').click()
        document.activeElement.blur()
        document.body.style.setProperty('--throw-colour',get('reading-1').style.getPropertyValue('--tint'))
        const left=scene==='release' ? '12.0 m/s' : scene==='fixed' ? 'Fixed spin' : 'Linked spin'
        const right=scene==='release' ? 'Grip &nbsp; 26.5 cm' : scene==='fixed' ? 'ω = '+spin+' rad/s' : 'θ / x = ω / v<sub>x</sub>'
        get('slate').innerHTML='<b>'+left+'</b><div id="measure"><span></span><output></output></div><span>'+right+'</span>'
        return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      },{scene,lens,spin:middle.end.omega.toFixed(2)})
      if(shot===finale) {
        await page.emulateMedia({reducedMotion:'no-preference'})
        await page.evaluate(()=>{window.movieTime=0;performance.now=()=>window.movieTime})
      }
    }
    const clock=seconds(shot,t)
    if(clock!==last || shot===finale && clock===half) {
      const fraction=clamp((seq.lead+clock)/seq.duration)
      const stage=clock<0?0:clock<shot.until?1:2
      const move=moves[0]?.at<=t ? moves.shift() : undefined
      await page.evaluate(({fraction,stage,move,t})=>{
        if(move) {
          window.movieTime=move.at*1000
          document.querySelector('[data-lens='+move.lens+']').click()
        }
        window.movieTime=t*1000
        const input=document.getElementById('time')
        input.valueAsNumber=fraction*10000
        input.dispatchEvent(new Event('input'))
        const unit=document.getElementById('clock-unit').textContent
        const value=document.getElementById('elapsed').textContent
        document.querySelector('#measure span').textContent=unit==='s'?'Time from release':unit==='m'?'Horizontal travel':'Swing phase'
        document.querySelector('#measure output').textContent=value+' '+unit
        document.querySelectorAll('#figures figure').forEach((el,i)=>el.classList.toggle('current',i===stage))
      },{fraction,stage,move,t})
      if(errors.length) throw Error(errors.join('\n'))
      png=await page.screenshot({type:'png',scale:'device'})
      last=clock
    }
    if(proof) writeFileSync(resolve(temporary,t.toFixed(2).padStart(5,'0')+'-'+scene+'.png'),png)
    if(encoder&&!encoder.stdin.write(png)) await once(encoder.stdin,'drain')
  }
  if(encoder) {
    encoder.stdin.end()
    const [code]=await exit
    if(code!==0) throw Error('Encoder failed with status '+code)
    if(!draft) renameSync(tmp,'exports/axe-throw.mp4')
  }
  console.log('Finished',times.length,'frames')
} finally {
  if(encoder && !encoder.stdin.writableEnded) encoder.stdin.destroy()
  await browser.close()
}
