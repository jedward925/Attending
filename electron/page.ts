import { BrowserWindow, net, session, type Session } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { Core } from '../core/core.ts'
import { openWeb, picturesIn, printed, stampOf, withPictures } from '../core/page.ts'

const MOST = 15 * 1048576, COUNT = 80, POLICY = "default-src 'none'; img-src attending:; style-src 'unsafe-inline'"
const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' }
const typeOf = (b: Buffer) => b.readUInt32BE(0) === 0x89504e47 ? 'image/png' : b.readUInt16BE(0) === 0xffd8 ? 'image/jpeg' : b.toString('latin1', 0, 4) === 'GIF8' ? 'image/gif' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : ''

export function createPages(core: () => Core) {
  let printer: Session | undefined, fetcher: Session | undefined
  const sheets = new Map<string, string>(), busy = new Map<number, Promise<{ file: number; missed: number }>>()
  const forPrint = () => {
    if (printer) return printer
    printer = session.fromPartition('page-print')
    printer.webRequest.onBeforeRequest((d, ok) => ok({ cancel: !d.url.startsWith('attending://app/') }))
    printer.protocol.handle('attending', r => {
      const path = new URL(r.url).pathname, html = sheets.get(path), name = path.match(/^\/media\/([\w.-]+)$/)?.[1], file = name && join(core().media, basename(name))
      if (html) return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': POLICY } })
      return file && existsSync(file) ? new Response(new Uint8Array(readFileSync(file)), { headers: { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' } }) : new Response(null, { status: 404 })
    })
    return printer
  }
  const forPictures = () => {
    if (fetcher) return fetcher
    fetcher = session.fromPartition('page-pictures')
    fetcher.setUserAgent(fetcher.getUserAgent().replace(/ (?:attending|Electron)\/\S+/gi, ''))
    fetcher.webRequest.onBeforeRequest((d, ok) => ok({ cancel: !openWeb(d.url) }))
    return fetcher
  }
  const picture = async (src: string): Promise<string> => {
    try {
      let data: Buffer
      if (src.startsWith('data:')) data = Buffer.from(src.slice(src.indexOf(',') + 1), 'base64')
      else {
        const url = src.replace(/&amp;/g, '&')
        if (!openWeb(url)) return ''
        const r = await forPictures().fetch(url, { credentials: 'omit', headers: { accept: 'image/webp,image/png,image/jpeg,image/gif' }, signal: AbortSignal.timeout(15000) })
        if (!r.ok || !r.body || +(r.headers.get('content-length') ?? 0) > MOST) return ''
        const parts: Uint8Array[] = []
        let size = 0
        for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) { size += p.length; if (size > MOST) return ''; parts.push(p) }
        data = Buffer.concat(parts)
      }
      const type = data.length > 16 && data.length <= MOST ? typeOf(data) : ''
      return type ? core().saveImage(data, type) : ''
    } catch { return '' }
  }
  const words = (id: number) => core().library.get(id).sections.find(s => s.key === 'fulltext')?.html ?? ''
  const print = async (path: string) => {
    const w = new BrowserWindow({ show: false, width: 816, height: 1056, webPreferences: { session: forPrint(), sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
    let timer: NodeJS.Timeout | undefined
    try {
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      w.webContents.on('will-navigate', e => e.preventDefault())
      return await Promise.race([
        w.loadURL('attending://app' + path).then(() => w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, generateTaggedPDF: true, generateDocumentOutline: true, margins: { top: 0.75, bottom: 0.75, left: 0.8, right: 0.8 } })),
        new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('Making the PDF took too long.')), 60000) }),
      ])
    } finally { clearTimeout(timer); w.destroy() }
  }
  const make = async (id: number) => {
    const want = picturesIn(words(id)), got = new Map<string, string>()
    if (want.some(s => /^https?:/i.test(s)) && !net.isOnline()) throw new Error('The pictures on this page need an internet connection. The PDF will be made when you are online.')
    for (const s of want.slice(COUNT)) got.set(s, '')
    const line = want.slice(0, COUNT)
    await Promise.all(Array.from({ length: 6 }, async () => { for (let s = line.shift(); s !== undefined; s = line.shift()) got.set(s, await picture(s)) }))
    if (got.size) core().library.save({ id, parts: { fulltext: withPictures(words(id), got) } })
    const it = core().library.get(id), html = words(id), path = '/print/' + id
    if (!html) throw new Error('There is no text to make a PDF from.')
    sheets.set(path, printed(it, html))
    try {
      const pdf = await print(path), name = (it.title.replace(/[^\p{L}\p{N} ,()-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Webpage') + '.pdf', file = core().attach(id, name, pdf)
      core().library.made(id, `${file}.${stampOf(html)}`)
      return { file, missed: [...got.values()].filter(v => !v).length }
    } finally { sheets.delete(path) }
  }
  return { pagePdf: (id: number) => { const on = busy.get(id) ?? make(id).finally(() => busy.delete(id)); busy.set(id, on); return on } }
}
