export const DAY = 86400000
export const ROLLOVER = 4

export function dayOf(ms: number): number {
  const d = new Date(ms)
  d.setHours(d.getHours() - ROLLOVER)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}
export function dayStart(day: number): number {
  const d = new Date(day * DAY)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), ROLLOVER).getTime()
}
export const dayLabel = (day: number) => new Date(day * DAY).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })

export const strip = (html: string) => html.replace(/<(br|\/p|\/div|\/li|\/h\d|\/td)[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

export function gap(ms: number): string {
  const min = ms / 60000
  if (min < 1) return '<1m'
  if (min < 60) return `${Math.round(min)}m`
  if (min < 1440) return `${Math.round(min / 60)}h`
  const d = ms / DAY
  if (d < 30.5) return `${Math.round(d)}d`
  if (d < 365) return `${+(d / 30.44).toFixed(1)}mo`
  return `${+(d / 365.25).toFixed(1)}y`
}
export const tagList = (s: string) => s.split(' ').filter(Boolean)
export const tagText = (t: string[]) => t.length ? ' ' + [...new Set(t.map(x => x.trim().replace(/\s+/g, '_')).filter(Boolean))].join(' ') + ' ' : ''
