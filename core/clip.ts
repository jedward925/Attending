import type { Core } from './core.ts'
import type { Source } from './types.ts'
import { studyOf } from './studies.ts'
import { suggest, WEB_PARTS } from './taxonomy.ts'
import { stemmed } from './ai/text.ts'
import { lacksPaper } from './where.ts'
import { samePage, tidy } from './page.ts'
import { kindOf } from './taxonomy.ts'
import { strip } from './util.ts'

export interface Clip { title: string; doi: string; pmid: string; url: string; authors: string; journal: string; year: string; abstract: string; html?: string }
export interface Clipped { status: 'saved' | 'added' | 'have'; id: number; title: string; lacks?: boolean; web?: boolean }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const abstractHtml = (s: string) => `<p>${esc(s)}</p>`
const line = (v: unknown, most: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : ''
export const doiOf = (s: string) => s.match(/\b10\.\d{4,9}\/[^\s"<>]+[^\s"<>.,;)]/)?.[0] ?? ''
const author = (a: string) => { const [last, first] = a.includes(',') ? a.split(/,\s*/) : [a.split(' ').at(-1)!, a.split(' ').slice(0, -1).join(' ')]; return `${last} ${(first ?? '').split(/[\s.-]+/).map(w => w[0] ?? '').join('').toUpperCase()}`.trim() }

export function clean(m: Record<string, unknown>): Clip {
  const url = line(m.url, 2000), html = typeof m.html === 'string' ? tidy(m.html.length > 8e6 ? m.html.replace(/data:image\/[^"']*/g, '').slice(0, 8e6) : m.html) : ''
  return {
    ...(html ? { html } : {}),
    title: line(m.title, 400).replace(/\s*\|[^|]*$/, '').replace(/\.$/, ''), doi: doiOf(line(m.doi, 200)), pmid: /^\d{1,9}$/.test(line(m.pmid, 12)) ? line(m.pmid, 12) : '', url: /^https?:\/\//i.test(url) ? url : '',
    authors: html ? line(m.authors, 160).replace(/^by:?\s+/i, '') : line(m.authors, 6000).split(/;\s*/).filter(Boolean).map(author).join(', '), journal: line(m.journal, 120), year: /^\d{4}$/.test(line(m.year, 9)) ? line(m.year, 9) : '', abstract: line(m.abstract, 12000),
  }
}

const flat = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')
export function find(core: Core, m: Pick<Clip, 'doi' | 'pmid' | 'title'>, not = 0): number {
  const all = core.db.all(`select id, title, source from items where trashed=0 and kind in ('case', 'article') and id<>? order by id`, not).map(r => ({ id: r.id as number, title: flat(r.title), source: JSON.parse(r.source) as Source }))
  const doi = m.doi.toLowerCase(), title = flat(m.title)
  return (all.find(r => (doi && r.source.doi?.toLowerCase() === doi) || (m.pmid && r.source.pmid === m.pmid)) ?? all.find(r => title.length > 24 && r.title === title && !(doi && r.source.doi) && !(m.pmid && r.source.pmid)))?.id ?? 0
}

function clipPage(core: Core, m: Clip, html: string): Clipped {
  return core.db.tx(() => {
    const at = samePage(m.url), old = m.url && core.db.all(`select id, title, source from items where trashed=0 and kind='article' and json_extract(source, '$.study')='web'`).find(r => samePage(JSON.parse(r.source).url ?? '') === at)
    if (old) return { status: 'have', id: old.id, title: old.title, web: true }
    const g = suggest(strip(html).slice(0, 6000), m.title), source = Object.fromEntries(Object.entries({ journal: m.journal, authors: m.authors, year: m.year, url: m.url, study: 'web' }).filter(x => x[1])) as Source
    const id = core.library.create('article', { title: m.title, tags: ['to-read'], systems: g.systems, specialty: g.specialty, source, sections: [...kindOf('article').sections().filter(s => WEB_PARTS.includes(s.key)), { key: 'fulltext', label: 'Page text', html }] })
    core.library.mark(id, m.title || '-')
    return { status: 'saved', id, title: m.title, web: true }
  })
}
export function clip(core: Core, m: Clip, pdf?: Uint8Array): Clipped {
  if (m.html && !pdf) return clipPage(core, m, m.html)
  return core.db.tx(() => {
    const name = (m.title.replace(/[^\p{L}\p{N} ,()-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Article') + '.pdf', have = find(core, m)
    if (have) {
      const it = core.library.get(have)
      if (!pdf || it.files.length) return { status: 'have', id: have, title: it.title, lacks: lacksPaper(it, it.files.length) }
      core.attach(have, name, pdf)
      core.library.clearFill(have, true)
      core.library.mark(have, '-')
      return { status: 'added', id: have, title: it.title }
    }
    const { title, abstract, ...source } = m, g = suggest(abstract, title), study = studyOf({ title, text: abstract })
    const id = core.library.create('article', { title, tags: ['to-read'], systems: g.systems, specialty: g.specialty, source: Object.fromEntries(Object.entries({ ...source, abs: pdf ? abstract : '' }).filter(x => x[1])) })
    if (study === 'case') core.library.retype(id, 'case')
    if (abstract && !pdf) core.library.addPart(id, { key: 'abstract', label: 'Abstract', html: abstractHtml(abstract) })
    if (pdf) core.attach(id, name, pdf)
    core.library.mark(id, title || '-')
    return { status: 'saved', id, title }
  })
}

export function sameArticle(title: string, doi: string, text: string): boolean {
  const want = [...new Set(stemmed(title))], head = text.slice(0, 9000), tight = (s: string) => s.toLowerCase().replace(/\s+/g, '')
  if (text.trim().length < 300) return true
  if (/form for disclosure of potential conflicts|this supplement contains/i.test(head.slice(0, 1500)) || /supplement(?:ary|al)?\s+(?:appendix|materials?)/i.test(head.slice(0, 300))) return false
  if (want.length < 3) return true
  const have = ` ${stemmed(head).join(' ')} `, near = tight(head)
  return want.filter(w => have.includes(` ${w}`) || (w.length > 6 && near.includes(w))).length / want.length >= 0.5 || (!!doi && near.includes(tight(doi)))
}
