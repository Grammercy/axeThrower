import { clamp } from './drawing.ts'
import { speedColor } from './palette.ts'
import { windUp } from './course.ts'
import type { Engine, Spin } from './engine.ts'

export type Alignment = 'distance' | 'time'
export type Settings = { speeds: [number, number, number]; distance: number; grip: number; spin: Spin }

export const defaults = (): Settings => ({ speeds: [8,12,16], distance:4, grip:.265, spin:{kind:'linked'} })

export function compareThrows(engine: Engine, settings: Settings, alignment: Alignment) {
  const { distance, grip, spin } = settings
  const trials = settings.speeds.map(speed => {
    const angle = engine.aim(speed,distance,grip,spin)
    const shot = engine.solve({ speed,distance,angle,grip,spin })
    return { shot, color:speedColor(speed), end:engine.sample(shot,1), lead:windUp(shot) }
  })
  const lead = Math.max(...trials.map(t => t.lead))
  const reference = Math.min(...trials.map(t => t.end.vx))
  const travel = Math.max(...trials.map(t => t.end.x))
  const matched = alignment === 'distance'
  const blend = matched ? 1 : 0
  const timeSpan = Math.max(...trials.map(t => t.end.duration))
  const distanceSpan = travel/reference
  const span = matched ? distanceSpan : timeSpan
  const duration = lead+span

  // Aim changes the horizontal component of velocity. Match swing phase
  // before release, then use the actual horizontal speed of each axe.
  function pace(trial: typeof trials[number], held: boolean) {
    if (!matched) return 1
    return held ? trial.lead/lead : reference/trial.end.vx
  }

  // Retiming a lane through its own solved motion keeps the axe in the hand
  // before release and on the parabola afterwards, even when leaving a stop.
  function sample(time: number, mix:number=blend) {
    const held = time<0
    const clock = held ? time : time*(timeSpan/span)
    const aligned = held ? time : time*(distanceSpan/span)
    return trials.map(trial => {
      const a = clamp(clock,-trial.lead,trial.end.duration)
      const b = clamp(aligned*(held ? trial.lead/lead : reference/trial.end.vx),-trial.lead,trial.end.duration)
      const local = mix===0 ? a : mix===1 ? b : a+(b-a)*mix
      const fraction = clamp(local/trial.end.duration,0,1)
      return {
        ...trial, time: local, fraction,
        frame: engine.sample(trial.shot,fraction),
        stroke: engine.stroke(trial.shot,local),
        stopped: fraction >= 1-1e-8,
      }
    })
  }

  function seek(index: number, seconds: number) {
    const t = seconds/pace(trials[index],seconds<0)
    return clamp((lead+t)/duration,0,1)
  }

  function timeline(time:number,mix:number=blend) {
    const phase = time<0 ? time/lead : time/span
    const length = lead+timeSpan+(distanceSpan-timeSpan)*mix
    const zero = lead/length
    const cursor = zero+phase*(phase<0 ? zero : 1-zero)
    const impacts = trials.map(({end})=>(lead+end.duration+(end.x/reference-end.duration)*mix)/length)
    return { zero,cursor,impacts,phase,length,mix }
  }

  return { trials, alignment, lead, span, duration, reference, travel, blend, timeSpan, sample, timeline, seek, pace }
}

export type Comparison = ReturnType<typeof compareThrows>
export type Moment = ReturnType<Comparison['sample']>[number]
