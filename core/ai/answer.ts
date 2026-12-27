export interface AnswerPart { heading: string; text: string; html: string; refs: string[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const plain = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1').replace(/\s+/g, ' ').trim()
const rich = (s: string) => esc(s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1').replace(/\s+/g, ' ').trim()).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*\*|__|`/g, '')
const cited = (s: string) => [...new Set([...s.matchAll(/\[(\d+(?:\s*[-–,]\s*\d+)*)\]/g)].flatMap(m => m[1].split(',').flatMap(x => { const [a, b] = x.split(/[-–]/).map(Number); return b && b >= a && b - a < 30 ? Array.from({ length: b - a + 1 }, (_, i) => String(a + i)) : [String(a)] })))]

export function answerParts(text: string): { parts: AnswerPart[]; refs: Record<string, string> } {
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.trim())
  const parts: AnswerPart[] = [], refs: Record<string, string> = {}
  let heading = '', inRefs = false, last = ''
  lines.forEach((l, i) => {
    if (!l) return
    const h = l.match(/^#{1,6}\s+(.*)$/)?.[1] ?? l.match(/^\*\*([^*]+)\*\*:?$/)?.[1]
    const bare = plain(h ?? l).replace(/[:\s]+$/, '')
    if (/^(references|sources|citations|works cited)$/i.test(bare)) { inRefs = true; return }
    if (inRefs) {
      const r = l.match(/^(?:\[(\d+)\]|(\d+)[.)])\s*(.*)$/)
      if (r) { last = r[1] ?? r[2]; refs[last] = plain(r[3]) } else if (last && !h) refs[last] = `${refs[last]} ${plain(l)}`.trim()
      return
    }
    const next = lines.slice(i + 1).find(Boolean) ?? ''
    if (h || (l.length < 80 && !/[.!?;,\])]$/.test(l) && !/^([-*•]|\d+[.)])\s/.test(l) && !l.startsWith('|') && next.length > l.length && !lines[i + 1])) { heading = bare; return }
    if (/^(follow-?up questions?|related questions?|was this (answer )?helpful)/i.test(bare)) return
    if (l.startsWith('|')) { if (!/^\|[\s:|-]+\|?$/.test(l)) { const t = l.replace(/^\||\|$/g, '').split('|').map(plain).filter(Boolean).join('; '); parts.push({ heading, text: t, html: `<p>${esc(t)}</p>`, refs: cited(l) }) } return }
    const b = l.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/)
    const body = b ? b[1] : l
    const t = plain(body)
    if (t.length < 15) return
    parts.push({ heading, text: t, html: b ? `<ul><li><p>${rich(body)}</p></li></ul>` : `<p>${rich(body)}</p>`, refs: cited(body) })
  })
  return { parts, refs }
}
