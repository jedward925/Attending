import { createServer } from 'node:http'
export const requests: { url: string; auth?: string; body: string }[] = []
const paper = (id: string, title: string, type: string, extra = '') => `<PubmedArticle><MedlineCitation><PMID Version="1">${id}</PMID><Article><Journal><JournalIssue><PubDate><Year>2025</Year><Month>Mar</Month></PubDate></JournalIssue><Title>Journal of Samples</Title><ISOAbbreviation>J Samp</ISOAbbreviation></Journal><ArticleTitle>${title}</ArticleTitle><Abstract><AbstractText Label="BACKGROUND">Congestion &amp; diuretics in <i>acute</i> heart failure&#x2009;(HF).</AbstractText><AbstractText Label="RESULTS">Higher doses gave more relief when p &lt; 0.05.</AbstractText></Abstract><AuthorList><Author><LastName>Doe</LastName><Initials>J</Initials></Author><Author><LastName>Roe</LastName><Initials>R</Initials></Author></AuthorList><PublicationTypeList><PublicationType UI="D1">${type}</PublicationType></PublicationTypeList></Article></MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="pubmed">${id}</ArticleId>${extra}</ArticleIdList><ReferenceList><Reference><ArticleIdList><ArticleId IdType="pmc">PMC999</ArticleId></ArticleIdList></Reference></ReferenceList></PubmedData></PubmedArticle>`
export const PAPERS = `<?xml version="1.0"?><PubmedArticleSet>${paper('222', 'High-dose diuretics in heart failure.', 'Randomized Controlled Trial', '<ArticleId IdType="doi">10.1/abc</ArticleId><ArticleId IdType="pmc">PMC123</ArticleId>')}${paper('111', 'Guideline for heart failure.', 'Practice Guideline')}${paper('333', 'Withdrawn trial.', 'Retracted Publication')}</PubmedArticleSet>`
export const FULL = '<article><front><p>skip</p></front><body><sec><title>Methods</title><p>We gave diuretics <xref ref-type="bibr" rid="b1">1</xref> to adults.</p><table-wrap id="t"><p>cell</p></table-wrap></sec><sec><title>Results</title><p>Relief &lt;b&gt;improved&lt;/b&gt;.</p></sec></body></article>'
const reply = (b: any) => {
  const sys = b.messages[0].content, user = b.messages.at(-1).content
  if (/spaced-repetition/.test(sys)) return JSON.stringify({ cards: [
    { type: 'cloze', front: 'In acute heart failure, congestion is relieved by {{c1::loop diuretics}}.', back: 'They act on the thick ascending limb.', quote: 'Loop diuretics relieve congestion in acute heart failure.' },
    { type: 'question', front: 'Which two labs are checked daily during diuresis?', back: 'Potassium and creatinine', quote: 'Check potassium and creatinine every day.' },
    { type: 'question', front: 'What is the dose of furosemide?', back: '40 mg', quote: 'Give furosemide 40 mg intravenously twice a day.' }] })
  if (/checking an exam question/.test(sys)) { const right = user.match(/^([A-E])\. Intravenous loop diuretic$/m)?.[1] ?? 'none'; return JSON.stringify({ reasoning: 'Congestion.', defensible: [right], answer: right }) }
  if (/proofreading the teaching text/.test(sys)) return JSON.stringify({ findings: [{ text_says: 'He is congested', case_says: 'The jugular veins are distended', clash: false }], errors: [] })
  if (/single-best-answer/.test(sys)) return JSON.stringify({ stem: 'A 68-year-old man with ischemic cardiomyopathy has three days of worsening breathlessness and leg swelling. Blood pressure is 142/84 mm Hg, pulse 96/min and oxygen saturation 90% on room air. The jugular veins are distended and there are crackles to the mid lungs.', question: 'What is the most appropriate next step?', correct: 'Intravenous loop diuretic', correct_why: 'He is congested and well perfused.', wrong: ['Intravenous dobutamine', 'Normal saline bolus', 'Oral metoprolol increase', 'Urgent coronary bypass'].map(option => ({ option, why: 'He is warm and wet, so this does not treat the problem.' })), explanation: 'Warm and wet heart failure is treated by removing fluid.', teaching_point: 'Congested and well perfused means {{c1::diuretic}} first.', card: 'A warm and wet patient with heart failure needs a {{c1::loop diuretic}} first.' })
  if (/PubMed search/.test(sys)) return JSON.stringify({ query: 'heart failure diuretics' })
  if (/You teach a first-year/.test(sys)) return /Sources:/.test(user) ? '## The short version\n\nRemove fluid early [1]. A trial supports higher doses [2] [7].\n\n## Traps\n\n- Stopping diuretics for a small creatinine rise' : '## The short version\n\nTaught from general knowledge.'
  if (/personal page on one organ system/.test(sys)) return '## Heart failure\n\n- Loop diuretics relieve congestion [1].'
  return /Answer only from/.test(sys) ? 'Use a **loop diuretic** to relieve congestion [1].\n\n- Check potassium and creatinine every day [1, 9]' : 'This is well established, but check a current guideline.'
}
export const start = () => new Promise<{ url: string; stop: () => void }>(ok => {
  const s = createServer((req, res) => {
    let body = ''
    req.on('data', c => { body += c }).on('end', () => {
      if (req.url!.endsWith('/esearch.fcgi')) { requests.push({ url: req.url!, body }); return res.end(JSON.stringify({ esearchresult: { idlist: /nothing/.test(body) ? [] : ['111', '222'] } })) }
      if (req.url!.endsWith('/efetch.fcgi')) { requests.push({ url: req.url!, body }); return res.end(body.includes('db=pmc') ? FULL : PAPERS) }
      requests.push({ url: req.url!, auth: req.headers.authorization, body })
      if (req.headers.authorization !== 'Bearer good-key') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"bad key"}}') }
      if (req.url!.endsWith('/models')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-large', object: 'model' }, { id: 'fake-small', object: 'model' }] })) }
      const text = reply(JSON.parse(body))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (let i = 0; i < text.length; i += 40) res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: text.slice(i, i + 40) }, finish_reason: null }] })}\n\n`)
      res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`)
      res.end()
    })
  }).listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(s.address() as { port: number }).port}/v1`, stop: () => { s.closeAllConnections(); s.close() } }))
})
