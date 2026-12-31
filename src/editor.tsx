import { useEffect, useRef, useState } from 'react'
import { EditorContent, Mark, useEditor, useEditorState, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import Image from '@tiptap/extension-image'
import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { Bold, ChevronRight, Heading, Highlighter, ImageIcon, Italic, Link2, List, ListOrdered, Palette, Quote, Table as TableIcon, Underline, EyeOff, Rows3, Columns3, Trash2 } from 'lucide-react'
import { api, attempt } from './api.ts'
import { clean, Dialog, KindIcon } from './ui.tsx'
import type { ItemKind } from '../core/types.ts'
import { wayOut } from '../core/cloze.ts'

const INKS = ['red', 'pink', 'orange'] as const
const Ink = Mark.create({
  name: 'ink',
  addAttributes: () => ({ tone: { default: 'red', parseHTML: el => INKS.find(t => t === el.getAttribute('data-ink')) ?? 'red', renderHTML: a => ({ 'data-ink': a.tone }) } }),
  parseHTML: () => [{ tag: 'span[data-ink]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
})

export async function storeImage(f: File) { return attempt(async () => api.saveImage(new Uint8Array(await f.arrayBuffer()), f.type)) }

async function insertImages(ed: Editor, files: File[]) { for (const f of files) { const src = await storeImage(f); if (src) ed.chain().focus().setImage({ src }).run() } }
const images = (l?: FileList | null) => [...(l ?? [])].filter(f => f.type.startsWith('image/'))

export function leaveBlank(ed: Editor) {
  const { $from, empty } = ed.state.selection
  if (!empty) return false
  const all = $from.parent.textBetween(0, $from.parent.content.size, undefined, '\ufffc'), out = wayOut(all.slice(0, $from.parentOffset), all.slice($from.parentOffset))
  return out >= 0 && ed.chain().focus().setTextSelection($from.pos + out).run()
}
export function hide(ed: Editor, same = false) {
  const { from, to, empty } = ed.state.selection
  if (leaveBlank(ed)) return true
  const used = [...ed.state.doc.textBetween(0, ed.state.doc.content.size, ' ').matchAll(/\{\{c(\d+)::/g)].map(m => +m[1])
  const n = used.length ? Math.max(...used) + (same ? 0 : 1) : 1
  if (empty) return ed.chain().focus().command(({ tr }) => { tr.insertText(`{{c${n}::}}`, from); return true }).setTextSelection(from + `{{c${n}::`.length).run()
  return ed.chain().focus().command(({ tr }) => { tr.insertText('}}', to).insertText(`{{c${n}::`, from); return true }).run()
}

export function RichText({ html, onChange, placeholder, label, cloze, autoFocus, onReady }: { html: string; onChange: (html: string) => void; placeholder?: string; label: string; cloze?: boolean; autoFocus?: boolean; onReady?: (e: Editor) => void }) {
  const change = useRef(onChange); change.current = onChange
  const [linking, setLinking] = useState(false)
  const last = useRef(html)
  const ed = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false, autolink: true, isAllowedUri: u => /^(https?:|mailto:|#\/)/i.test(u) } }), TableKit.configure({ table: { resizable: false } }), Image, Highlight, Ink, Details.configure({ HTMLAttributes: { class: 'toggle' } }), DetailsSummary, DetailsContent, Placeholder.configure({ placeholder: placeholder ?? '' })],
    content: clean(html), autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': 'true', class: 'html' },
      handlePaste: (_, e) => { const f = images(e.clipboardData?.files); if (f.length && ed) { insertImages(ed, f); return true } return false },
      handleDrop: (_, e) => { const f = images((e as DragEvent).dataTransfer?.files); if (f.length && ed) { e.preventDefault(); insertImages(ed, f); return true } return false },
      handleClick: (_, __, e) => { const a = (e.target as HTMLElement).closest('a'); const h = a?.getAttribute('href'); if (!h) return false; if (h.startsWith('#/')) { if (h.split('?')[0] !== location.hash.split('?')[0]) location.hash = h; else if (h !== location.hash) location.replace(h); else dispatchEvent(new HashChangeEvent('hashchange')); return true } if (e.metaKey) { window.open(h); return true } return false },
    },
    onUpdate: ({ editor }) => { const v = editor.isEmpty ? '' : editor.getHTML(); last.current = v; change.current(v) },
  })
  useEffect(() => { if (ed) onReady?.(ed) }, [ed])
  useEffect(() => { if (ed && html !== last.current) { last.current = html; ed.commands.setContent(clean(html), { emitUpdate: false }) } }, [html, ed])
  if (!ed) return null
  return (
    <div className="rich" onKeyDown={e => { if (cloze && e.metaKey && e.shiftKey && e.code === 'KeyC') { e.preventDefault(); hide(ed, e.altKey) } else if (cloze && e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && (e.target as HTMLElement).isContentEditable && leaveBlank(ed)) e.preventDefault() }}>
      <Bar ed={ed} cloze={cloze} onLink={() => setLinking(true)} />
      <EditorContent editor={ed} />
      {linking && <LinkPicker onClose={() => setLinking(false)} onPick={(href, title) => { setLinking(false); const c = ed.chain().focus(); if (ed.state.selection.empty) c.insertContent({ type: 'text', text: title, marks: [{ type: 'link', attrs: { href } }] }).run(); else c.setLink({ href }).run() }} />}
    </div>
  )
}

function Bar({ ed, cloze, onLink }: { ed: Editor; cloze?: boolean; onLink: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const s = useEditorState({ editor: ed, selector: ({ editor: e }) => ({ b: e.isActive('bold'), i: e.isActive('italic'), u: e.isActive('underline'), h: e.isActive('highlight'), hd: e.isActive('heading'), ul: e.isActive('bulletList'), ol: e.isActive('orderedList'), q: e.isActive('blockquote'), k: e.getAttributes('ink').tone as string | undefined, d: e.isActive('details'), t: e.isActive('table'), sel: !e.state.selection.empty }) })
  const B = ({ on, label, run, children, off }: { on?: boolean; label: string; run: () => void; children: React.ReactNode; off?: boolean }) => <button type="button" className="tool" tabIndex={-1} aria-label={label} title={label} aria-pressed={on} disabled={off} onMouseDown={e => e.preventDefault()} onClick={run}>{children}</button>
  const c = () => ed.chain().focus()
  return (
    <div className="bar" role="toolbar" aria-label="Formatting">
      {cloze && <button type="button" className="tool text" title={s.sel ? 'Hide the selected text (⌘⇧C)' : 'Add a blank and type what goes in it (⌘⇧C). Press Tab to step out.'} onMouseDown={e => e.preventDefault()} onClick={() => hide(ed)}><EyeOff size={15} />{s.sel ? 'Hide' : 'Add blank'}</button>}
      <B on={s.b} label="Bold" run={() => c().toggleBold().run()}><Bold size={15} /></B>
      <B on={s.i} label="Italic" run={() => c().toggleItalic().run()}><Italic size={15} /></B>
      <B on={s.u} label="Underline" run={() => c().toggleUnderline().run()}><Underline size={15} /></B>
      <B on={s.h} label="Highlight" run={() => c().toggleHighlight().run()}><Highlighter size={15} /></B>
      <B on={!!s.k} label={s.k === 'orange' ? 'Remove text color' : 'Text color: red, pink, orange'} run={() => { const next = INKS[s.k ? INKS.indexOf(s.k as 'red') + 1 : 0]; next ? c().setMark('ink', { tone: next }).run() : c().unsetMark('ink').run() }}><Palette size={15} /></B>
      <B on={s.hd} label="Heading" run={() => c().toggleHeading({ level: 3 }).run()}><Heading size={15} /></B>
      <B on={s.ul} label="Bulleted list" run={() => c().toggleBulletList().run()}><List size={15} /></B>
      <B on={s.ol} label="Numbered list" run={() => c().toggleOrderedList().run()}><ListOrdered size={15} /></B>
      <B on={s.q} label="Quote" run={() => c().toggleBlockquote().run()}><Quote size={15} /></B>
      <B on={s.d} label="Toggle" run={() => s.d ? c().unsetDetails().run() : c().setDetails().run()}><ChevronRight size={15} /></B>
      <B label="Link to an entry or website" run={onLink}><Link2 size={15} /></B>
      <B label="Add image" run={() => file.current?.click()}><ImageIcon size={15} /></B>
      {s.t ? <><B label="Add row" run={() => c().addRowAfter().run()}><Rows3 size={15} /></B><B label="Add column" run={() => c().addColumnAfter().run()}><Columns3 size={15} /></B><B label="Delete table" run={() => c().deleteTable().run()}><Trash2 size={15} /></B></>
        : <B label="Add table" run={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon size={15} /></B>}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={e => { insertImages(ed, images(e.target.files)); e.target.value = '' }} />
    </div>
  )
}

function LinkPicker({ onClose, onPick }: { onClose: () => void; onPick: (href: string, title: string) => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ id: number; title: string; kind: ItemKind }[]>([])
  useEffect(() => {
    let live = true
    const load = async () => { const r = q.trim() ? (await api.search(q)).filter(x => x.kind === 'item').map(x => ({ id: x.ref, title: x.title, kind: x.itemKind! })) : (await api.items({})).slice(0, 12); if (live) setHits(r) }
    attempt(load())
    return () => { live = false }
  }, [q])
  const web = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(q.trim()) ? (/^https?:/i.test(q.trim()) ? q.trim() : 'https://' + q.trim()) : ''
  return (
    <Dialog title="Link to" onClose={onClose}>
      <input data-focus aria-label="Find an entry or paste a web address" placeholder="Find an entry or paste a web address" value={q} onChange={e => setQ(e.target.value)} />
      <div className="picklist">
        {web && <button onClick={() => onPick(web, q.trim())}><Link2 size={16} />{web}</button>}
        {hits.map(h => <button key={h.id} onClick={() => onPick(`#/item/${h.id}`, h.title || 'Untitled')}><KindIcon kind={h.kind} />{h.title || 'Untitled'}</button>)}
        {!web && !hits.length && <p className="quiet">No entry matches.</p>}
      </div>
    </Dialog>
  )
}
