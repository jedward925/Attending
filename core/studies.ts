import type { ItemKind } from './types.ts'

export type Study = 'review' | 'case' | 'rct' | 'systematic' | 'meta' | 'other' | 'guideline' | 'web'
export const STUDIES: Record<Study, { name: string; plural: string }> = {
  review: { name: 'Review article', plural: 'Review articles' },
  case: { name: 'Case record or case series', plural: 'Case records and case series' },
  rct: { name: 'Randomized controlled trial', plural: 'Randomized controlled trials' },
  systematic: { name: 'Systematic review', plural: 'Systematic reviews' },
  meta: { name: 'Meta-analysis', plural: 'Meta-analyses' },
  other: { name: 'Other research', plural: 'Other research' },
  guideline: { name: 'Guideline', plural: 'Guidelines' },
  web: { name: 'Webpage or blog', plural: 'Webpages and blogs' },
}
export const GROUPS: { id: string; name: string; types: (Study | '')[] }[] = [
  { id: 'review', name: 'Review articles', types: ['review'] },
  { id: 'case', name: 'Case records and case series', types: ['case'] },
  { id: 'research', name: 'Research', types: ['rct', 'systematic', 'meta', 'other'] },
  { id: 'guideline', name: 'Guidelines', types: ['guideline'] },
  { id: 'web', name: 'Webpages and blogs', types: ['web'] },
  { id: 'none', name: 'No type yet', types: [''] },
]

export const CASE = /C\s*a\s*s\s*e\s+\d+\s*-\s*20\d\d|C\s*a\s*s\s*e\s*R\s*e\s*c\s*o\s*r\s*d\s*s\s+o\s*f|P\s*r\s*e\s*s\s*e\s*n\s*t\s*a\s*t\s*i\s*o\s*n\s+o\s*f\s+C\s*a\s*s\s*e|\bCase Report\b/
export function studyOf(p: { kind?: ItemKind; title: string; types?: string[]; text?: string }): Study | '' {
  const types = (p.types ?? []).join('; '), text = (p.text ?? '').replace(/\s+/g, ' '), top = `${p.title}. ${text.slice(0, 300)}`
  if (p.kind === 'case') return 'case'
  if (/meta-analysis/i.test(types) || /\bmeta-?analysis\b/i.test(top)) return 'meta'
  if (/systematic review/i.test(types) || /\bsystematic review\b/i.test(top)) return 'systematic'
  if (/randomized controlled trial/i.test(types)) return 'rct'
  if (/guideline|consensus/i.test(types)) return 'guideline'
  if (/\breview\b/i.test(types)) return 'review'
  if (/case reports/i.test(types)) return 'case'
  if (/observational|cohort|clinical trial|evaluation study/i.test(types)) return 'other'
  if (/\bcase (report|series)\b/i.test(p.title) || /\bCase Records of\b/.test(top)) return 'case'
  if (/\b(guidelines?|consensus statement|scientific statement)\b/i.test(p.title)) return 'guideline'
  if (/\ba (narrative |clinical )?review\b/i.test(top) || /\bReview Article\b/.test(text.slice(0, 1500))) return 'review'
  if (/(?<!non-?)\brandomi[sz]ed (clinical |controlled )?trial\b/i.test(p.title) || /\b(randomly assigned|were randomi[sz]ed|underwent randomi[sz]ation|randomi[sz]ed (clinical |controlled )?trial (involving|was|in which))\b/i.test(text)) return 'rct'
  if (/\b(cohort|retrospective(ly)?|observational study|case-control|cross-sectional|single-group|before-and-after|we (conducted|performed|analy[sz]ed))\b/i.test(text)) return 'other'
  return /\b(this|the|our) (narrative |clinical )?(review|seminar)\b|\bwe (review|summari[sz]e|discuss)\b/i.test(text) ? 'review' : ''
}
