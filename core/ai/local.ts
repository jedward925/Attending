import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { totalmem } from 'node:os'
import { join } from 'node:path'
import { runaway, type LocalId, type Request } from './providers.ts'

const VERSION = 'v0.40.26'
const RUNTIME = { url: `https://github.com/ollama/ollama/releases/download/${VERSION}/ollama-darwin.tgz`, sha256: '9398294c675959cbe0e01aa87682dc01efd36a38d307eaa7ce1ba4bae040ab3c', bytes: 199141603 }
export const LOCAL: Record<LocalId, { tag: string; name: string; gb: number; memory: number }> = {
  e4b: { tag: 'medgemma2:e4b', name: 'Light', gb: 7.5, memory: 16 },
  '26b': { tag: 'medgemma2:26b', name: 'Heavy', gb: 19, memory: 32 },
}
export interface LocalStatus { installed: LocalId[]; busy: LocalId | null; done: number; total: number; stage: string; memoryGb: number; freeGb: number }

export class LocalModel {
  private child: ChildProcess | null = null
  private port = 0
  private starting: Promise<void> | null = null
  private work: { id: LocalId; abort: AbortController; done: number; total: number; stage: string } | null = null
  constructor(private dir: string, private changed: () => void = () => {}) {}

  private get bin() { return join(this.dir, 'runtime', 'ollama') }
  private get pid() { return join(this.dir, 'service.pid') }
  installed(): LocalId[] { return (Object.keys(LOCAL) as LocalId[]).filter(k => existsSync(join(this.dir, 'models/manifests/registry.ollama.ai/library', ...LOCAL[k].tag.split(':')))) }
  status(): LocalStatus {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    const fs = statfsSync(this.dir)
    return { installed: existsSync(this.bin) ? this.installed() : [], busy: this.work?.id ?? null, done: this.work?.done ?? 0, total: this.work?.total ?? 0, stage: this.work?.stage ?? '', memoryGb: Math.round(totalmem() / 2 ** 30), freeGb: Math.floor(fs.bavail * fs.bsize / 1e9) }
  }

  private async runtime(signal: AbortSignal, tick: (n: number, of: number) => void) {
    if (existsSync(this.bin)) return
    const tmp = join(this.dir, 'runtime.part'), tgz = join(this.dir, 'runtime.tgz')
    rmSync(tmp, { recursive: true, force: true })
    let n = existsSync(tgz) ? statSync(tgz).size : 0
    if (n >= RUNTIME.bytes) n = 0
    const res = await fetch(RUNTIME.url, { signal, headers: n ? { range: `bytes=${n}-` } : {} })
    if (!res.ok || !res.body) { rmSync(tgz, { force: true }); throw new Error('The model service could not be downloaded. Try again later.') }
    if (res.status !== 206) n = 0
    const hash = createHash('sha256')
    if (n) hash.update(readFileSync(tgz))
    const out = createWriteStream(tgz, { flags: n ? 'a' : 'w' })
    try { for await (const c of res.body) { hash.update(c); n += c.length; tick(n, RUNTIME.bytes); if (!out.write(c)) await new Promise(r => out.once('drain', r)) } } catch (e) { await new Promise<void>(ok => out.end(() => ok())); throw e }
    await new Promise<void>((ok, no) => out.end((e?: Error | null) => e ? no(e) : ok()))
    if (hash.digest('hex') !== RUNTIME.sha256) { rmSync(tgz, { force: true }); throw new Error('The download did not match its expected fingerprint, so it was discarded.') }
    mkdirSync(tmp)
    execFileSync('/usr/bin/tar', ['-xzf', tgz, '-C', tmp])
    rmSync(join(this.dir, 'runtime'), { recursive: true, force: true })
    renameSync(tmp, join(this.dir, 'runtime'))
    rmSync(tgz, { force: true })
  }

  reap() {
    if (!existsSync(this.pid)) return
    const pid = Number(readFileSync(this.pid, 'utf8'))
    try { if (pid > 1 && execFileSync('/bin/ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).includes(this.bin)) process.kill(pid) } catch {}
    rmSync(this.pid, { force: true })
  }
  private async start() {
    if (this.child && this.child.exitCode === null && this.child.signalCode === null) return
    this.starting ??= (async () => {
      this.reap()
      this.port = await new Promise<number>((ok, no) => { const s = createServer(); s.once('error', no); s.listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)) }) })
      const child = spawn(this.bin, ['serve'], { stdio: 'ignore', env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin', TMPDIR: process.env.TMPDIR, OLLAMA_HOST: `127.0.0.1:${this.port}`, OLLAMA_MODELS: join(this.dir, 'models'), OLLAMA_NO_CLOUD: '1', OLLAMA_MAX_LOADED_MODELS: '1', OLLAMA_NUM_PARALLEL: '1', OLLAMA_NOPRUNE: '1' } })
      this.child = child
      child.on('error', () => {})
      child.on('exit', () => { if (this.child === child) this.child = null })
      if (child.pid) writeFileSync(this.pid, String(child.pid))
      for (let i = 0; i < 100; i++) {
        if (this.child !== child) break
        if (await fetch(`http://127.0.0.1:${this.port}/api/version`).then(r => r.ok, () => false)) return
        await new Promise(r => setTimeout(r, 150))
      }
      this.stop()
      throw new Error('The free model could not start. Restart Attending and try again.')
    })().finally(() => { this.starting = null })
    return this.starting
  }
  stop() { this.work?.abort.abort(); this.child?.kill(); this.child = null; rmSync(this.pid, { force: true }) }

  private async *lines(path: string, body: object, signal: AbortSignal): AsyncGenerator<any> {
    const res = await fetch(`http://127.0.0.1:${this.port}${path}`, { method: 'POST', body: JSON.stringify(body), signal })
    if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'The free model stopped responding.')
    let buf = ''
    const dec = new TextDecoder()
    for await (const c of res.body) {
      buf += dec.decode(c as Uint8Array, { stream: true })
      const parts = buf.split('\n')
      buf = parts.pop()!
      for (const p of parts) if (p.trim()) { const j = JSON.parse(p); if (j.error) throw new Error(j.error); yield j }
    }
    if (buf.trim()) { const j = JSON.parse(buf); if (j.error) throw new Error(j.error); yield j }
  }

  async install(id: LocalId) {
    if (this.work) throw new Error('A download is already running.')
    const s = this.status()
    if (s.freeGb < LOCAL[id].gb + 5) throw new Error(`This needs about ${Math.ceil(LOCAL[id].gb + 5)} GB of free space, and this Mac has ${s.freeGb} GB.`)
    const w = this.work = { id, abort: new AbortController(), done: 0, total: 0, stage: 'Getting ready' }
    let last = 0
    const tell = (force = false) => { if (force || Date.now() - last > 400) { last = Date.now(); this.changed() } }
    tell(true)
    try {
      await this.runtime(w.abort.signal, (n, of) => { w.stage = 'Downloading the model service'; w.done = n; w.total = of; tell() })
      await this.start()
      const layers = new Map<string, [number, number]>()
      let ok = false
      for await (const l of this.lines('/api/pull', { model: LOCAL[id].tag }, w.abort.signal)) {
        if (l.digest && l.total) { layers.set(l.digest, [l.completed ?? 0, l.total]); w.stage = 'Downloading'; w.done = [...layers.values()].reduce((a, x) => a + x[0], 0); w.total = Math.max(LOCAL[id].gb * 1e9, [...layers.values()].reduce((a, x) => a + x[1], 0)) }
        else if (/verifying|writing/.test(l.status ?? '')) w.stage = 'Checking the download'
        if (l.status === 'success') ok = true
        tell()
      }
      if (!ok) throw new Error('The download did not finish. Press download again to pick up where it stopped.')
    } catch (e) {
      if (w.abort.signal.aborted) return
      throw e instanceof TypeError ? new Error('The connection dropped. Press download again to pick up where it stopped.') : e
    } finally { this.work = null; tell(true) }
  }
  cancel() { this.work?.abort.abort() }
  async remove(id: LocalId) {
    await this.start()
    const r = await fetch(`http://127.0.0.1:${this.port}/api/delete`, { method: 'DELETE', body: JSON.stringify({ model: LOCAL[id].tag }) })
    if (!r.ok) throw new Error('The model could not be removed.')
    this.changed()
  }

  async complete(id: LocalId, r: Request): Promise<string> {
    for (let turn = 0; ; turn++) {
      const text = await this.once(id, r, turn)
      if (text !== null) return text
      if (turn === 2) throw new Error('The model lost its way on this one. Try again, or use the heavy model.')
    }
  }
  private async once(id: LocalId, r: Request, turn: number): Promise<string | null> {
    if (!existsSync(this.bin) || !this.installed().includes(id)) throw new Error(`The ${LOCAL[id].name.toLowerCase()} model is not downloaded yet. You can get it in Settings.`)
    await this.start()
    let text = '', end = '', looked = 0
    const cut = new AbortController()
    try {
      for await (const l of this.lines('/api/chat', {
        model: LOCAL[id].tag, stream: true, think: false, keep_alive: '10m', ...(r.schema ? { format: r.schema } : {}),
        messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.prompt }], options: { num_ctx: 12288, num_predict: r.maxTokens, temperature: 0.4 + turn * 0.2 },
      }, AbortSignal.any([r.signal, cut.signal]))) {
        const t = l.message?.content ?? ''
        if (t) { text += t; r.onText?.(t) }
        if (r.schema && text.length - looked > 200) { looked = text.length; if (runaway(text, r.maxString ?? 1800)) { cut.abort(); return null } }
        if (l.done) end = l.done_reason ?? 'stop'
      }
    } catch (e) {
      if (r.signal.aborted) throw new Error('Stopped.')
      if (cut.signal.aborted) return null
      throw e instanceof TypeError && /fetch|terminated|network/i.test(e.message) ? new Error('The free model stopped unexpectedly. This Mac may be low on memory. Close other apps, or switch to the light model in Settings.') : e
    }
    if (end === 'length' && r.schema && !r.partial) return null
    return text
  }
}
