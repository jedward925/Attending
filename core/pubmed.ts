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
const LEADING = ['N Engl J Med', 'JAMA', 'Lancet', 'BMJ', 'Ann Intern Med', 'JAMA Intern Med', 'Am Fam Physician', 'Cleve Clin J Med', 'Mayo Clin Proc', 'Am J Med', 'Med Clin North Am', 'NEJM Evid', 'JAMA Netw Open', 'Circulation', 'J Am Coll Cardiol', 'Eur Heart J', 'JAMA Cardiol', 'Chest', 'Am J Respir Crit Care Med', 'Lancet Respir Med', 'Thorax', 'Crit Care Med', 'Intensive Care Med', 'Gastroenterology', 'Am J Gastroenterol', 'Gut', 'Hepatology', 'J Hepatol', 'Clin Gastroenterol Hepatol', 'Lancet Gastroenterol Hepatol', 'Am J Kidney Dis', 'J Am Soc Nephrol', 'Clin J Am Soc Nephrol', 'Kidney Int', 'Diabetes Care', 'J Clin Endocrinol Metab', 'Lancet Diabetes Endocrinol', 'Thyroid', 'Blood', 'Blood Adv', 'J Thromb Haemost', 'Lancet Haematol', 'J Clin Oncol', 'Clin Infect Dis', 'Lancet Infect Dis', 'Arthritis Rheumatol', 'Ann Rheum Dis', 'Lancet Rheumatol', 'Neurology', 'Stroke', 'JAMA Neurol', 'Lancet Neurol', 'JAMA Dermatol', 'J Am Acad Dermatol', 'Obstet Gynecol', 'JAMA Psychiatry', 'Am J Psychiatry', 'J Hosp Med', 'J Gen Intern Med']
export class PubMed {
  private known = new Map<string, Paper>()
  private last = 0
  private gap: number
  constructor(private base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils') { this.gap = base.startsWith('http://127.0.0.1') ? 0 : 380 }
  private async get(tool: string, q: Record<string, string>, signal?: AbortSignal): Promise<string> {
    const wait = this.last + this.gap - Date.now()
    this.last = Math.max(Date.now(), this.last + this.gap)
    if (wait > 0) await new Promise(r => setTimeout(r, wait))
    const limit = AbortSignal.timeout(20000)
    try {
      const r = await fetch(`${this.base}/${tool}.fcgi`, { method: 'POST', body: new URLSearchParams({ tool: 'attending', ...q }), signal: signal ? AbortSignal.any([signal, limit]) : limit })
      if (!r.ok) throw new Error(`PubMed is not answering right now (${r.status}). Try again in a moment.`)
      return await r.text()
    } catch (e) {
      if (signal?.aborted) throw new Error('Stopped.')
      if ((e as Error).name === 'TimeoutError' || e instanceof TypeError) throw new Error('PubMed could not be reached. Check your connection.')
      throw e
    }
  }
  async search(query: string, kind: Kind = 'best', max = 10, signal?: AbortSignal): Promise<Paper[]> {
    const q = query.replace(/[[\]"]/g, ' ').trim()
    if (!q) return []
    const term = `(${q})${FILTER[kind]} AND hasabstract AND english[la] NOT retracted publication[pt]${kind === 'any' ? '' : ' AND ("last 12 years"[dp])'}`
    return this.find(term, max, signal)
  }
  async recommend(topic: string, max: number, signal?: AbortSignal): Promise<Paper[]> {
    const words = topic.replace(/[^\p{L}\p{N} -]+/gu, ' ').split(/[\s-]+/).filter(w => w.length > 1 && !/^(and|or|not|the|of|in|on|with|for|to|a|an)$/i.test(w)).slice(0, 5)
    if (!words.length) return []
    const term = `(${words.map(w => `${w}[ti]`).join(' AND ')})${FILTER.best} AND hasabstract AND english[la] AND "last 5 years"[dp] NOT retracted publication[pt] NOT ((child*[ti] OR pediatric*[ti] OR paediatric*[ti] OR infant*[ti] OR neonat*[ti]) NOT adult*[ti]) NOT ((child[mh] OR infant[mh]) NOT adult[mh])`
    const first = await this.find(`${term} AND (${LEADING.map(j => `"${j}"[ta]`).join(' OR ')})`, max, signal)
    if (first.length >= 2) return first
    const seen = new Set(first.map(p => p.pmid))
    return [...first, ...(await this.find(term, max, signal)).filter(p => !seen.has(p.pmid))]
  }
  private async find(term: string, max: number, signal?: AbortSignal): Promise<Paper[]> {
    const found = JSON.parse(await this.get('esearch', { db: 'pubmed', retmode: 'json', sort: 'relevance', retmax: String(max), term }, signal)).esearchresult?.idlist as string[] | undefined
    if (!found?.length) return []
    const papers = parsePapers(await this.get('efetch', { db: 'pubmed', retmode: 'xml', id: found.join(',') }, signal))
    for (const p of papers) this.known.set(p.pmid, p)
    return papers.sort((a, b) => found.indexOf(a.pmid) - found.indexOf(b.pmid))
  }
  async paper(pmid: string): Promise<Paper> {
    if (!/^\d+$/.test(pmid)) throw new Error('That is not a PubMed ID.')
    const have = this.known.get(pmid)
    if (have) return have
    const p = parsePapers(await this.get('efetch', { db: 'pubmed', retmode: 'xml', id: pmid }))[0]
    if (!p) throw new Error('PubMed has no article with that ID.')
    return p
  }
  async full(p: Paper): Promise<string> { return /^PMC\d+$/.test(p.pmcid) ? parseFull(await this.get('efetch', { db: 'pmc', retmode: 'xml', id: p.pmcid.slice(3) })) : '' }
}
