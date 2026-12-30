import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, renameSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

// The subject is paused at the first impact. Only the clocks and camera move.
const moves = [
  [.60, '#sync', .68],
  [1.85, '[data-lens=side]', .96],
  [3.42, '#by-time', .68],
  [4.72, '#sync', .68],
  [5.87, '[data-lens=wide]', .96],
  [7.29, '#by-time', .68],
]
const fps = 60
mkdirSync('.artifacts/film',{recursive:true})
const file = resolve('.artifacts/film/comparison.mp4')
const browser = await chromium.launch({headless:true,channel:'chrome',args:['--enable-gpu','--use-gl=angle','--use-angle=gl-egl']})
let encoder
try {
  const page = await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'no-preference'})
  await page.addInitScript(()=>{window.movieTime=1000;performance.now=()=>window.movieTime})
  await page.goto(pathToFileURL(resolve('exports/axe-throw.html')).href)
  await page.locator('.cue[title^="16 m/s"]').click()
  await page.evaluate(()=>document.fonts.ready)
  await page.mouse.move(2,2)
  encoder = spawn('ffmpeg',[
    '-hide_banner','-loglevel','error','-nostdin','-y',
    '-f','image2pipe','-framerate',String(fps),'-c:v','png','-i','-',
    '-an','-c:v','libx264','-threads','3','-preset','fast','-crf','11',
    '-vf','scale=out_color_matrix=bt709,format=yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
    '-movflags','+faststart','-metadata','title=Time and Distance · 8, 12, 16 m/s',file,
  ],{stdio:['pipe','inherit','inherit']})
  const done = once(encoder,'exit')
  let redrawUntil=0,png
  for (let i=0;i<500;i++) {
    const t=i/fps
    const move=moves[0]?.[0]<=t ? moves.shift() : null
    if (move) redrawUntil=move[0]+move[2]+1/fps
    if (t<=redrawUntil) {
      await page.evaluate(async ({t,move})=>{
        if (move) {
          window.movieTime=1000+move[0]*1000
          document.querySelector(move[1]).click()
          document.activeElement.blur()
        }
        window.movieTime=1000+t*1000
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      },{t,move})
      png=await page.screenshot({type:'png'})
    }
    if (!encoder.stdin.write(png)) await once(encoder.stdin,'drain')
  }
  encoder.stdin.end()
  const [code]=await done
  if (code!==0) throw Error('Encoder failed with status '+code)
  renameSync(file,'exports/time-distance.mp4')
} finally {
  if (encoder && !encoder.stdin.writableEnded) encoder.stdin.destroy()
  await browser.close()
}
