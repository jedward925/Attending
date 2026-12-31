import { FileText, RefreshCw } from 'lucide-react'
import { madeOf } from '../core/page.ts'
import type { FileRow, Item } from '../core/types.ts'
import { api, attempt, native, refresh, toast } from './api.ts'
import { placeMarks, readPdf } from './pdf.tsx'
import { store } from './ai.tsx'
import { plural } from './ui.tsx'

export const making = store<{ ids: number[] }>({ ids: [] })
export async function makePagePdf(id: number): Promise<number> {
  if (making.get().ids.includes(id)) return 0
  making.set({ ids: [...making.get().ids, id] })
  try {
    const was = await api.item(id), old = madeOf(was, was.files).file, { file, missed } = await native.pagePdf(id), row = (await api.item(id)).files.find(f => f.id === file)!
    await readPdf(row).catch(() => null)
    if (old && old !== file) {
      const marks = (await api.marks(id)).filter(m => m.fileId === old), at = marks.length ? await placeMarks(row.stored, marks) : [], lost = marks.filter(m => m.quote && !at.some(a => a.id === m.id)).length
      await api.swapFile(old, file, at)
      if (lost) toast(`${plural(lost, 'highlight')} could not be placed because the words changed. ${lost === 1 ? 'It is' : 'They are'} still listed under Highlights and comments.`)
    }
    if (missed) toast(`${plural(missed, 'picture')} could not be saved. ${missed === 1 ? 'A link to it is' : 'Links to them are'} in the text.`)
    return file
  } finally { making.set({ ids: making.get().ids.filter(x => x !== id) }); refresh() }
}

export function PageState({ it, files, flush, onMade }: { it: Item; files: FileRow[]; flush: () => Promise<void>; onMade: (file: number, old: number) => void }) {
  const busy = making.use().ids.includes(it.id), m = madeOf(it, files)
  if (!m.web || it.trashed || (m.fresh && !busy)) return null
  const go = async () => { await flush(); const file = await attempt(makePagePdf(it.id)); if (file) onMade(file, m.file) }
  return <div className="notice row wrap" role="status"><span className="grow">{busy ? 'Making the PDF from this text.' : m.file ? 'You changed the text. The PDF still shows the earlier version.' : 'This page has no PDF yet.'}</span>{!busy && <button onClick={go}>{m.file ? <RefreshCw size={14} /> : <FileText size={14} />}{m.file ? 'Update PDF' : 'Make PDF'}</button>}</div>
}
