import type { Item, Source } from './types.ts'

const NAMES: Record<string, string> = { 'N Engl J Med': 'NEJM', Lancet: 'The Lancet', 'J Am Coll Cardiol': 'JACC', 'Ann Intern Med': 'Annals of Internal Medicine' }
export const journalName = (j = '') => NAMES[j] ?? j

export function lacksPaper(it: Pick<Item, 'kind' | 'sections' | 'source'>, files: number): boolean {
  const has = (key: string) => it.sections.some(s => s.key === key && s.html), s = it.source
  return (it.kind === 'article' || it.kind === 'case') && !files && !has('fulltext') && (has('abstract') || !!(s.doi || s.pmid || s.url))
}

export function placeOf(s: Source, title: string): { name: string; url: string } {
  const doi = s.doi?.match(/10\.\d{4,9}\/\S+/)?.[0], url = /^https?:\/\//i.test(s.url ?? '') ? s.url! : '', pubmed = { name: 'PubMed', url: s.pmid && /^\d+$/.test(s.pmid) ? `https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/` : `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(title)}` }
  if (doi) return { name: journalName(s.journal) || 'the journal', url: `https://doi.org/${encodeURIComponent(doi).replace(/%2F/g, '/')}` }
  if (url && !/^https?:\/\/(pubmed|www)\.ncbi\./i.test(url)) return { name: journalName(s.journal) || 'the journal', url }
  return pubmed
}
