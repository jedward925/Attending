import { WATCH_QUERIES } from './watch.ts'
import { dated, guidelineFrom, guidelineQuery, type Condition, type Guideline, type Summary } from './guidelines.ts'

export interface Paper { pmid: string; pmcid: string; doi: string; title: string; authors: string; journal: string; year: string; types: string[]; abstract: { label: string; text: string }[] }
export type Kind = 'best' | 'guideline' | 'trial' | 'any'

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const text = (s = '') => s.replace(/<[^>]+>/g, '').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => { if (e[0] !== '#') return NAMED[e] ?? m; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '' }).replace(/\s+/g, ' ').trim()
const one = (x: string, tag: string) => x.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? ''
const all = (x: string, tag: string) => [...x.matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => ({ attrs: m[1] ?? '', body: m[2] }))
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function parsePapers(xml: string): Paper[] {
  return all(xml, 'PubmedArticle').map(({ body }) => {
    const art = one(body, 'Article'), issue = one(art, 'PubDate'), data = body.slice(body.lastIndexOf('<PubmedData')).replace(/<ReferenceList>[\s\S]*<\/ReferenceList>/, '')
    const id = (t: string) => text(all(data, 'ArticleId').find(a => a.attrs.includes(`"${t}"`))?.body)
    const names = all(one(art, 'AuthorList'), 'Author').map(a => text(one(a.body, 'CollectiveName')) || [text(one(a.body, 'LastName')), text(one(a.body, 'Initials'))].filter(Boolean).join(' ')).filter(Boolean)
    return {
      pmid: text(one(body, 'PMID')), pmcid: id('pmc'), doi: id('doi') || text(all(art, 'ELocationID').find(a => a.attrs.includes('doi'))?.body), title: text(one(art, 'ArticleTitle')).replace(/\.$/, ''),
      authors: names.length > 6 ? names.slice(0, 6).join(', ') + ', et al.' : names.join(', '), journal: text(one(one(art, 'Journal'), 'ISOAbbreviation')) || text(one(one(art, 'Journal'), 'Title')),
      year: text(one(issue, 'Year')) || text(one(issue, 'MedlineDate')).slice(0, 4), types: all(one(art, 'PublicationTypeList'), 'PublicationType').map(t => text(t.body)),
      abstract: all(one(art, 'Abstract'), 'AbstractText').map(a => { const l = text(a.attrs.match(/Label="([^"]*)"/)?.[1]); return { label: l ? l[0] + l.slice(1).toLowerCase() : '', text: text(a.body) } }).filter(a => a.text),
    }
  }).filter(p => p.pmid && p.title && !p.types.some(t => /^Retracted|Retraction/.test(t)))
}

export function parseFull(xml: string): string {
  const body = one(xml, 'body').replace(/<(table-wrap|fig|disp-formula|supplementary-material|boxed-text)(\s[^>]*)?>[\s\S]*?<\/\1>/g, '').replace(/<xref ref-type="bibr"[^>]*>[\s\S]*?<\/xref>/g, '').replace(/\[[\s,–-]*\]/g, '')
  return [...body.matchAll(/<(title|p)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)].map(m => { const t = text(m[2]); return t ? m[1] === 'title' ? `<h3>${esc(t)}</h3>` : `<p>${esc(t)}</p>` : '' }).join('')
}

const FILTER: Record<Kind, string> = {
  best: ' AND (guideline[pt] OR practice guideline[pt] OR consensus development conference[pt] OR systematic review[pt] OR meta-analysis[pt] OR randomized controlled trial[pt] OR review[pt])',
  guideline: ' AND (guideline[pt] OR practice guideline[pt] OR consensus development conference[pt] OR consensus statement[ti] OR guideline*[ti])',
  trial: ' AND randomized controlled trial[pt]', any: '',
}
const TEACH = ' AND (review[pt] OR systematic review[pt] OR guideline[pt] OR practice guideline[pt] OR consensus development conference[pt])'
export const TOP = ['N Engl J Med', 'JAMA', 'Lancet']
const LEADING = ['BMJ', 'Ann Intern Med', 'JAMA Intern Med', 'Am Fam Physician', 'Cleve Clin J Med', 'Mayo Clin Proc', 'Am J Med', 'Med Clin North Am', 'NEJM Evid', 'JAMA Netw Open', 'Circulation', 'J Am Coll Cardiol', 'Eur Heart J', 'JAMA Cardiol', 'Chest', 'Am J Respir Crit Care Med', 'Lancet Respir Med', 'Thorax', 'Crit Care Med', 'Intensive Care Med', 'Gastroenterology', 'Am J Gastroenterol', 'Gut', 'Hepatology', 'J Hepatol', 'Clin Gastroenterol Hepatol', 'Lancet Gastroenterol Hepatol', 'Am J Kidney Dis', 'J Am Soc Nephrol', 'Clin J Am Soc Nephrol', 'Kidney Int', 'Diabetes Care', 'J Clin Endocrinol Metab', 'Lancet Diabetes Endocrinol', 'Thyroid', 'Blood', 'Blood Adv', 'J Thromb Haemost', 'Lancet Haematol', 'J Clin Oncol', 'Clin Infect Dis', 'Lancet Infect Dis', 'Arthritis Rheumatol', 'Ann Rheum Dis', 'Lancet Rheumatol', 'Neurology', 'Stroke', 'JAMA Neurol', 'Lancet Neurol', 'JAMA Dermatol', 'J Am Acad Dermatol', 'Obstet Gynecol', 'JAMA Psychiatry', 'Am J Psychiatry', 'J Hosp Med', 'J Gen Intern Med']
const LOOSE = /^(acute|chronic|disease|syndrome|disorder|infection|failure|type|primary|secondary|idiopathic|severe|with|and|the|for|of|in|on|to|an?|\d+)$/
const stems = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(Boolean).map(w => w.length > 4 ? w.replace(/(ies|es|is|s|y)$/, '') : w)
export function fits(topic: string, title: string): number {
  const plain = topic.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean), t = ` ${stems(title).join(' ')} `
  for (const [a, b] of [['acute', 'chronic'], ['chronic', 'acute']]) if (plain.includes(a) && t.includes(` ${b} `) && !t.includes(` ${a} `)) return 0
  const tight = plain.filter(w => !LOOSE.test(w)), want = stems((tight.length ? tight : plain).join(' '))
  return want.length ? want.filter(w => t.includes(` ${w}`)).length / want.length : 0
}
const FILLER = /^(diagnosis|diagnostic|treatment|management|managing|evaluation|review|clinical|adults?|patients?|people|their|its|complications|overview|update)$/
const broad = (topic: string, title: string) => { const l = title.split(/[:?]/)[0].toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && !LOOSE.test(w) && !FILLER.test(w)), have = ` ${stems(topic).join(' ')} `; return l.length ? l.filter(w => have.includes(` ${stems(w)[0]}`)).length / l.length : 1 }
const among = (l: string[]) => `(${l.map(j => `"${j}"[jour]`).join(' OR ')})`
const FIRST = among(TOP), NEXT = among(LEADING)
export class PubMed {
  private known = new Map<string, Paper>()
  private last = 0
  private gap: number
  constructor(private base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils') { this.gap = base.startsWith('http://127.0.0.1') ? 0 : 380 }
  private async get(tool: string, q: Record<string, string>, signal?: AbortSignal, again = 2): Promise<string> {
    const wait = this.last + this.gap - Date.now()
    this.last = Math.max(Date.now(), this.last + this.gap)
    if (wait > 0) await new Promise(r => setTimeout(r, wait))
    const limit = AbortSignal.timeout(20000)
    try {
      const r = await fetch(`${this.base}/${tool}.fcgi`, { method: 'POST', body: new URLSearchParams({ tool: 'attending', ...q }), signal: signal ? AbortSignal.any([signal, limit]) : limit })
      if (r.status === 429 && again) { await new Promise(ok => setTimeout(ok, 1200)); return await this.get(tool, q, signal, again - 1) }
      if (!r.ok) throw new Error(`PubMed is not answering right now (${r.status}). Try again in a moment.`)
      return await r.text()
    } catch (e) {
      if (signal?.aborted) throw new Error('Stopped.')
      if ((e as Error).name === 'TimeoutError' || e instanceof TypeError) throw new Error('PubMed could not be reached. Check your connection.')
      throw e
    }
  }
  async browse(query: string, kind: Kind, max: number): Promise<Paper[]> {
    const top = await this.search(query, kind, max, undefined, FIRST), seen = new Set(top.map(p => p.pmid))
    return top.length >= max ? top : [...top, ...(await this.search(query, kind, max)).filter(p => !seen.has(p.pmid))].slice(0, max)
  }
  async search(query: string, kind: Kind = 'best', max = 10, signal?: AbortSignal, from = ''): Promise<Paper[]> {
    const q = query.replace(/[[\]"]/g, ' ').trim()
    if (!q) return []
    const term = `(${q})${FILTER[kind]} AND hasabstract AND english[la] NOT retracted publication[pt]${kind === 'any' ? '' : ' AND ("last 12 years"[dp])'}${from && ` AND ${from}`}`
    return this.find(term, max, signal)
  }
  async recommend(topic: string, max: number, skip: (p: Paper) => boolean = () => false, signal?: AbortSignal, top?: 'any' | 'teach'): Promise<Paper[]> {
    const words = topic.replace(/[^\p{L}\p{N} -]+/gu, ' ').split(/[\s-]+/).filter(w => w.length > 1 && !/^(and|or|not|the|of|in|on|with|for|to|a|an)$/i.test(w)).slice(0, 5)
    if (!words.length) return []
    const named = `(${words.map(w => `${w}[ti]`).join(' AND ')})`, indexed = `(${words.join(' ')}[majr])`
    const keep = ` AND hasabstract AND english[la] NOT retracted publication[pt] NOT ((child*[ti] OR pediatric*[ti] OR paediatric*[ti] OR infant*[ti] OR neonat*[ti]) NOT adult*[ti]) NOT ((child[mh] OR infant[mh]) NOT adult[mh])`
    if (top) {
      const base = `${top === 'teach' ? TEACH : FILTER.best} AND ${FIRST} AND "last 12 years"[dp]${keep}`, all = new Map<string, Paper>()
      for (const about of [named, indexed]) for (const p of await this.find(about + base, 20, signal, about === indexed ? words.map(w => w.toLowerCase()) : [])) if (!skip(p)) all.set(p.pmid, p)
      const newest = new Date().getFullYear() - 5
      return [...all.values()].map((p, i) => ({ p, i, fit: fits(topic, p.title), broad: broad(topic, p.title), narrow: +!p.types.some(t => /review|guideline|consensus/i.test(t)), old: +(+p.year < newest) })).filter(x => x.fit >= 0.5).sort((a, b) => b.fit - a.fit || a.narrow - b.narrow || a.old - b.old || b.broad - a.broad || a.i - b.i).map(x => x.p).slice(0, max)
    }
    for (const [about, from, years] of [[named, FIRST, 5], [indexed, FIRST, 5], [named, FIRST, 12], [indexed, FIRST, 12], [named, NEXT, 5], [named, '', 5]] as const) {
      const fresh = (await this.find(`${about}${FILTER.best}${from && ` AND ${from}`} AND "last ${years} years"[dp]${keep}`, max, signal, about === indexed ? words.map(w => w.toLowerCase()) : [])).filter(p => !skip(p))
      if (fresh.length) return fresh
    }
    return []
  }
  private async find(term: string, max: number, signal?: AbortSignal, must: string[] = []): Promise<Paper[]> {
    const r = JSON.parse(await this.get('esearch', { db: 'pubmed', retmode: 'json', sort: 'relevance', retmax: String(max), term }, signal)).esearchresult as { idlist?: string[]; errorlist?: { phrasesnotfound?: string[] } } | undefined, found = r?.idlist
    if (!found?.length || r?.errorlist?.phrasesnotfound?.some(w => must.includes(w.toLowerCase()))) return []
    const papers = parsePapers(await this.get('efetch', { db: 'pubmed', retmode: 'xml', id: found.join(',') }, signal))
    for (const p of papers) this.known.set(p.pmid, p)
    return papers.sort((a, b) => found.indexOf(a.pmid) - found.indexOf(b.pmid))
  }
  private async json(tool: string, q: Record<string, string>, key: string, signal?: AbortSignal): Promise<any> {
    for (let i = 0; ; i++) {
      const r = await this.get(tool, { db: 'pubmed', retmode: 'json', ...q }, signal).then(t => JSON.parse(t)[key]).catch(e => { if (!(e instanceof SyntaxError) && (i || !/\(5\d\d\)|not be reached/.test((e as Error).message))) throw e })
      if (r && !r.ERROR) return r
      if (i) throw new Error('PubMed is not answering right now. Try again in a moment.')
    }
  }
  private async summaries(ids: string[], signal?: AbortSignal): Promise<Summary[]> { const r = await this.json('esummary', { id: ids.join(',') }, 'result', signal); return ids.map(i => r[i]).filter(x => x?.title) }
  private async ids(term: string, max: number, signal?: AbortSignal): Promise<string[]> {
    const { idlist } = await this.json('esearch', { term, retmax: String(max), sort: 'pub_date' }, 'esearchresult', signal) as { idlist?: string[] }
    if (!idlist) throw new Error('PubMed is not answering right now. Try again in a moment.')
    return idlist
  }
  async guidelines(c: Condition): Promise<Guideline[]> { const l = await this.ids(guidelineQuery(c), 400); return l.length ? (await this.summaries(l)).map(guidelineFrom).filter(g => !!g) : [] }
  async recent(signal?: AbortSignal): Promise<Summary[]> {
    const ids = new Set<string>(), out: Summary[] = []
    for (const q of WATCH_QUERIES) for (const i of await this.ids(q, 5000, signal)) ids.add(i)
    const l = [...ids]
    for (let i = 0; i < l.length; i += 150) out.push(...await this.summaries(l.slice(i, i + 150), signal))
    if (out.length < l.length * 0.9) throw new Error('PubMed is not answering right now. Try again in a moment.')
    return out
  }
  async published(pmid: string): Promise<string> { const x = /^\d+$/.test(pmid) ? (await this.summaries([pmid]))[0] : undefined; return x ? dated(x) : '' }
  async paper(pmid: string): Promise<Paper> {
    if (!/^\d+$/.test(pmid)) throw new Error('That is not a PubMed ID.')
    const have = this.known.get(pmid)
    if (have) return have
    const p = parsePapers(await this.get('efetch', { db: 'pubmed', retmode: 'xml', id: pmid })).find(x => x.pmid === pmid)
    if (!p) throw new Error('PubMed has no article with that ID.')
    return p
  }
  async byDoi(doi: string): Promise<Paper | null> { const d = doi.replace(/["\s]/g, ''); return (await this.find(`"${d}"[doi]`, 3)).find(p => p.doi.toLowerCase() === d.toLowerCase()) ?? null }
  async several(pmids: string[]): Promise<Paper[]> {
    const ids = pmids.filter(p => /^\d+$/.test(p)), out: Paper[] = []
    for (let i = 0; i < ids.length; i += 100) out.push(...parsePapers(await this.get('efetch', { db: 'pubmed', retmode: 'xml', id: ids.slice(i, i + 100).join(',') })))
    return out
  }
  async full(p: Paper, signal?: AbortSignal): Promise<string> { return /^PMC\d+$/.test(p.pmcid) ? parseFull(await this.get('efetch', { db: 'pmc', retmode: 'xml', id: p.pmcid.slice(3) }, signal)) : '' }
}
