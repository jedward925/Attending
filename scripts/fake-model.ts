import { createServer } from 'node:http'
export const requests: { url: string; auth?: string; body: string }[] = []
const paper = (id: string, title: string, type: string, extra = '') => `<PubmedArticle><MedlineCitation><PMID Version="1">${id}</PMID><Article><Journal><JournalIssue><PubDate><Year>2025</Year><Month>Mar</Month></PubDate></JournalIssue><Title>Journal of Samples</Title><ISOAbbreviation>J Samp</ISOAbbreviation></Journal><ArticleTitle>${title}</ArticleTitle><Abstract><AbstractText Label="BACKGROUND">Congestion &amp; diuretics in <i>acute</i> heart failure&#x2009;(HF).</AbstractText><AbstractText Label="RESULTS">Higher doses gave more relief when p &lt; 0.05.</AbstractText></Abstract><AuthorList><Author><LastName>Doe</LastName><Initials>J</Initials></Author><Author><LastName>Roe</LastName><Initials>R</Initials></Author></AuthorList><PublicationTypeList><PublicationType UI="D1">${type}</PublicationType></PublicationTypeList></Article></MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="pubmed">${id}</ArticleId>${extra}</ArticleIdList><ReferenceList><Reference><ArticleIdList><ArticleId IdType="pmc">PMC999</ArticleId></ArticleIdList></Reference></ReferenceList></PubmedData></PubmedArticle>`
export const PAPERS = `<?xml version="1.0"?><PubmedArticleSet>${paper('222', 'High-dose diuretics in heart failure.', 'Randomized Controlled Trial', '<ArticleId IdType="doi">10.1000/abc</ArticleId><ArticleId IdType="pmc">PMC123</ArticleId>')}${paper('111', 'Guideline for heart failure.', 'Practice Guideline')}${paper('333', 'Withdrawn trial.', 'Retracted Publication')}</PubmedArticleSet>`
export const FULL = '<article><front><p>skip</p></front><body><sec><title>Methods</title><p>We gave diuretics <xref ref-type="bibr" rid="b1">1</xref> to adults.</p><table-wrap id="t"><p>cell</p></table-wrap></sec><sec><title>Results</title><p>Relief &lt;b&gt;improved&lt;/b&gt;.</p></sec></body></article>'
export const CASE = ['Case Records of the Sample Hospital. Case 1-2026. Presentation of Case. A 60-year-old man had fever and a painful swollen knee for three days. He had a history of diabetes and lived with his wife. The knee was warm and could not be moved without pain.', 'The synovial fluid white-cell count was 82,000 per cubic millimeter. Differential Diagnosis. Gout was considered, but no crystals were seen on microscopy of the fluid.', 'The final diagnosis was septic arthritis. The infection resolved after drainage and four weeks of antibiotics.']
export const ANSWER = `## Bottom line

Loop diuretics relieve congestion in acute heart failure. [1]

- Add **acetazolamide** 500 mg daily for three days when congestion in acute heart failure persists [1-2].

## Monitoring

Check potassium and creatinine every day.

## References

1. Doe J, et al. A sample trial of diuretics. J Samp. 2025.
2. Sample Society. A sample guideline
for congestion. 2024.`
const SITE = '<!doctype html><title>Sample evidence</title><h1>Sample evidence</h1><input aria-label="Ask"><p>Answer text</p><a id="out" href="https://example.com/paper" target="_blank">Reference</a><a id="next" href="/v1/oe?next">Next</a>'
export const mood = { old: false }
const reply = (b: any) => {
  const sys = b.messages[0].content, user = b.messages.at(-1).content
  if (/spaced-repetition/.test(sys)) return JSON.stringify({ cards: [
    { type: 'cloze', front: 'In acute heart failure, congestion is relieved by {{c1::loop diuretics}}.', back: 'They act on the thick ascending limb.', quote: 'Loop diuretics relieve congestion in acute heart failure.' },
    { type: 'question', front: 'Which two labs are checked daily during diuresis?', back: 'Potassium and creatinine', quote: 'Check potassium and creatinine every day.' },
    { type: 'question', front: 'Which labs are checked twice a week during diuresis?', back: 'Potassium, creatinine', quote: 'Check potassium and creatinine every day.' },
    { type: 'question', front: 'What relieved congestion in this patient?', back: 'Loop diuretics', quote: 'Loop diuretics relieve congestion in acute heart failure.' },
    { type: 'question', front: 'What is the dose of furosemide?', back: '40 mg', quote: 'Give furosemide 40 mg intravenously twice a day.' }] })
  if (/You summarise a published/.test(sys)) {
    const n = (t: string) => +(user.match(new RegExp(`\\[(\\d+)\\] [^\\n]*${t}`))?.[1] ?? 0), line = (text: string, ...from: number[]) => ({ text, from })
    const say: Record<string, { text: string; from: number[] }[]> = {
      'presentation': [line('A 60-year-old man had three days of fever and a painful swollen knee.', n('60-year-old')), line('He also had chest pain for 9 days.', n('60-year-old'))],
      'exam-and-data': [line('The synovial fluid white-cell count was 82,000 per cubic millimeter.', n('82,000'))],
      'problem-representation': [line('A 60-year-old man with fever and a swollen knee for three days.', n('60-year-old'))],
      'differential': [line('Gout was considered, but no crystals were seen.', n('no crystals'))],
      'diagnosis-and-course': [line('The final diagnosis was septic arthritis.', n('final diagnosis')), line('Gout was the final diagnosis.', n('final diagnosis'))],
      'teaching-points': [],
    }
    return [...sys.matchAll(/^"([a-z-]+)" \(/gm)].map(m => `## ${m[1]}\n${(say[m[1]] ?? []).map(l => `- ${l.text} [${l.from.join(', ')}]`).join('\n')}`).join('\n\n')
  }
  if (/You write a short reminder/.test(sys)) { const n = (t: string) => user.match(new RegExp(`\\[(\\d+)\\] [^\\n]*${t}`))?.[1] ?? '0'; return `## recap\n- A 60-year-old man had three days of fever and a painful swollen knee. [${n('60-year-old')}]\n- The final diagnosis was septic arthritis. [${n('final diagnosis')}]\n- The knee needed 6 weeks of treatment. [${n('final diagnosis')}]` }
  if (/You check flash cards/.test(sys)) return [...user.matchAll(/^Card (\d+): (.*)$/gm)].map(m => `Card ${m[1]}: ${/twice a week/.test(m[2]) ? 'wrong, the source says every day' : 'ok'}`).join('\n')
  if (/You help find where a medical guideline/.test(sys)) return JSON.stringify({ cards: [...user.matchAll(/^Card (\d+): /gm)].map(m => ({ card: +m[1], words: 'diuretics congestion potassium creatinine' })) })
  if (mood.old && /You compare flash cards with the newest/.test(sys)) return JSON.stringify({ checks: [...user.matchAll(/^Card (\d+): (.*)$/gm)].map(m => ({ card: +m[1], card_says: m[2], guideline_says: 'Potassium and creatinine should be checked every day during diuresis.', conflict: true })) })
  if (/You compare flash cards with the newest/.test(sys)) return JSON.stringify({ checks: [...user.matchAll(/^Card (\d+): (.*)$/gm)].map(m => ({ card: +m[1], card_says: m[2], guideline_says: /loop diuretics/.test(m[2]) ? 'Loop diuretics are recommended to relieve congestion in acute heart failure.' : 'nothing', conflict: false })) })
  if (/a doctor could follow both/.test(sys)) return [...user.matchAll(/^Pair (\d+)$/gm)].map(m => `Pair ${m[1]}: clash, the timing differs`).join('\n')
  if (/You check a medical lesson/.test(sys)) return [...user.matchAll(/^Point (\d+): (.*)$/gm)].map(m => `Point ${m[1]}: ${/Loop diuretics relieve|A trial supports/.test(m[2]) ? 'supported by a' : 'not covered'}`).join('\n')
  if (/You check a summary against/.test(sys)) return [...user.matchAll(/^Line (\d+): (.*)$/gm)].map(m => `Line ${m[1]}: ${/^Gout was the final/.test(m[2]) ? 'wrong, the source says septic arthritis' : 'ok'}`).join('\n')
  if (/file new facts into the right place/.test(sys)) return JSON.stringify({ additions: [{ passage: 2, page: 1, heading: 1 }, { passage: 1, page: 1, heading: 1 }, { passage: 90, page: 1, heading: 1 }] })
  if (/find disagreements/.test(sys)) { const n = +(user.match(/Passage (\d): Add acetazolamide/)?.[1] ?? 0); return JSON.stringify({ checks: [{ passage: 1, passage_says: 'x', note_says: 'nothing', conflict: true }, { passage: n, passage_says: '500 mg', note_says: '250 mg', conflict: true }] }) }
  if (/PubMed search/.test(sys)) return JSON.stringify({ query: 'heart failure diuretics' })
  if (/You teach a first-year/.test(sys)) return /Sources:/.test(user) ? '## The short version\n\nLoop diuretics relieve congestion early [1]. A trial supports higher doses [2] [7].\n\n## Traps\n\n- Stopping diuretics for a small creatinine rise' : '## The short version\n\nTaught from general knowledge.'
  if (/personal page on one organ system/.test(sys)) return '## Heart failure\n\n- Loop diuretics relieve congestion [1].'
  return /Answer only from/.test(sys) ? 'Use a **loop diuretic** to relieve congestion [1].\n\n- Check potassium and creatinine every day [1, 9]' : 'This is well established, but check a current guideline.'
}
const guide = (uid: string, title: string, sortpubdate: string, pubtype = ['Journal Article', 'Practice Guideline']) => ({ uid, title, source: 'Circulation', pubtype, sortpubdate, epubdate: '' })
const GUIDES: Record<string, object> = { 901: guide('901', '2026 ESC Guidelines for the management of heart failure.', '2026/08/28 00:00'), 902: guide('902', 'What is new in the 2026 ESC Guidelines for heart failure?', '2026/09/28 00:00', ['Editorial']), 903: guide('903', '2022 AHA/ACC/HFSA Guideline for the Management of Heart Failure: A Report of the American College of Cardiology.', '2022/05/03 00:00') }
const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10).replaceAll('-', '/') + ' 00:00'
Object.assign(GUIDES, { 911: guide('911', 'ACG Clinical Guideline: Management of Acute Pancreatitis.', ago(3)), 912: guide('912', '2026 AHA/ACC Guideline for the Management of Heart Failure: A Report of the American Heart Association.', ago(20)), 913: guide('913', '2026 Heart Failure Guideline-at-a-Glance.', ago(20), ['Journal Article']), 914: guide('914', 'Expression of Concern: 2026 AHA/ACC Guideline for the Management of Heart Failure: A Report of the American Heart Association.', ago(8), ['Expression of Concern']), 915: guide('915', 'Treatment of Ovarian Cancer: ASCO Guideline.', ago(30)), 916: guide('916', '2026 KDIGO Clinical Practice Guideline for Lupus Nephritis.', ago(300)) })
;(GUIDES[913] as any).source = 'J Am Coll Cardiol'
const official: Record<string, string> = {
  901: paper('901', '2026 ESC Guidelines for the management of heart failure.', 'Practice Guideline').replace(/<Abstract>[\s\S]*<\/Abstract>/, '<Abstract><AbstractText>Loop diuretics are recommended to relieve congestion in acute heart failure. Potassium and creatinine should be checked every day during diuresis. Natriuretic peptides should be measured when the diagnosis is uncertain.</AbstractText></Abstract>'),
  903: paper('903', '2022 AHA/ACC/HFSA Guideline for the Management of Heart Failure.', 'Practice Guideline').replace(/<Abstract>[\s\S]*<\/Abstract>/, ''),
}
const invented = (id: string) => paper(id, `Topic ${id}: A Review.`, 'Review').replace('J Samp', 'JAMA')
export const start = (many = false) => new Promise<{ url: string; sent: () => string[]; stop: () => void }>(ok => {
  const from = requests.length, named = new Map<string, string>()
  const s = createServer((req, res) => {
    let body = ''
    req.on('data', c => { body += c }).on('end', () => {
      if (req.url!.startsWith('/v1/oe')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(SITE) }
      if (req.url!.endsWith('/esearch.fcgi') && /\[edat\]/.test(new URLSearchParams(body).get('term') ?? '')) { requests.push({ url: req.url!, body }); return res.end(JSON.stringify({ esearchresult: { idlist: /commandments/.test(body) ? ['913', '914'] : ['911', '912', '915', '916'] } })) }
      if (req.url!.endsWith('/esearch.fcgi') && /universal definition/.test(new URLSearchParams(body).get('term') ?? '')) { requests.push({ url: req.url!, body }); return res.end(JSON.stringify({ esearchresult: { idlist: /heart failure/.test(new URLSearchParams(body).get('term')!) ? ['901', '902', '903'] : [] } })) }
      if (req.url!.endsWith('/esummary.fcgi')) { requests.push({ url: req.url!, body }); return res.end(JSON.stringify({ result: Object.fromEntries((new URLSearchParams(body).get('id') ?? '').split(',').map(id => [id, GUIDES[id] ?? { uid: id, title: 'An article', source: 'J Samp', pubtype: ['Journal Article'], sortpubdate: '2025/06/01 00:00', epubdate: '' }])) })) }
      if (req.url!.endsWith('/esearch.fcgi')) { requests.push({ url: req.url!, body }); const term = new URLSearchParams(body).get('term') ?? '', topic = many && /last 12 years/.test(term) && /Engl/.test(term) ? term.match(/^\(([^()]*)\)/)![1].replace(/\[(ti|majr)\]/g, '').replace(/ AND /g, ' ') : ''; if (topic) { const id = String(5000 + [...topic].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 90000, 7)); named.set(id, topic); return res.end(JSON.stringify({ esearchresult: { idlist: [id] } })) } return res.end(JSON.stringify({ esearchresult: { idlist: /nothing/.test(body) || (/rare/.test(body) && /Engl/.test(body)) ? [] : ['111', '222'] } })) }
      if (req.url!.endsWith('/efetch.fcgi')) { requests.push({ url: req.url!, body }); const id = new URLSearchParams(body).get('id') ?? ''; return res.end(body.includes('db=pmc') ? FULL : official[id] ? `<PubmedArticleSet>${official[id]}</PubmedArticleSet>` : GUIDES[id] ? `<PubmedArticleSet>${paper(id, (GUIDES[id] as { title: string }).title, 'Practice Guideline')}</PubmedArticleSet>` : named.has(id) ? `<PubmedArticleSet>${invented(id).replace(`Topic ${id}`, named.get(id)!)}</PubmedArticleSet>` : PAPERS) }
      requests.push({ url: req.url!, auth: req.headers.authorization, body })
      if (req.headers.authorization !== 'Bearer good-key') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"bad key"}}') }
      if (req.url!.endsWith('/models')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-large', object: 'model' }, { id: 'fake-small', object: 'model' }] })) }
      const text = reply(JSON.parse(body))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (let i = 0; i < text.length; i += 40) res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: text.slice(i, i + 40) }, finish_reason: null }] })}\n\n`)
      res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`)
      res.end()
    })
  }).listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(s.address() as { port: number }).port}/v1`, sent: () => requests.slice(from).map(r => decodeURIComponent(r.url + ' ' + r.body)), stop: () => { s.closeAllConnections(); s.close() } }))
})
