import notices from '../THIRD_PARTY.txt?raw'
import { get, icons } from './dom'
import { degrees } from './drawing'
import { hex } from './palette'
import type { Engine } from './engine'
import type { DrawAxe } from './axe'
import type { Comparison } from './synchrony'
import { forceFigures } from './forces'

function releaseDiagram(sequence:Comparison) {
  const release=sequence.sample(0)
  const left=Math.min(0,...release.map(m=>m.stroke.handVx))
  const right=Math.max(...release.map(m=>m.stroke.axeVx))
  const x=(v:number)=>4+192*(v-left)/(right-left)
  const number=(value:number)=>value.toFixed(2).replace('-','−')
  const arrow=(a:number,b:number,tint:string,y:number)=>{
    const dx=Math.sign(b-a)*Math.min(6,Math.abs(x(b)-x(a))*.45)
    return `<path stroke="${tint}" d="M ${x(a)} ${y} H ${x(b)} m ${-dx} -3 l ${dx} 3 l ${-dx} 3" />`
  }
  return release.map(({shot,stroke,color})=>{
    const {handVx,omega,axeVx}=stroke
    const spin=number(omega*shot.grip)
    const speed=shot.speed+' m/s'
    return `<div style="--tint:${hex(color)}">
      <b>${speed}</b>
      <svg viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
        <path stroke="#44546b" d="M${x(0)} 1v22 M${x(handVx)} 5v14 M${x(axeVx)} 1v22"/>
        ${arrow(0,handVx,'var(--text)',7)}
        ${arrow(handVx,axeVx,'var(--tint)',17)}
      </svg>
      <span><strong>${number(handVx)}</strong> + <b>${spin}</b> ≈ ${number(axeVx)}</span>
    </div>`
  }).join('')
}

export function guide(engine:Engine,axe:DrawAxe,current:()=>Comparison,subject:()=>number,pause:()=>void) {
  const notes=get<HTMLDialogElement>('notes')
  const forces=get<HTMLDialogElement>('force-view')
  notes.innerHTML=`
    <div class="guide-top">
      <h2 id="notes-title">Rotation per metre</h2>
      <button class="icon-button" data-icon="close" id="close-guide" aria-label="Close" autofocus></button>
    </div>
    <div class="content">
      <div class="proof"><i>t</i> = <i>x</i> / <i>v</i><sub>x</sub>
        <span>·</span> <i>θ</i> = <i>ωt</i> <span>⇒</span> <i>θ</i> / <i>x</i> = <i>ω</i> / <i>v</i><sub>x</sub>
      </div>
      <p id="premise"></p>
      <table>
        <thead><tr><th>Speed</th><th>Angle</th><th>Spin</th><th>Flight</th><th>Turn</th><th>Turn / m</th></tr></thead>
        <tbody id="sample-throws"></tbody>
      </table>
      <p>Gravity has longer to act on the slower axe. Aiming higher changes its horizontal speed <i>v</i><sub>x</sub> = <i>v</i> cos <i>α</i> and its turn per metre.</p>
      <p><b>Distance</b> matches swing phase before release and horizontal travel after it. Click the midpoint mark to compare at half range.</p>
      <button id="show-diagrams" aria-haspopup="dialog" aria-controls="force-view">Free-body diagrams <span aria-hidden="true">↗</span></button>
      <details>
        <summary>Grip and release</summary>
        <p>The trunk turns, the elbow extends and the hand carries the axe forward. At an upright release, the speed of the axe’s centre combines the hand’s forward speed and the handle’s rotation.</p>
        <div class="proof"><i>v</i><sub>x</sub> = <i>v</i><sub>hand,x</sub> + <i>ω ℓ</i></div>
        <div id="release-chart" aria-label="Hand speed and rotation contributions to horizontal speed in metres per second"></div>
        <p>Here ℓ is the distance from the hand to the centre of mass. Repeat the same motion in half the time and both terms double. A shorter grip or a change in wrist action alters the ratio.</p>
        <p><b>Fixed spin</b> locks all three axes to the middle throw’s current angular speed. A backward hand velocity flags an unrealistic combination.</p>
        <p>Elbow flexion is measured from a straight arm. The joint motion illustrates a calibrated stroke.</p>
        <p><a href="https://www.mdpi.com/2076-3417/13/14/8155" target="_blank" rel="noopener noreferrer">Throwing motion</a>
          · <a href="https://openstax.org/books/university-physics-volume-1/pages/11-2-angular-momentum" target="_blank" rel="noopener noreferrer">Angular momentum</a></p>
      </details>
      <details>
        <summary>Controls</summary>
        <dl>
          <dt>Gold diamond</dt><dd>Jump to release</dd>
          <dt>Coloured lines</dt><dd>Flight from release to first contact</dd>
          <dt>Click a value</dt><dd>Adjust speed, range or grip</dd>
          <dt>Click a dial</dt><dd>Follow that axe or return to Overview</dd>
          <dt>Drag scene</dt><dd>Orbit</dd>
          <dt>Shift + drag</dt><dd>Pan</dd>
          <dt>Wheel or pinch</dt><dd>Zoom</dd>
          <dt>Drag axe</dt><dd>Scrub time</dd>
          <dt>Drag target</dt><dd>Change range</dd>
          <dt>Drag arrow</dt><dd>Change speed</dd>
          <dt>Double-click</dt><dd>Restore overview</dd>
          <dt>Space</dt><dd>Play or pause</dd>
          <dt>← →</dt><dd>Step through the throw</dd>
          <dt>Home / End</dt><dd>Beginning / impact</dd>
          <dt>D</dt><dd>Switch between time and distance</dd>
          <dt>C / L / M</dt><dd>Camera / loop / sound</dd>
          <dt>F / H / R</dt><dd>Full screen / hide controls / reset</dd>
        </dl>
      </details>
      <details>
        <summary>Credits and licences</summary>
        <pre id="credits"></pre>
      </details>
    </div>`
  get('credits').textContent=notices
  forces.innerHTML=`
    <div class="guide-top">
      <h2 id="forces-title">Free-body diagrams</h2><output id="force-speed"></output>
      <button class="icon-button" data-icon="close" id="close-forces" aria-label="Close" autofocus></button>
    </div>
    <div id="figures"></div>
    <p>Weight acts through the centre of mass C. Without air resistance, it exerts no torque about C and the axe keeps its release spin.</p>
    <p>Force arrows are schematic. Dashed arrows show motion.</p>`
  icons(notes)
  icons(forces)
  const sample=forceFigures(get('figures'),engine,axe,()=>current().trials[subject()].shot)
  get('show-diagrams').onclick=()=>{
    const {shot,color}=current().trials[subject()]
    get('force-speed').textContent=shot.speed.toFixed(1)+' m/s'
    get('force-speed').style.color=hex(color)
    forces.showModal()
    forces.scrollTop=0
  }
  get('close-forces').onclick=()=>forces.close()
  forces.onclick=e=>{if (e.target===forces) forces.close()}
  get('close-guide').onclick=()=>notes.close()
  notes.onclick=e=>{if (e.target===notes) notes.close()}
  get('guide').onclick=()=>{
    pause()
    const comparison=current()
    const {trials}=comparison
    get('release-chart').innerHTML=releaseDiagram(comparison)
    get('premise').textContent=trials[0].shot.spin.kind==='linked'
      ? 'A faster swing gives the axe more spin and less time to turn. With the same grip and motion, those effects nearly cancel.'
      : 'Spin is locked. The faster axe has less time to rotate, so it makes fewer turns.'
    get('sample-throws').innerHTML=trials.map(({shot,end,color})=>
      `<tr style="--tint:${hex(color)}"><td>${shot.speed} m/s</td><td>${shot.angle.toFixed(1)}°</td><td>${end.omega.toFixed(1)} rad/s</td><td>${end.duration.toFixed(3)} s</td><td>${degrees(end.rotation)}</td><td>${degrees(end.radiansPerMetre)}</td></tr>`
    ).join('')
    notes.showModal()
    notes.scrollTop=0
  }
  return sample
}
