import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, watch, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Core } from '../core/core.ts'
import { clean, clip, type Clip, type Clipped } from '../core/clip.ts'

export const EXTENSION = 'ngjjpkkabeohapeiknekpiljnimiekpf'
const ORIGIN = `chrome-extension://${EXTENSION}/`, NAME = 'io.github.jedward925.attending', MOST = 64 * 1048576
export const fromChrome = (argv: string[]) => argv.find(a => a.startsWith('chrome-extension://')) ?? ''
const isPdf = (b: Buffer) => b.subarray(0, 1024).includes('%PDF-')
const make = (dir: string) => mkdirSync(dir, { recursive: true, mode: 0o700 })
const put = (file: string, data: string | Buffer) => { writeFileSync(file + '.part', data, { mode: 0o600 }); renameSync(file + '.part', file) }

export function read(input: NodeJS.ReadableStream): Promise<any> {
  return new Promise((ok, no) => {
    let parts: Buffer[] = [], have = 0, need = -1
    input.on('data', (d: Buffer) => {
      parts.push(d); have += d.length
      if (need < 0 && have >= 4) { need = Buffer.concat(parts).readUInt32LE(0); if (need > MOST) return no(new Error('That article is too large.')) }
      if (need >= 0 && have >= need + 4) { try { ok(JSON.parse(Buffer.concat(parts).subarray(4, need + 4).toString('utf8'))) } catch (e) { no(e) } }
    })
    input.on('end', () => no(new Error('Chrome closed the connection.'))); input.on('error', no)
  })
}
const running = (inbox: string) => { try { process.kill(+readFileSync(join(inbox, 'open'), 'utf8'), 0); return true } catch { return false } }

export async function answer(inbox: string, m: any, patience = 8000): Promise<object> {
  make(inbox)
  put(join(inbox, 'seen'), String(Date.now()))
  if (m?.type === 'hello') return { status: 'hello' }
  if (m?.type !== 'clip') return { status: 'error', error: 'Attending did not understand that.' }
  const meta = clean(m), pdf = typeof m.pdf === 'string' && m.pdf ? Buffer.from(m.pdf, 'base64') : null, id = randomUUID()
  if (pdf && !isPdf(pdf)) return { status: 'error', error: 'That file is not a PDF.' }
  if (!pdf && !meta.title) return { status: 'error', error: 'This article has no title, so it was not saved.' }
  if (pdf) put(join(inbox, id + '.pdf'), pdf)
  put(join(inbox, id + '.json'), JSON.stringify({ ...meta, pdf: !!pdf }))
  const done = join(inbox, id + '.done'), until = Date.now() + patience
  while (running(inbox) && Date.now() < until) {
    if (existsSync(done)) { const r = JSON.parse(readFileSync(done, 'utf8')); rmSync(done, { force: true }); return r }
    await new Promise(r => setTimeout(r, 80))
  }
  return { status: 'waiting', title: meta.title }
}
export async function helper(inbox: string, origin: string) {
  let out: object
  try { if (origin !== ORIGIN) throw new Error('That plugin is not allowed.'); out = await answer(inbox, await read(process.stdin)) } catch (e) { out = { status: 'error', error: (e as Error).message } }
  const body = Buffer.from(JSON.stringify(out)), head = Buffer.alloc(4)
  head.writeUInt32LE(body.length)
  await new Promise<void>(r => process.stdout.write(Buffer.concat([head, body]), () => r()))
}

export function inboxOf(core: () => Core, inbox: string, tell: (r: Clipped) => void) {
  const sweep = () => { for (const f of readdirSync(inbox)) if (/\.(done|part)$/.test(f)) rmSync(join(inbox, f), { force: true }) }
  make(inbox); sweep()
  put(join(inbox, 'open'), String(process.pid))
  const take = () => {
    for (const f of readdirSync(inbox).filter(f => /^[\da-f-]{36}\.json$/.test(f)).sort((a, b) => statSync(join(inbox, a)).mtimeMs - statSync(join(inbox, b)).mtimeMs)) {
      const at = join(inbox, f.slice(0, -5))
      try {
        const { pdf, ...m } = JSON.parse(readFileSync(at + '.json', 'utf8')), r = clip(core(), m as Clip, pdf ? readFileSync(at + '.pdf') : undefined)
        put(at + '.done', JSON.stringify({ status: r.status, title: r.title, lacks: !!r.lacks }))
        rmSync(at + '.json', { force: true }); rmSync(at + '.pdf', { force: true })
        tell(r)
      } catch (e) {
        console.error('clip', e)
        put(at + '.done', JSON.stringify({ status: 'error', error: 'Attending could not save this article.' }))
        renameSync(at + '.json', at + '.failed')
      }
    }
  }
  take()
  const w = watch(inbox, (_, f) => { if (!f || f.endsWith('.json')) take() }), t = setInterval(take, 1500)
  return () => { w.close(); clearInterval(t); sweep(); rmSync(join(inbox, 'open'), { force: true }) }
}

export function chromeSetup(o: { files: string; home: string; inbox: string; program: string; chrome?: string }) {
  const chrome = o.chrome ?? join(homedir(), 'Library/Application Support/Google/Chrome'), hosts = join(chrome, 'NativeMessagingHosts'), card = join(hosts, NAME + '.json'), folder = join(o.home, 'Attending for Chrome')
  const write = () => {
    make(folder)
    for (const f of readdirSync(o.files)) writeFileSync(join(folder, f), readFileSync(join(o.files, f)))
    mkdirSync(hosts, { recursive: true })
    put(card, JSON.stringify({ name: NAME, description: 'Saves articles to Attending', path: o.program, type: 'stdio', allowed_origins: [ORIGIN] }, null, 2)); chmodSync(card, 0o644)
  }
  const on = () => existsSync(card)
  return {
    folder, refresh: () => { if (on()) write() },
    setUp: () => { if (!existsSync(chrome)) throw new Error('Google Chrome was not found on this Mac.'); rmSync(join(o.inbox, 'seen'), { force: true }); write() },
    remove: () => { rmSync(card, { force: true }); rmSync(join(o.inbox, 'seen'), { force: true }) },
    state: () => ({ on: on(), seen: existsSync(join(o.inbox, 'seen')) }),
  }
}
