import { about, breadth, CONDITIONS, dated, gist, guidelineFrom, overlap, plainTitle, recentQuery, same, SPECIAL_AGE, yearIn, type Guideline, type Summary } from './guidelines.ts'

export interface Link { pmid: string; title: string }
export interface Watched extends Guideline { topic: string; core: boolean; changes?: Link; more: Link[]; seen: number }
export interface Watch { rules: number; since: number; list: Watched[] }
export const WATCH = 1
const LOOKBACK = 540, WINDOW = 183
export const WATCH_QUERIES = [
  recentQuery(LOOKBACK),
  `((("at-a-glance"[ti] OR "at a glance"[ti]) AND guideline*[ti] AND "J Am Coll Cardiol"[jour]) OR (commandments[ti] AND guidelines[ti] AND "Eur Heart J"[jour]) OR (synopsis[ti] AND guideline*[ti] AND ("Ann Intern Med"[jour] OR JAMA[jour])) OR ("expression of concern"[ti] AND guideline*[ti]) OR (retraction[ti] AND guideline*[ti]) OR (summary[ti] AND revisions[ti] AND standards[ti] AND "Diabetes Care"[jour]) OR (GINA[ti] AND report[ti] AND summary[ti]) OR (GOLD[ti] AND COPD[ti] AND report[ti] AND "Lancet Respir Med"[jour])) AND english[la] AND "last ${LOOKBACK} days"[edat]`,
]

const YEARLY: [RegExp, string, string, (y: string) => string][] = [
  [/^Summary of Revisions: Standards of Care in Diabetes\D*(20\d\d)$/i, 'ADA', 'diabetes', y => `Standards of Care in Diabetes, ${y}`],
  [/^(20\d\d) Global Initiative for Asthma \(GINA\) Strategy Report\b/i, 'GINA', 'asthma', y => `Global Initiative for Asthma report, ${y}`],
  [/^(20\d\d) GOLD COPD report$|^GOLD COPD report: (20\d\d) update$/i, 'GOLD', 'COPD', y => `GOLD COPD report, ${y}`],
]
const HOUSE: Record<string, string> = { 'J Am Coll Cardiol': 'ACC', 'Eur Heart J': 'ESC' }
const EXPLAINS = /\b(at[- ]a[- ]glance|commandments|synopsis)\b/i
const NOISE = new Set('at ten 10 commandment glance synopsis department veteran affair defense u s'.split(' '))
const AWAY = /\b(cancers?|carcinomas?|tumou?rs?|leuk\w+|lymphoma|myeloma|metasta\w+|transplant\w*|pelvic surgery|ejaculation|prostat\w+|urogyn\w+|radiation|fontan|puberty|dental|maternal|menopaus\w+|postpartum|endosonography|strictures|extravasation|guideline development)\b/i

export function topicOf(title: string): string {
  return CONDITIONS.filter(c => about(c, title)).map(c => ({ c, n: breadth(c, title) })).sort((a, b) => a.n - b.n)[0]?.c.name ?? ''
}
const PART = /[\s.:,-]*\bpart (?:[ivx]+|\d)\b/i, stem = (t: string) => PART.test(t) ? t.split(PART)[0].toLowerCase() : ''
const link = (g: Link): Link => ({ pmid: g.pmid, title: g.title })
const days = (d: string) => Date.UTC(+d.slice(0, 4), (+d.slice(5, 7) || 1) - 1, +d.slice(8, 10) || 1) / 86400000

export function watchFrom(all: Summary[], now: number, old?: Watch): Watched[] {
  const rows = [...new Map(all.map(x => [x.uid, { x, title: plainTitle(x.title), date: dated(x) }])).values()].filter(r => r.title && r.date).sort((a, b) => a.date.localeCompare(b.date))
  const found: Watched[] = []
  const put = (g: Guideline, topic: string, changes?: Link) => { if (!found.some(f => same(f, g))) found.push({ ...g, topic, core: !SPECIAL_AGE.test(g.title) && (!!topic || !AWAY.test(g.title)), more: [], seen: 0, ...(changes && { changes }) }) }
  for (const { x, title, date } of rows) {
    const y = YEARLY.find(([r]) => r.test(title))
    if (y) { const m = title.match(y[0])!, name = y[3](m[1] ?? m[2]); if (!found.some(f => f.title === name)) put({ org: y[1], title: name, date, pmid: x.uid }, y[2], /revisions|key changes/i.test(title) ? { pmid: x.uid, title } : undefined); continue }
    const g = guidelineFrom(x)
    if (g) put({ ...g, date }, topicOf(title))
  }
  const today = now / 86400000, out: Watched[] = []
  for (const g of found.filter(g => today - days(g.date) <= WINDOW).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))) {
    const kin = out.find(o => o.org === g.org && Math.abs(days(o.date) - days(g.date)) <= 45 && yearIn(o.title) === yearIn(g.title) && (stem(g.title) ? stem(g.title) === stem(o.title) : overlap(gist(o.title), gist(g.title)) >= 0.5))
    if (kin) kin.more.push(link(g)); else out.push(g)
  }
  for (const { x, title, date } of rows) {
    const notice = title.match(/^(expression of concern|retraction)[^:]*:\s*(.+)$/i)
    if (notice) { const it = out.find(g => yearIn(g.title) === yearIn(notice[2]) && overlap(gist(g.title), gist(notice[2])) >= 0.8); if (it) it.concern ??= { pmid: x.uid, date, withdrawn: /^retraction/i.test(title) }; continue }
    if (!EXPLAINS.test(title)) continue
    const say = [...gist(title)].filter(w => !NOISE.has(w)), year = yearIn(title)
    const it = say.length ? out.filter(g => !g.changes && yearIn(g.title) === year && (!HOUSE[x.source] || g.org.split(', ').includes(HOUSE[x.source])) && say.every(w => gist(g.title).has(w))).sort((a, b) => gist(a.title).size - gist(b.title).size)[0] : undefined
    if (it) it.changes = { pmid: x.uid, title }
  }
  return out.map(g => ({ ...g, seen: old?.list.find(o => o.pmid === g.pmid || o.title === g.title || same(o, g))?.seen ?? (old ? now : days(g.date) * 86400000) }))
}

export function monday(now: number): number {
  const d = new Date(now); d.setHours(d.getHours() - 4)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7, 4).getTime()
}
