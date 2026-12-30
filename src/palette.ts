export const palette = {
  gold: 0xffce67,
  mint: 0x6ce6c1,
  vermilion: 0xff7354,
  chalk: 0xe5eaf1,
}
export const hex = (color:number) => '#' + color.toString(16).padStart(6,'0')

// One stop every two m/s. Equal speed always has the same colour, in any lane.
const stops = [0x56f0c7,0x49d9f5,0x72adff,0xd39aff,0xff8061,0xff4955]
export function speedColor(speed:number) {
  const n = (speed-8)/2
  const i = Math.min(Math.floor(n),stops.length-2)
  const blend = (shift:number) => {
    const a = (stops[i]>>shift)&255, b = (stops[i+1]>>shift)&255
    return Math.round(a+(b-a)*(n-i))<<shift
  }
  return blend(16)|blend(8)|blend(0)
}
