const OPEN = /\{\{c(\d+)::/y

interface Frame { n: number; out: string; hintAt: number }

export function renderCloze(text: string, active: number, answer: boolean): string {
  const stack: Frame[] = [{ n: 0, out: '', hintAt: -1 }]
  let i = 0
  while (i < text.length) {
    OPEN.lastIndex = i
    const m = OPEN.exec(text)
    const top = stack[stack.length - 1]
    if (m) { stack.push({ n: +m[1], out: '', hintAt: -1 }); i += m[0].length; continue }
    if (stack.length > 1 && text.startsWith('}}', i)) {
      stack.pop()
      const body = top.hintAt >= 0 ? top.out.slice(0, top.hintAt) : top.out
      const hint = top.hintAt >= 0 ? top.out.slice(top.hintAt) : ''
      stack[stack.length - 1].out += top.n !== active ? body : answer ? `<span class="cloze">${body}</span>` : `<span class="cloze">[${hint || '...'}]</span>`
      i += 2
      continue
    }
    if (stack.length > 1 && top.hintAt < 0 && text.startsWith('::', i)) { top.hintAt = top.out.length; i += 2; continue }
    top.out += text[i++]
  }
  while (stack.length > 1) { const f = stack.pop()!; stack[stack.length - 1].out += `{{c${f.n}::` + f.out }
  return stack[0].out
}

export const clozeNumbers = (text: string) => [...new Set([...text.matchAll(/\{\{c(\d+)::/g)].map(m => +m[1]))].filter(n => n > 0).sort((a, b) => a - b)
export const emptyBlank = (text: string) => /\{\{c\d+::(?:\s|&nbsp;|<[^>]*>)*(?:::[^{}]*)?\}\}/.test(text)
export function wayOut(before: string, after: string): number {
  let deep = 0
  for (const m of before.matchAll(/\{\{c\d+::|\}\}/g)) deep = m[0] === '}}' ? Math.max(0, deep - 1) : deep + 1
  if (!deep) return -1
  let left = 1
  for (const m of after.matchAll(/\{\{c\d+::|\}\}/g)) { left += m[0] === '}}' ? -1 : 1; if (!left) return m.index + 2 }
  return -1
}
