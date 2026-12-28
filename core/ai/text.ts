export const STOP = new Set('the and for with from that this what when which should how does did are was were can could would has have had into than then them they their there about after before between during who why your you not patient patients most best next step treatment management diagnosis first line used use give given his her its our'.split(' '))
export const terms = (s: string) => [...new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(w => (w.length > 2 || /\d/.test(w)) && !STOP.has(w)))]
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()

export function chunk(text: string, size: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const s of text.replace(/\s+/g, ' ').split(/(?<=[.!?;])\s+(?=[A-Z0-9("])/)) {
    if (cur && cur.length + s.length > size) { out.push(cur.trim()); cur = '' }
    if (s.length > size * 1.5) { for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size)) } else cur += ' ' + s
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

export function quoted(quote: string, source: string): boolean {
  const q = fold(quote), s = fold(source)
  if (q.length < 12) return false
  if (s.includes(q)) return true
  const w = q.split(' ')
  if (w.length < 6) return false
  let hit = 0
  for (let i = 0; i + 3 <= w.length; i++) if (s.includes(w.slice(i, i + 3).join(' '))) hit++
  return hit / (w.length - 2) >= 0.8
}

export const stemmed = (s: string) => fold(s).split(' ').filter(w => (w.length > 2 || /\d/.test(w)) && !STOP.has(w)).map(w => w.length > 4 ? w.replace(/(ies|es|s|ing|ed|ly)$/, '') : w)
export function proof(answer: string, whole: string, quote: string, source: string, fit: (t: string) => boolean = () => true): string {
  const key = [...new Set(stemmed(answer))], all = [...new Set(stemmed(whole))]
  const share = (want: string[], text: string) => { const have = ` ${stemmed(text).join(' ')} `; return want.length ? want.filter(w => have.includes(` ${w}`)).length / want.length : 0 }
  const backs = (t: string) => share(key, t) >= 0.6 && share(all, t) >= 0.4
  if (quoted(quote, source) && fit(quote) && backs(quote)) return quote.trim().replace(/^["“”]+|["“”]+$/g, '')
  const best = source.replace(/\s+/g, ' ').split(/(?<=[.!?;])\s+(?=[A-Z0-9("])/).filter(t => t.length > 11 && t.length < 600 && fit(t) && backs(t)).map(t => ({ t, s: share(all, t) + share(key, t) - t.length / 1500 })).sort((a, b) => b.s - a.s)[0]
  return best?.t.trim() ?? ''
}
const SIGNS: Record<string, string> = { ge: '≥', geq: '≥', le: '≤', leq: '≤', pm: '±', times: '×', rightarrow: '→', to: '→', approx: '≈', uparrow: '↑', downarrow: '↓', alpha: 'α', beta: 'β', gamma: 'γ', mu: 'µ', circ: '°', degree: '°' }
export const plainMath = (t: string) => t.replace(/\$([^$\n]{1,60})\$/g, (m, x: string) => /\\[a-z]|[<>=^_≥≤]/i.test(x) ? x.replace(/\\(?:text|mathrm)\{([^}]*)\}/g, '$1').replace(/\\([a-z]+)/gi, (w, k: string) => SIGNS[k] ?? w).replace(/[_^]\{?([^{}\s]+)\}?/g, '$1').trim() : m)
