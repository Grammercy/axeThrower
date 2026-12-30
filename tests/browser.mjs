import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { checkEmbeddedFlight } from './embedded.mjs'

const path = resolve(process.argv[2] ?? 'dist/index.html')
const url = pathToFileURL(path).href
const build = await readFile(path,'utf8')
assert.ok(build.includes('base64,AGFzbQ'), 'the offline HTML must contain Wasm')
const out = resolve(process.env.NO_GL==='1'?'.artifacts/qa-cpu':'.artifacts/qa')
await mkdir(out,{recursive:true})
const software = process.env.NO_GL==='1'
const browser = await chromium.launch({headless:true,channel:'chrome',args:software?['--disable-webgl']:[]})
const page = await browser.newPage({viewport:{width:1280,height:800}})
page.setDefaultTimeout(6500)
const errors = [], requests = []
page.on('pageerror',e=>errors.push(e.message))
page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text().slice(0,200))})
page.on('request',request=>{if(request.url().startsWith('http')) requests.push(request.url())})
const el = name => page.locator('#'+name)
const current = name => el(name).textContent()
const press = name => el(name).click()
const list = selector => page.locator(selector).allTextContents()
const waitPaint = () => page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
const capture = async name => {
  await waitPaint()
  const bytes = await page.screenshot({path:resolve(out,name+'.png')})
  return PNG.sync.read(bytes)
}
const close = async () => page.keyboard.press('Escape')
async function setting(key,button) {
  await press(key+'-control')
  await el(key).press(button)
  await close()
}
async function scrub(value) {
  await el('time').evaluate((input,v)=>{ input.valueAsNumber=v;input.dispatchEvent(new Event('input')) },value)
}
async function drag(x,y,dx,dy) {
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+dx,y+dy,{steps:5})
  await page.mouse.up()
  await waitPaint()
}

// Independent reference points for a 1280 × 800 Overview. Each pair
// follows a single lane, even when the camera sees two lanes in a screen third.
const reference=[
  {shirt:[220,239],bull:[806,174],colour:'mint'},
  {shirt:[282,307],bull:[913,234],colour:'blue'},
  {shirt:[355,386],bull:[1038,305],colour:'coral'},
]

function inspect({data,width,height},[cx,cy]=[width/2,height*.445],rx=width/2,ry=height*.355) {
  let gold=0,black=0,ink=0,total=0,mint=0,blue=0,coral=0
  for(let y=Math.floor(cy-ry);y<cy+ry;y++) for(let x=Math.floor(cx-rx);x<cx+rx;x++) {
    const i=4*(width*y+x)
    const r=data[i],g=data[i+1],b=data[i+2]
    if(r+g+b===0) black++
    if(Math.max(r,g,b)>67) ink++
    if(r>140 && g>r*.72 && b<r*.6) gold++
    if(g>85 && r<.53*g && b<.96*g) mint++
    if(b>85 && r<.58*b && g<.8*b) blue++
    if(r>85 && b<.6*r && g<.72*r) coral++
    total++
  }
  return {gold,black:black/total,ink:ink/total,mint,blue,coral}
}

function overview(png) {
  const scene=inspect(png)
  assert.ok(scene.black>.87 && scene.gold>430,JSON.stringify(scene))
  for(const {shirt,bull,colour} of reference) {
    const body=inspect(png,shirt,65,110)
    assert.ok(body[colour]>1700,JSON.stringify({colour,body}))
    assert.ok(inspect(png,bull,20,20).gold>100,'missing bullseye for '+colour)
  }
}

function checkOpenMesh(png) {
  for(const {shirt} of reference) {
    const {black,ink}=inspect(png,shirt,8,16)
    assert.ok(black>.08 && ink>.2,JSON.stringify({shirt,black,ink}))
  }
}

async function integrity(name) {
  const result=await page.evaluate(()=>{
    const bounds=e=>e.getBoundingClientRect()
    const errors=[]
    for (const selector of ['header button','footer button','.reading','.reading output','.menu','.edit','.stage']) {
      for(const el of document.querySelectorAll(selector)) {
        const r=bounds(el)
        if(!r.width) continue
        if (r.left<-.5 || r.right>innerWidth+.5 || r.top<-.5 || r.bottom>innerHeight+.5)
          errors.push([selector,el.id||el.textContent,r.x,r.right,r.y,r.bottom])
      }
    }
    const check=(e,f)=>{
      const a=bounds(e), b=bounds(f)
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
        errors.push(['overlap',e.id||e.className,f.id||f.className])
    }
    const group=selector=>{
      const all=document.querySelectorAll(selector)
      for(const [i,a] of all.entries()) for(const b of [...all].slice(i+1)) check(a,b)
    }
    group('header,footer,.stage')
    group('#controls,.tools')
    group('.reading')
    group('#transport,.reading')
    for(const lane of document.querySelectorAll('.reading')) {
      group('#'+lane.id+' > *')
    }
    if (document.body.scrollWidth>innerWidth+1 || document.body.scrollHeight>innerHeight+1) errors.push('overflow')
    if (bounds(document.querySelector('.timeline')).width<44) errors.push('timeline too narrow')
    if (document.getElementById('status').textContent.startsWith('Cannot start')) errors.push('startup failed')
    return errors
  })
  assert.deepEqual(result,[],name)
  assert.deepEqual(errors,[],name)
}
try {
  await page.addInitScript(()=>{
    window.audioStarts=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(when,offset,...rest) {
      const left=this.buffer.getChannelData(0),right=this.buffer.getChannelData(1)
      let peak=0,diff=0
      for(let i=0;i<left.length;i++) {
        peak=Math.max(Math.abs(left[i]),Math.abs(right[i]),peak)
        diff+=Math.abs(left[i]-right[i])
      }
      window.audioStarts.push({length:this.buffer.duration,when,offset,peak,diff})
      return start.call(this,when,offset,...rest)
    }
  })
  await page.goto(url)
  await el('speed-0-control').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  assert.ok(await page.evaluate(()=>document.fonts.check('450 13px "Paper Mono"')))
  assert.equal(await page.locator('nav,[role=tab]').count(),0)
  assert.equal(await page.locator('header').getByText('Forces',{exact:true}).count(),0)
  assert.equal(await current('camera-label'),'Overview')
  assert.equal(await current('elapsed'),'−0.688')
  assert.deepEqual(await list('.angle'),['↗ 12.0°','↗ 1.8°','↘ −1.6°'])
  assert.deepEqual(await list('.ratio'),['91.0°/m','89.8°/m','89.8°/m'])
  assert.deepEqual(await list('.distance'),Array(3).fill('0.00 m'))
  assert.deepEqual(await list('.turn'),Array(3).fill('0.0°'))
  assert.equal(await el('sync').getAttribute('aria-pressed'),'false')
  await integrity('overview')
  const initial=await capture('overview')
  checkOpenMesh(initial)
  overview(initial)
  await scrub(4100)
  assert.deepEqual(await list('.turn'),Array(3).fill('0.0°'),'wind-up does not count as free rotation')
  await press('release')
  assert.equal(await current('elapsed'),'0.000')
  assert.deepEqual(await list('.turn'),Array(3).fill('0.0°'))
  overview(await capture('release'))
  if (!software) {
    const canLose=await page.evaluate(()=>{
      window.hardwareCanvas=document.getElementById('gl')
      window.contextTest=window.hardwareCanvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')
      window.contextTest?.loseContext()
      return !!window.contextTest
    })
    assert.ok(canLose,'WebGL context loss extension')
    await page.waitForFunction(()=>window.hardwareCanvas!==document.getElementById('gl'))
    overview(await capture('recovered'))
    assert.equal(await current('elapsed'),'0.000')
    await page.evaluate(()=>window.contextTest.restoreContext())
    await page.waitForFunction(()=>window.hardwareCanvas===document.getElementById('gl'))
    overview(await capture('restored'))
    assert.equal(await current('elapsed'),'0.000')
  }
  console.log('PASS  Side-on Overview with three bullseyes and three luminous wireframes on pure black in '+(software?'Blood':'WebGL and recovered Blood'))
  await page.locator('.cue[title^="16 m/s"]').click()
  assert.equal(await current('elapsed'),'0.250')
  assert.deepEqual(await list('.distance'),['1.96 m','3.00 m','4.00 m'])
  await capture('fast-impact')
  await page.keyboard.press('End')
  assert.deepEqual(await list('.turn'),['363.6°','359.3°','359.3°'])
  assert.deepEqual(await list('.distance'),Array(3).fill('4.00 m'))
  await capture('contact')
  await press('sync')
  assert.equal(await el('by-time').getAttribute('aria-pressed'),'false')
  assert.equal(await page.locator('.midpoint').count(),1)
  await scrub(3500)
  assert.equal(await current('clock-unit'),'%')
  assert.equal(new Set(await list('.turn')).size,1)
  await page.locator('.cue').click()
  assert.equal(await current('elapsed'),'2.00')
  assert.equal(await current('clock-unit'),'m')
  assert.deepEqual(await list('.distance'),Array(3).fill('2.00 m'))
  assert.deepEqual(await list('.turn'),['181.9°','179.7°','179.6°'])
  await capture('halfway')
  await press('spin')
  assert.equal(await current('spin-name'),'Fixed')
  await page.locator('.cue').click()
  assert.equal(new Set(await list('.omega')).size,1)
  const [slow,,fast]=(await list('.turn')).map(parseFloat)
  assert.ok(slow>1.9*fast)
  await press('spin')
  await setting('grip','Home')
  assert.notEqual((await list('.ratio'))[0],'91.0°/m')
  await press('reset')
  await press('by-time')
  await page.emulateMedia({reducedMotion:'reduce'})
  await setting('speed-0','End')
  assert.equal(await current('speed-0-read'),'18.0')
  const reTint=inspect(await capture('retinted'),reference[0].shirt,65,110)
  assert.ok(reTint.mint<80 && reTint.coral>1700,JSON.stringify(reTint))
  await setting('speed-1','End')
  assert.equal(await page.locator('.cue').count(),2)
  await setting('speed-0','Home')
  await press('spin')
  await setting('grip','End')
  assert.match(await current('reversal'),/8 m\/s · Hand moves back/)
  await press('reset')
  assert.ok(await el('reversal').isHidden())
  console.log('PASS  Real-time impacts, matched swing and distance, adjustable grip, speed colours and locked spin')
  await drag(...reference[2].bull,-65,0)
  assert.notEqual(await current('distance-read'),'4.00')
  await press('reset')
  await drag(572,346,-86,-48)
  assert.equal(await current('camera-label'),'Orbit')
  await page.mouse.wheel(0,-115)
  await page.mouse.dblclick(603,383)
  assert.equal(await current('camera-label'),'Overview')
  await press('layers')
  const paths=page.getByRole('checkbox',{name:'Trajectory'})
  await paths.uncheck()
  assert.equal(await paths.isChecked(),false)
  await paths.check()
  await page.getByRole('checkbox',{name:'Axe poses'}).check()
  await close()
  for(const value of ['side','overhead','track','wide']) {
    await press('camera')
    const preset=page.locator('[data-lens='+value+']')
    await preset.click()
    assert.equal(await current('camera-label'),await preset.textContent())
    assert.ok(inspect(await capture(value)).gold>50,value)
  }
  await press('layers')
  await page.getByRole('checkbox',{name:'Axe poses'}).uncheck()
  await close()
  await scrub(4100)
  for (const [i,colour] of ['mint','blue','coral'].entries()) {
    const dial=page.locator('#reading-'+i+' .follow')
    await dial.click()
    assert.equal(await dial.getAttribute('aria-pressed'),'true')
    assert.equal(await current('camera-label'),'Tracking')
    assert.equal(await el('time').inputValue(),'4100')
    const follow=inspect(await capture('follow-'+i))
    assert.ok(follow[colour]>800,JSON.stringify(follow))
  }
  await drag(108,228,130,-25)
  assert.equal(await page.locator('#reading-2 .follow').getAttribute('aria-pressed'),'true')
  assert.equal(await current('camera-label'),'Tracking','orbit keeps the pivot on the chosen lane')
  await page.locator('#reading-2 .follow').click()
  assert.equal(await current('camera-label'),'Overview')
  await press('reset')
  await press('guide')
  await el('notes').waitFor()
  assert.equal(await page.locator('#sample-throws tr').count(),3)
  assert.match(await current('sample-throws'),/0.511 s/)
  await capture('equations')
  const grip=page.locator('summary',{hasText:'Grip and release'})
  await grip.click()
  await el('release-chart').scrollIntoViewIfNeeded()
  assert.deepEqual(await list('#release-chart span'),['4.53 + 3.29 ≈ 7.83','7.01 + 4.98 ≈ 11.99','9.35 + 6.64 ≈ 15.99'])
  await el('release-chart').screenshot({path:resolve(out,'hand-and-spin.png')})
  await grip.click()
  await press('show-diagrams')
  assert.equal(await current('force-speed'),'12.0 m/s')
  await waitPaint()
  assert.equal(await page.locator('#figures canvas').count(),3)
  assert.ok(await page.locator('#figures canvas').evaluateAll(nodes=>nodes.every(el=>{
    const {data}=el.getContext('2d').getImageData(0,0,el.width,el.height)
    return data.filter((v,i)=>i%4===3 && v>128).length>800
  })))
  const diagram=()=>page.locator('#figures canvas').nth(1).evaluate(canvas=>canvas.toDataURL())
  const resting=await diagram()
  for (const [i,name] of ['grip','flight','contact'].entries()) {
    const figure=page.locator('#figures figure').nth(i)
    await figure.evaluate(e=>e.scrollIntoView({block:'center'}))
    await figure.screenshot({path:resolve(out,'force-'+name+'.png')})
  }
  await close()
  await close()
  await scrub(7100)
  await press('guide')
  await press('show-diagrams')
  await waitPaint()
  assert.ok(resting!==await diagram(),'free-body diagram follows the sampled airborne axe')
  await close()
  await close()
  await page.locator('#reading-2 .follow').click()
  await press('guide')
  await press('show-diagrams')
  assert.equal(await current('force-speed'),'16.0 m/s')
  await close()
  await close()
  await press('reset')
  await el('notes').waitFor({state:'hidden'})
  console.log('PASS  Scene dragging, orbit, layers, camera presets, live equations and free-body diagrams')
  await press('playback-rate')
  await page.locator('[data-rate="1"]').click()
  await press('play')
  await page.waitForFunction(()=>document.getElementById('time').valueAsNumber>800)
  await press('play')
  const paused=Number(await el('time').inputValue())
  assert.ok(paused>800 && paused<10000)
  await page.waitForTimeout(100)
  assert.equal(Number(await el('time').inputValue()),paused)
  await press('play')
  await page.getByRole('button',{name:'Replay',exact:true}).waitFor()
  const sources=await page.evaluate(()=>window.audioStarts)
  assert.equal(sources.length,2)
  assert.ok(sources.every(s=>s.peak>.1 && s.peak<1 && s.diff>1 && s.offset>=0))
  assert.equal(sources[0].offset,0)
  assert.ok(Math.abs(sources[1].offset-paused/10000*(sources[0].length-.72))<.001)
  await page.keyboard.press('m')
  await press('playback-rate')
  await press('loop')
  await press('playback-rate')
  await page.locator('[data-rate="0.5"]').click()
  assert.equal(await el('loop').getAttribute('aria-pressed'),'true','a change of playback speed preserves Loop')
  await press('play')
  await page.waitForFunction(()=>document.getElementById('time').valueAsNumber===10000)
  await page.waitForFunction(()=>document.getElementById('time').valueAsNumber<9800)
  await press('play')
  assert.equal(await page.evaluate(()=>window.audioStarts.length),sources.length,'muted replay')
  await press('playback-rate')
  await press('loop')
  await press('sound')
  await press('reset')
  console.log('PASS  Stereo playback, pause, resume offsets, mute, replay and loop')
  const sizes=[[320,568],[375,667],[390,844],[495,780],[496,710],[496,320],[510,390],[568,320],[630,400],[680,723],
    [681,745],[744,932],[785,612],[790,380],[790,518],[920,745],[1024,645],[1080,710],[1440,900],[1920,1080]]
  for (const [width,height] of sizes) {
    await page.setViewportSize({width,height})
    await waitPaint()
    await integrity([width,height].join('×'))
    if(width===390 || width===1440 || width===568) {
      await capture('ready-'+width)
      await press('speed-2-control')
      await integrity('speed-'+width)
      await close()
      await press('layers')
      await integrity('layers-'+width)
      await close()
      await press('release')
      await press('sync')
      await page.locator('.cue').click()
      await integrity('air-'+width)
      await capture('synced-'+width)
      await press('reset')
    }
  }
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.setViewportSize({width:1280,height:800})
  await waitPaint()
  await page.evaluate(()=>{
    window.shotClock=performance.now()
    performance.now=()=>window.shotClock
  })
  const advance=async ms=>{
    await page.evaluate(dt=>{window.shotClock+=dt},ms)
    await waitPaint()
  }
  const centre=png=>inspect(png,[560,345],125,215)
  await page.locator('#reading-0 .follow').click()
  await advance(1100)
  const left=await capture('tracked-left')
  assert.ok(centre(left).mint>3000 && inspect(left).blue>400,'adjacent blue thrower remains in the scene')
  await page.locator('#reading-2 .follow').click()
  assert.ok(centre(await capture('pan-start')).mint>3000,'no cut when a new lane is selected')
  await advance(625)
  const crossing=await capture('pan-across')
  const all=inspect(crossing)
  assert.ok(all.mint>500 && all.blue>500 && all.coral>500,JSON.stringify(all))
  assert.ok(centre(crossing).blue>500,'the camera passes the middle thrower')
  await advance(740)
  const right=await capture('tracked-right')
  assert.ok(centre(right).coral>3000 && inspect(right).blue>500 && inspect(right).mint>200)
  assert.equal(await el('time').inputValue(),'0')
  await page.keyboard.press('0')
  await advance(1100)
  overview(await capture('returned-overview'))
  console.log('PASS  Continuous two-lane boom move with all three athletes, dial selection and orbit')
  await page.locator('.cue[title^="16 m/s"]').click()
  const impact=await list('.distance')
  const turns=await list('.turn')
  await press('sync')
  assert.deepEqual(await list('.distance'),impact,'the first frame stays at the previous alignment')
  await advance(340)
  const halfway=await list('.distance')
  assert.deepEqual(halfway,['1.96 m','2.48 m','2.98 m'])
  await capture('shifting')
  await advance(350)
  assert.deepEqual(await list('.distance'),Array(3).fill('1.96 m'))
  await page.keyboard.press('d')
  await advance(340)
  assert.deepEqual(await list('.distance'),halfway)
  const intermediate=await list('.turn')
  await press('sync')
  assert.deepEqual(await list('.turn'),intermediate,'changing direction has no discontinuity')
  await advance(660)
  assert.deepEqual(await list('.distance'),Array(3).fill('1.96 m'))
  await press('by-time')
  await advance(700)
  assert.deepEqual(await list('.turn'),turns)
  await press('sync')
  await advance(110)
  await page.locator('.cue').click()
  await advance(900)
  assert.deepEqual(await list('.distance'),Array(3).fill('2.00 m'),'seeking takes control of a pending shift')
  await press('reset')
  await page.evaluate(()=>{delete performance.now})
  await press('play')
  await page.waitForFunction(()=>document.getElementById('time').valueAsNumber>900)
  await press('sync')
  const held=Number(await el('time').inputValue())
  await page.waitForFunction(held=>document.getElementById('time').valueAsNumber>held+200,held)
  await press('play')
  const restarted=await page.evaluate(()=>window.audioStarts.at(-1))
  assert.ok(Math.abs(restarted.offset/(restarted.length-.72)-held/10000)<.001,'audio resumes at the current phase')
  await press('reset')
  console.log('PASS  Time and Distance glide in both directions, reverse mid-flight, scrub and resume with audio')
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[],'offline build has network dependencies')
  console.log('PASS  '+sizes.length+' screen sizes, no network requests or page errors')
  if (!software) await checkEmbeddedFlight(page,build)
} catch(e) {
  await page.screenshot({path:resolve(out,'failure.png')})
  console.error('Browser errors',errors)
  throw e
} finally {
  await browser.close()
}
