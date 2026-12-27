import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'

export type ProviderId = 'local' | 'anthropic' | 'openai' | 'google' | 'custom'
export type LocalId = 'e4b' | '26b'
export interface Request { system: string; prompt: string; schema?: object; partial?: boolean; maxString?: number; maxTokens: number; signal: AbortSignal; onText?: (chunk: string) => void }

const BASE: Record<string, string | undefined> = { google: 'https://generativelanguage.googleapis.com/v1beta/openai/' }

export function checkBase(url: string): string {
  let u: URL
  try { u = new URL(url) } catch { throw new Error('Enter the full web address of the service, starting with https://') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('The address must start with https:// so your key and notes are protected in transit.')
  return u.href
}

const openai = (p: ProviderId, key: string, base: string) => new OpenAI({ apiKey: key || 'none', baseURL: p === 'custom' ? checkBase(base) : BASE[p] ?? 'https://api.openai.com/v1', maxRetries: 2 })

export function explain(e: unknown): Error {
  const status = (e as { status?: number })?.status
  if (e instanceof Anthropic.APIUserAbortError || e instanceof OpenAI.APIUserAbortError || (e as Error)?.name === 'AbortError') return new Error('Stopped.')
  if (status === 401 || status === 403) return new Error('The service refused your API key. Check it in Settings.')
  if (status === 404) return new Error('The service does not offer that model. Pick another in Settings.')
  if (status === 429) return new Error('The service says you have reached its usage limit. Try again later or switch to the free model.')
  if (e instanceof Anthropic.APIConnectionError || e instanceof OpenAI.APIConnectionError) return new Error('Could not reach the service. Check your connection, or switch to the free model in Settings.')
  if (status) return new Error(`The service returned an error (${status}): ${String((e as Error).message).slice(0, 200)}`)
  return e instanceof Error ? e : new Error(String(e))
}

export async function listModels(p: Exclude<ProviderId, 'local'>, key: string, base: string): Promise<string[]> {
  try {
    const out: string[] = []
    if (p === 'anthropic') for await (const m of new Anthropic({ apiKey: key, authToken: null, baseURL: 'https://api.anthropic.com' }).models.list()) out.push(m.id)
    else for await (const m of openai(p, key, base).models.list()) out.push(m.id.replace(/^models\//, ''))
    return p === 'openai' ? out.filter(m => /^(gpt|o\d|chatgpt)/.test(m) && !/(audio|realtime|image|tts|transcribe|search|embedding|instruct)/.test(m)).sort().reverse() : p === 'google' ? out.filter(m => /^gemini/.test(m) && !/(embedding|image|tts|live|audio)/.test(m)) : out
  } catch (e) { throw explain(e) }
}

const portable = (s: any): any => Array.isArray(s) ? s.map(portable) : s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'maxItems').map(([k, v]) => [k, portable(v)])) : s

export async function remote(p: Exclude<ProviderId, 'local'>, key: string, base: string, model: string, ask: Request): Promise<string> {
  const r = { ...ask, schema: ask.schema && portable(ask.schema) }
  if (!model) throw new Error('Choose a model in Settings first.')
  try {
    if (p === 'anthropic') {
      const guarded = /^claude-(fable-5-[12]|opus-5(-[56])?|sonnet-5-[56])$/.test(model)
      const stream = new Anthropic({ apiKey: key, authToken: null, baseURL: 'https://api.anthropic.com' }).beta.messages.stream({
        model, max_tokens: Math.max(16000, r.maxTokens), system: r.system, messages: [{ role: 'user', content: r.prompt }],
        output_config: { ...(guarded ? { effort: 'medium' as const } : {}), ...(r.schema ? { format: { type: 'json_schema' as const, schema: r.schema as Record<string, unknown> } } : {}) },
        ...(guarded ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      }, { signal: r.signal })
      if (r.onText) stream.on('text', t => r.onText!(t))
      const m = await stream.finalMessage()
      if (m.stop_reason === 'refusal') throw new Error('Claude declined this request.')
      if (m.stop_reason !== 'end_turn' && m.stop_reason !== 'stop_sequence') throw new Error('The answer was cut off or came back incomplete. Try again.')
      return m.content.map(b => b.type === 'text' ? b.text : '').join('')
    }
    const client = openai(p, key, base)
    const run = async (structured: boolean) => {
      const s = await client.chat.completions.create({
        model, stream: true, ...(p === 'custom' ? { max_tokens: r.maxTokens } : {}),
        messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.prompt + (r.schema && !structured ? `\n\nReply with one JSON object only, matching this JSON schema:\n${JSON.stringify(r.schema)}` : '') }],
        ...(r.schema && structured ? { response_format: { type: 'json_schema' as const, json_schema: { name: 'reply', strict: true, schema: r.schema as Record<string, unknown> } } } : {}),
      }, { signal: r.signal })
      let text = '', end = ''
      for await (const c of s) { const d = c.choices[0]?.delta?.content ?? ''; end = c.choices[0]?.finish_reason ?? end; if (d) { text += d; r.onText?.(d) } }
      if (end === 'length') throw new Error('The answer was cut off. Try again with a shorter source.')
      if (end === 'content_filter') throw new Error('The service declined this request.')
      return text
    }
    try { return await run(true) } catch (e) { if (r.schema && (e as { status?: number }).status === 400) return await run(false); throw e }
  } catch (e) { throw explain(e) }
}

export function runaway(text: string, limit: number): boolean {
  let open = -1
  for (let i = 0; i < text.length; i++) { if (text[i] === '\\') i++; else if (text[i] === '"') open = open < 0 ? i : -1 }
  if (open >= 0 && text.length - open > limit) return true
  const tail = text.slice(-30)
  return text.length > 400 && (!tail.trim() || text.slice(-600).split(tail).length > 5)
}
export function parseList<T>(text: string): T[] {
  const out: T[] = []
  let depth = 0, from = 0, quoted = false
  for (let i = text.indexOf('['); i >= 0 && i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false } else if (c === '"') quoted = true
    else if (c === '{') { if (!depth++) from = i } else if (c === '}' && !--depth) { try { out.push(JSON.parse(text.slice(from, i + 1))) } catch {} }
  }
  return out
}
export function parseJson<T>(text: string): T {
  const a = text.indexOf('{'), b = text.lastIndexOf('}')
  try { return JSON.parse(text.slice(a, b + 1)) } catch { throw new Error('The model gave an answer Attending could not read. Try again.') }
}
