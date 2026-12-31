import { safeStorage } from 'electron'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Core } from '../core/core.ts'
import { LocalModel } from '../core/ai/local.ts'
import { checkBase, listModels, remote, type LocalId, type ProviderId } from '../core/ai/providers.ts'
import { PROVIDERS } from '../core/ai/names.ts'
import type { Reader } from './desk.ts'
import type { Web } from './oe.ts'
import { PubMed, type Kind } from '../core/pubmed.ts'
import { Tasks } from '../core/ai/tasks.ts'
import { CONDITIONS } from '../core/guidelines.ts'

type Outside = Exclude<ProviderId, 'local'>

export type AiEvent = { kind: 'status' } | { kind: 'text' | 'stage'; job: string; text: string } | { kind: 'progress'; job: string; done: number; of: number } | { kind: 'web'; web: Web } | { kind: 'filled'; item: number } | { kind: 'clipped'; item: number; title: string; lacks: boolean; status: string; web: boolean } | { kind: 'reader'; reader: Reader } | { kind: 'full'; on: boolean }

export function createAi(core: () => Core, dir: string, memoryOnly: boolean, visit: (url: string) => void, send: (e: AiEvent) => void) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const local = new LocalModel(dir, () => send({ kind: 'status' }))
  local.reap()
  const vault = join(dir, 'keys.json')
  const jobs = new Map<string, AbortController>()
  const held: Record<string, string> = {}
  const stored = (): Record<string, string> => { try { return existsSync(vault) ? JSON.parse(readFileSync(vault, 'utf8')) : {} } catch { return {} } }
  const key = (p: Outside) => {
    if (held[p]) return held[p]
    const s = stored()[p]
    if (!s) return ''
    try { return held[p] = safeStorage.decryptString(Buffer.from(s, 'base64')) } catch { throw new Error('Your saved API key could not be unlocked. Enter it again in Settings.') }
  }
  const store = (p: Outside, value: string) => {
    if (value && !memoryOnly && !safeStorage.isEncryptionAvailable()) throw new Error('This Mac could not protect the key, so it was not saved.')
    if (value) held[p] = value; else delete held[p]
    if (memoryOnly) return
    const all = stored()
    if (value) all[p] = safeStorage.encryptString(value).toString('base64'); else delete all[p]
    writeFileSync(vault + '.part', JSON.stringify(all), { mode: 0o600 })
    chmodSync(vault + '.part', 0o600)
    renameSync(vault + '.part', vault)
  }
  const has = (p: Outside) => !!held[p] || !!stored()[p]
  const known = (p: string): Outside => { const x = PROVIDERS.find(v => v.id === p); if (!x) throw new Error('That service is not available.'); return x.id }

  const pubmed = new PubMed(memoryOnly ? process.env.ATTENDING_PUBMED : undefined)
  const tasks = new Tasks(core, async r => {
    const s = core().settings()
    if (s.provider === 'local') return local.complete(s.localModel, r)
    const p = known(s.provider)
    if (p !== 'custom' && !has(p)) throw new Error('Add your API key in Settings, or switch back to the free model.')
    return remote(p, key(p), s.baseUrl, s.models[p] ?? '', r)
  }, pubmed)
  const job = async <T,>(id: string, run: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    if (jobs.has(id)) throw new Error('That is already running.')
    const c = new AbortController()
    jobs.set(id, c)
    try { return await run(c.signal) } finally { jobs.delete(id) }
  }

  const filling = new Set<number>()
  const fill = async (item: number, signal: AbortSignal, onStep: (done: number, of: number) => void) => {
    if (filling.has(item)) throw new Error('This entry is already being filled in.')
    filling.add(item)
    const s = core().settings()
    try { return await tasks.fill(item, s.provider === 'local' ? s.localModel : s.models[s.provider] ?? s.provider, signal, onStep) } finally { filling.delete(item) }
  }

  const api = {
    status: () => {
      const s = core().settings(), l = local.status()
      const ready = s.provider === 'local' ? l.installed.includes(s.localModel) : (s.provider === 'custom' ? !!s.baseUrl : has(s.provider)) && !!s.models[s.provider]
      return { ...l, provider: s.provider, localModel: s.localModel, model: s.provider === 'local' ? '' : s.models[s.provider] ?? '', ready, keys: Object.fromEntries(PROVIDERS.map(p => [p.id, has(p.id)])) as Record<Outside, boolean> }
    },
    install: (id: LocalId) => local.install(id),
    cancelInstall: () => local.cancel(),
    removeModel: (id: LocalId) => local.remove(id),
    connect: async (p: string, value: string, base: string) => {
      const id = known(p), v = value.trim() || (has(id) ? key(id) : '')
      if (id === 'custom') base = checkBase(base)
      else if (!v) throw new Error('Paste your API key first.')
      const models = await listModels(id, v, base)
      if (value.trim()) store(id, value.trim())
      if (id === 'custom') core().setSettings({ baseUrl: base })
      const s = core().settings()
      if (models.length && !models.includes(s.models[id] ?? '')) core().setSettings({ models: { ...s.models, [id]: models[0] } })
      send({ kind: 'status' })
      return models
    },
    disconnect: (p: string) => { const id = known(p); store(id, ''); if (core().settings().provider === id) core().setSettings({ provider: 'local' }); send({ kind: 'status' }) },
    keyPage: (p: string) => { const u = PROVIDERS.find(x => x.id === p)?.keys; if (u) return visit(u) },
    cancel: (id: string) => { jobs.get(id)?.abort() },
    ask: (id: string, question: string, papers: boolean) => job(id, s => tasks.ask(question, papers, s, text => send({ kind: 'text', job: id, text }))),
    lesson: (id: string, o: Parameters<Tasks['lesson']>[0]) => job(id, s => tasks.lesson(o, s, text => send({ kind: 'text', job: id, text }), text => send({ kind: 'stage', job: id, text }))),
    ideas: () => tasks.ideas(),
    brain: (system: string) => tasks.brain(system),
    writePage: (id: string, system: string) => job(id, s => tasks.writePage(system, s, text => send({ kind: 'text', job: id, text }))),
    papers: (query: string, kind: Kind) => pubmed.browse(query, kind, 15),
    guidance: (o: Parameters<Tasks['guidance']>[0]) => tasks.guidance(o),
    openYearly: (org: string) => { const u = CONDITIONS.find(c => c.yearly?.org === org)?.yearly?.url; if (u) visit(u) },
    paper: (pmid: string) => pubmed.paper(pmid),
    watch: () => tasks.watch(),
    findWatch: (id: string) => job(id, s => tasks.findWatch(s)),
    addPaper: (pmid: string) => tasks.addPaper(pmid),
    openPaper: (pmid: string) => { if (/^\d+$/.test(pmid)) visit(`https://pubmed.ncbi.nlm.nih.gov/${pmid}/`) },
    draft: (id: string, o: Parameters<Tasks['draft']>[0]) => job(id, s => tasks.draft(o, s, (done, of) => send({ kind: 'progress', job: id, done, of }))),
    fill: (id: string, itemId: number) => job(id, s => fill(itemId, s, (done, of) => send({ kind: 'progress', job: id, done, of }))),
    fillAll: (id: string) => job(id, async s => {
      const todo = core().library.waiting()
      let filled = 0, failed = ''
      for (const [i, item] of todo.entries()) {
        send({ kind: 'progress', job: id, done: i, of: todo.length })
        if (filling.has(item)) continue
        try { await fill(item, s, () => {}); filled++; send({ kind: 'filled', item }) } catch (e) { if (s.aborted || i === 0) throw e; failed = (e as Error).message }
      }
      return { filled, failed }
    }),
    enrich: (id: number, inner: string) => tasks.enrich(id, inner),
    sortPapers: () => tasks.sortPapers(),
    topics: () => tasks.topics(),
    reading: () => tasks.reading(),
    findReading: (id: string) => job(id, s => tasks.findReading(s, (done, of) => send({ kind: 'progress', job: id, done, of }))),
    homeReading: () => tasks.homeReading(),
    findHome: (id: string) => job(id, s => tasks.findHome(s, () => send({ kind: 'progress', job: id, done: 0, of: 1 }))),
    dismissReading: (pmid: string) => tasks.dismissReading(pmid),
    saveReading: (pmid: string) => tasks.saveReading(pmid),
    scan: (id: string, o: Parameters<Tasks['scan']>[0]) => job(id, s => tasks.scan(o, s, text => send({ kind: 'stage', job: id, text }))),
  }
  return { api, stop: () => { for (const c of jobs.values()) c.abort(); local.stop() } }
}
export type AiApi = ReturnType<typeof createAi>['api']
