import type { Engine } from './engine'
import type { Comparison } from './synchrony'
import { soundtrack } from './effects'

const fade = .006

export function createAudio(engine: Engine) {
  let context: AudioContext | undefined
  let current: { source: AudioBufferSourceNode, gain: AudioParam, begin: number } | undefined
  let cache: { sequence: Comparison, rate: number, buffer: AudioBuffer } | undefined

  function stop() {
    if (!context || !current) return
    const { source, gain, begin } = current
    const now = context.currentTime
    // A second click may arrive before the first fade-in has finished.
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(Math.min(1,(now-begin)/fade),now)
    gain.linearRampToValueAtTime(0,now+fade)
    source.stop(now+fade)
    current = undefined
  }

  function start(sequence: Comparison, elapsed: number, rate: number) {
    stop()
    if (!window.AudioContext) return
    context ??= new AudioContext()
    const ctx = context
    void ctx.resume()
    if (cache?.sequence !== sequence || cache.rate !== rate) {
      const { left, right } = soundtrack(engine,sequence,rate)
      const buffer = ctx.createBuffer(2,left.length,engine.audioRate)
      buffer.copyToChannel(left,0)
      buffer.copyToChannel(right,1)
      cache = { sequence,rate,buffer }
    }
    const source = ctx.createBufferSource()
    source.buffer = cache.buffer
    const bus = ctx.createGain()
    source.connect(bus).connect(ctx.destination)
    source.onended = () => {
      source.disconnect()
      bus.disconnect()
      if (current?.source === source) current = undefined
    }
    const begin = ctx.currentTime
    const gain = bus.gain
    gain.setValueAtTime(0,begin)
    gain.linearRampToValueAtTime(1,begin+fade)
    current = { source,gain,begin }
    source.start(begin,Math.max(0,(sequence.lead+elapsed)/rate))
  }

  return {start,stop}
}
