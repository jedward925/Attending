export interface PageText { page: number; text: string }
export interface Sentence { n: number; page: number; text: string }

const STAMP = /(?:The New England Journal of Medicine is produced by[^.]*\.\s*)?Downloaded from [^]*? on [A-Z][a-z]+ \d{1,2}, \d{4}\.?(?:\s*(?:For personal use only[^.]*\.|No other uses without permission\.|Copyright ©[^.]*\.))*/g
const RUN = 5, HEAD = 34, TAIL = 60, FIGURE = 700

export function pageTexts(text: string): PageText[] {
  const pages = text.split('\n').map(t => t.replace(STAMP, ' ').replace(/\s+/g, ' ').trim())
  const toks = pages.map(t => t.split(' ')), key = (w: string) => w.toLowerCase().replace(/\d+/g, '#')
  const near = (i: number, n: number) => i < HEAD || i >= n - TAIL
  const seen = new Map<string, Set<number>>()
  toks.forEach((w, p) => { for (let i = 0; i + RUN <= w.length; i++) if (near(i, w.length)) { const k = w.slice(i, i + RUN).map(key).join(' '); (seen.get(k) ?? seen.set(k, new Set()).get(k)!).add(p) } })
  const need = Math.max(3, Math.ceil(pages.length * 0.35))
  return toks.map((w, p) => {
    const drop = new Set<number>()
    for (let i = 0; i + RUN <= w.length; i++) if (near(i, w.length) && seen.get(w.slice(i, i + RUN).map(key).join(' '))!.size >= need) for (let k = 0; k < RUN; k++) drop.add(i + k)
    return { page: p + 1, text: w.filter((_, i) => !drop.has(i)).join(' ').trim() }
  })
}

const spaced = (s: string) => s.replace(/ /g, '').split('').map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')
const REFS = new RegExp(`(?:${spaced('REFERENCES')}|${spaced('References')})\\s*(?=\\[?1[.\\])\\s]|[A-Z])`)

export function body(text: string): PageText[] {
  const pages = pageTexts(text), out: PageText[] = []
  for (const [i, p] of pages.entries()) {
    const cut = i >= pages.length * 0.4 ? p.text.search(REFS) : -1
    out.push(cut >= 0 ? { ...p, text: p.text.slice(0, cut).trim() } : p)
    if (cut >= 0) break
  }
  return out.filter(p => p.text)
}

export function sentences(pages: PageText[]): Sentence[] {
  const out: Sentence[] = []
  let open = false
  for (const p of pages) for (const [i, t] of p.text.split(/(?<=[a-z0-9)%\]”"][.?!]["”)]?(?:\d{1,3}(?:[,–-]\d{1,3})*)?)\s+(?=[A-Z(“"])(?<!\b(?:Dr|Drs|Mr|Ms|Mrs|vs|Fig|Figs|No|St|al|e\.g|i\.e)\.\s)/).entries()) {
    const s = t.trim()
    if (!s) continue
    if (!i && open && /^[a-z0-9(]/.test(s) && out.length) out.at(-1)!.text += ' ' + s
    else out.push({ n: out.length + 1, page: p.page, text: s })
    open = !/[.?!]["”)]?(\d{1,3}([,–-]\d{1,3})*)?$/.test(out.at(-1)!.text)
  }
  return out.filter(s => s.page === 1 || s.text.length <= FIGURE).map((s, i) => ({ ...s, n: i + 1 }))
}
