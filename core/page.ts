import type { Item } from './types.ts'

const LEAF = new Set(['p', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'summary']), BOX = new Set(['ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'details'])
const INLINE = new Set(['strong', 'em', 'u', 's', 'code', 'a', 'mark', 'span']), AS: Record<string, string> = { h1: 'h2', b: 'strong', i: 'em', del: 's', strike: 's', ins: 'u', tfoot: 'tbody' }
const GONE = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'object', 'svg', 'button', 'select', 'textarea', 'video', 'audio', 'canvas', 'head', 'title'])
const FLOW = new Set(['abbr', 'cite', 'small', 'big', 'font', 'time', 'label', 'q', 'kbd', 'samp', 'var', 'dfn', 'bdi', 'bdo', 'wbr', 'picture', 'source', 'math', 'tt', 'center', 'data', 'output', 'ruby', 'rt', 'rp'])
const NEED: Record<string, string> = { ul: 'li', ol: 'li', tr: 'td', table: 'tbody', thead: 'tr', tbody: 'tr' }
const INSIDE: Record<string, string[]> = { li: ['ul', 'ol'], tr: ['table', 'thead', 'tbody'], td: ['tr'], th: ['tr'], thead: ['table'], tbody: ['table'] }
const UP: Record<string, string> = Object.fromEntries([...'0123456789+-−n'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻ⁿ'][i]]))

const attr = (s: string, name: string) => { const m = s.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').trim() }
const raise = (s: string) => {
  const t = s.replace(/&nbsp;/g, ' ').trim()
  if (/^[\d+\-−n,–\s]+$/.test(t) && /[\d+\-−n]/.test(t)) return [...t].map(c => UP[c] ?? c).join('')
  return !t || /^(st|nd|rd|th|tm)$/i.test(t) || !/^[\p{L}\p{N}]/u.test(t) ? t : '^' + t
}

export function tidy(html: string): string {
  const stack: string[] = [], out: string[] = []
  let skip = '', deep = 0, up: string | null = null
  const top = () => stack.at(-1) ?? '', leaf = () => stack.findLastIndex(t => LEAF.has(t))
  const push = (t: string, more = '') => { stack.push(t); out.push(`<${t}${more}>`) }
  const pop = (to: number) => { while (stack.length > to) out.push(`</${stack.pop()}>`) }
  const shut = () => { const at = leaf(); if (at >= 0) pop(at) }
  const room = () => { while (NEED[top()]) push(NEED[top()]) }
  const ready = () => { if (leaf() < 0) { room(); push('p') } }
  const say = (raw: string) => {
    const s = raw.replace(/</g, '&lt;').replace(/>/g, '&gt;')
    if (up !== null) { up += s; return }
    if (leaf() < 0 && !s.replace(/&nbsp;/g, ' ').trim()) return
    ready(); out.push(stack.includes('pre') ? s : s.replace(/\s+/g, ' '))
  }
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi)) {
    if (m[0].startsWith('<!')) continue
    if (!m[2]) { if (!skip) say(m[0]); continue }
    const end = !!m[1], was = m[2].toLowerCase(), t = AS[was] ?? was, a = m[3]
    if (skip) { if (t === skip) { deep += end ? -1 : 1; if (!deep) skip = '' } continue }
    if (GONE.has(t)) { if (!end) { skip = t; deep = 1 } continue }
    if (t === 'sup') { if (!end) up = ''; else if (up !== null) { const s = raise(up); up = null; if (s) say(s.replace(/&lt;/g, '<').replace(/&gt;/g, '>')) } continue }
    if (up !== null || t === 'sub' || FLOW.has(t)) continue
    if (t === 'br') { if (leaf() >= 0) out.push('<br>'); continue }
    if (t === 'hr') { shut(); if (!NEED[top()]) out.push('<hr>'); continue }
    if (t === 'img') {
      const src = attr(a, 'src'), alt = attr(a, 'alt').replace(/\s+/g, ' '), high = +attr(a, 'height') || 99
      if (alt && (alt.length <= 2 || high <= 24)) { say(alt.replace(/&lt;/g, '<').replace(/&gt;/g, '>')); continue }
      if (!/^(?:https?:\/\/|\/media\/[\w.-]+$|data:image\/(?:png|jpeg|gif|webp);base64,)/i.test(src) || high <= 2) continue
      shut(); room(); out.push(`<img src="${src}"${alt ? ` alt="${alt}"` : ''}>`); continue
    }
    if (INLINE.has(t)) {
      if (end) { const at = stack.lastIndexOf(t); if (at > leaf()) pop(at); continue }
      const href = t === 'a' ? attr(a, 'href') : '', ink = t === 'span' ? attr(a, 'data-ink') : ''
      if ((t === 'a' && !/^(https?:\/\/|mailto:)/i.test(href)) || (t === 'span' && !/^(red|pink|orange)$/.test(ink)) || stack.includes(t)) continue
      ready(); push(t, href ? ` href="${href}"` : ink ? ` data-ink="${ink}"` : ''); continue
    }
    if (end) { if (LEAF.has(t) || BOX.has(t)) { const at = stack.lastIndexOf(t); if (at >= 0 && (BOX.has(t) || at === leaf())) pop(at) } else shut(); continue }
    shut()
    if (BOX.has(t)) {
      if (INSIDE[t]) {
        const at = stack.findLastIndex(x => INSIDE[t].includes(x))
        if (at < 0 || at < stack.lastIndexOf('table')) continue
        pop(at + 1)
      } else room()
      const span = (k: string) => { const n = +attr(a, k); return n > 1 && n < 100 ? ` ${k}="${Math.floor(n)}"` : '' }
      push(t, t === 'td' || t === 'th' ? span('colspan') + span('rowspan') : '')
    } else if (LEAF.has(t)) { room(); push(t) }
  }
  if (up) say(raise(up))
  pop(0)
  let s = out.join(''), last = ''
  while (s !== last) { last = s; s = s.replace(/<(strong|em|u|s|code|a|mark|span)(?: [^>]*)?>(\s*)<\/\1>/g, '$2').replace(/<(p|h\d|li|ul|ol|blockquote|tr|tbody|thead|table)>(?:\s|&nbsp;|<br>)*<\/\1>/g, '') }
  return s.replace(/(?:\s|<br>)+<\/(p|h\d|li)>/g, '</$1>').trim()
}

export function stampOf(html: string): string {
  let a = 5381, b = 52711
  for (let i = 0; i < html.length; i++) { const c = html.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0 }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}
export function madeOf(it: Pick<Item, 'source' | 'sections'>, files: { id: number }[]): { web: boolean; file: number; fresh: boolean } {
  const [file, stamp] = (it.source.made ?? '').split('.'), html = it.sections.find(s => s.key === 'fulltext')?.html ?? '', have = files.some(f => f.id === +file)
  return { web: it.source.study === 'web' && !!html, file: have ? +file : 0, fresh: have && stamp === stampOf(html) }
}

export function samePage(url: string): string {
  try {
    const u = new URL(url)
    for (const k of [...u.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid|mc_[ce]id|igshid|ref|ref_src)$/i.test(k)) u.searchParams.delete(k)
    return (u.host.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search).toLowerCase()
  } catch { return url }
}
export function openWeb(url: string): boolean {
  try {
    const { protocol, hostname: h } = new URL(url)
    if (!/^https?:$/.test(protocol) || h.startsWith('[') || !h.includes('.') || /(^|\.)(localhost|local|internal|lan|home\.arpa)\.?$/i.test(h)) return false
    return !/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(h)
  } catch { return false }
}
export const picturesIn = (html: string): string[] => [...new Set([...html.matchAll(/<img\b[^>]*?\ssrc="([^"]*)"/g)].map(m => m[1]).filter(s => !s.startsWith('/media/')))]
export function withPictures(html: string, got: Map<string, string>): string {
  return html.replace(/<img\b[^>]*?\ssrc="([^"]*)"[^>]*>/g, (all, src: string) => {
    if (src.startsWith('/media/') || !got.has(src)) return all
    const to = got.get(src)!, alt = attr(all, 'alt')
    return to ? `<img src="${to}"${alt ? ` alt="${alt}"` : ''}>` : /^https?:/i.test(src) ? `<p><a href="${src}">Picture on the website${alt ? `: ${alt}` : ''}</a></p>` : ''
  })
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const LOOK = `body{font:11.5pt/1.55 Georgia,serif;color:#17201e;margin:0;overflow-wrap:anywhere}h1{font-size:21pt;line-height:1.2;margin:0 0 6pt}h2{font-size:15.5pt;margin:18pt 0 5pt}h3{font-size:13pt;margin:14pt 0 4pt}h4,h5,h6{font-size:11.5pt;margin:12pt 0 3pt}h1,h2,h3,h4,h5,h6{break-after:avoid}
p{margin:0 0 8pt;orphans:2;widows:2}ul,ol{margin:0 0 8pt;padding-left:20pt}li{margin:0 0 3pt}li>p{margin:0 0 3pt}a{color:#2b625b}img{display:block;max-width:100%;max-height:7.5in;margin:8pt 0;break-inside:avoid}blockquote{margin:8pt 0;padding-left:12pt;border-left:2pt solid #b9c7c3}
table{border-collapse:collapse;width:100%;margin:8pt 0;font-size:9.5pt;line-height:1.4}td,th{border:.5pt solid #9aa7a3;padding:3pt 5pt;text-align:left;vertical-align:top}th{background:#eef2f1}td p,th p{margin:0}tr{break-inside:avoid}thead{display:table-header-group}pre{white-space:pre-wrap;font:9pt/1.45 Menlo,monospace;background:#f3f5f4;padding:7pt}code{font-family:Menlo,monospace;font-size:.88em}mark{background:#fff0a8}hr{border:0;border-top:.5pt solid #b9c7c3;margin:12pt 0}
[data-ink=red]{color:#b3261e}[data-ink=pink]{color:#b0307a}[data-ink=orange]{color:#b35c00}header{border-bottom:.75pt solid #b9c7c3;padding-bottom:8pt;margin-bottom:14pt}header p{margin:0;font-size:9.5pt;color:#5d6966}`
export function printed(it: Pick<Item, 'title' | 'source' | 'created'>, html: string): string {
  const s = it.source, by = [s.journal, s.authors, s.year].filter(Boolean).map(x => esc(x!)).join(' · '), url = /^https?:\/\//i.test(s.url ?? '') ? esc(s.url!) : ''
  const on = new Date(it.created).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(it.title || 'Webpage')}</title><style>${LOOK}</style><header><h1>${esc(it.title || 'Webpage')}</h1>${by ? `<p>${by}</p>` : ''}${url ? `<p><a href="${url}">${url}</a></p>` : ''}<p>Saved ${on}</p></header>${tidy(html).replace(/<details>/g, '<details open>')}</html>`
}
