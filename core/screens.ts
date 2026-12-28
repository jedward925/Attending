export interface Box { x: number; y: number; width: number; height: number }
export interface Screen { id: number; area: Box }

const over = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
export const homeOf = (all: Screen[], at: Box): Screen => all.reduce((best, s) => over(s.area, at) > over(best.area, at) ? s : best)
export const within = ({ x, y, width, height }: Box): Box => { const w = Math.round(width * 0.9), h = Math.round(height * 0.9); return { x: Math.round(x + (width - w) / 2), y: Math.round(y + (height - h) / 2), width: w, height: h } }
export function beside(all: Screen[], at: Box): { at: Box; full: boolean } {
  const home = homeOf(all, at), other = all.find(s => s.id !== home.id)
  if (other) return { at: within(other.area), full: true }
  const { x, y, width, height } = home.area, half = Math.round(width / 2)
  return { at: { x: x + width - half, y, width: half, height }, full: false }
}
