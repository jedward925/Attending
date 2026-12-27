import type { ItemKind } from './types.ts'

export type Study = 'review' | 'case' | 'rct' | 'systematic' | 'meta' | 'other' | 'guideline'
export const STUDIES: Record<Study, { name: string; plural: string }> = {
  review: { name: 'Review article', plural: 'Review articles' },
  case: { name: 'Case record or case series', plural: 'Case records and case series' },
  rct: { name: 'Randomized controlled trial', plural: 'Randomized controlled trials' },
  systematic: { name: 'Systematic review', plural: 'Systematic reviews' },
  meta: { name: 'Meta-analysis', plural: 'Meta-analyses' },
  other: { name: 'Other research', plural: 'Other research' },
  guideline: { name: 'Guideline', plural: 'Guidelines' },
}
export const GROUPS: { id: string; name: string; types: (Study | '')[] }[] = [
  { id: 'review', name: 'Review articles', types: ['review'] },
  { id: 'case', name: 'Case records and case series', types: ['case'] },
  { id: 'research', name: 'Research', types: ['rct', 'systematic', 'meta', 'other'] },
  { id: 'guideline', name: 'Guidelines', types: ['guideline'] },
  { id: 'none', name: 'No type yet', types: [''] },
]

export function studyOf(p: { kind?: ItemKind; title: string; types?: string[]; text?: string }): Study | '' {
  const types = (p.types ?? []).join('; '), text = (p.text ?? '').replace(/\s+/g, ' '), top = `${p.title}. ${text.slice(0, 300)}`
  if (/meta-analysis/i.test(types) || /\bmeta-?analysis\b/i.test(top)) return 'meta'
  if (/systematic review/i.test(types) || /\bsystematic review\b/i.test(top)) return 'systematic'
  if (p.kind === 'case' || /case reports/i.test(types) || /\bcase (report|series|records)\b/i.test(top)) return 'case'
  if (/randomized controlled trial/i.test(types)) return 'rct'
  if (/guideline|consensus/i.test(types) || /\b(guidelines?|consensus statement|scientific statement)\b/i.test(p.title)) return 'guideline'
  if (/\breview\b/i.test(types) || /\ba (narrative |clinical )?review\b/i.test(top) || /\bReview Article\b/.test(text.slice(0, 1500))) return 'review'
  if (/observational|cohort|clinical trial|evaluation study/i.test(types)) return 'other'
  if (/(?<!non-?)\brandomi[sz]ed (clinical |controlled )?trial\b/i.test(top) || /\b(randomly assigned|were randomi[sz]ed|underwent randomi[sz]ation)\b/i.test(text)) return 'rct'
  return /\b(cohort|retrospective(ly)?|observational study|case-control|cross-sectional|single-group)\b/i.test(text) ? 'other' : ''
}
