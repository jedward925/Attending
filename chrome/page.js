export function look() {
  const tags = {}
  for (const m of document.querySelectorAll('meta[content]')) { const k = (m.getAttribute('name') || m.getAttribute('property') || '').toLowerCase(), v = m.content.trim(); if (k && v) (tags[k] ??= []).push(v) }
  const one = (...names) => { for (const n of names) if (tags[n]) return tags[n][0]; return '' }
  const DOI = /10\.\d{4,9}\/[^\s"<>?#&]+/
  const tidy = s => (s || '').match(DOI)?.[0].replace(/[.,;)]+$/, '').replace(/\/(full|abstract|fulltext|pdf|epdf)$/i, '') ?? ''
  const here = decodeURIComponent(location.pathname)
  const ids = (tags['dc.identifier'] ?? []).find(v => DOI.test(v))
  const doi = tidy(one('citation_doi', 'publication_doi', 'prism.doi', 'bepress_citation_doi')) || tidy(ids) || tidy(here)
  const pmid = one('citation_pmid') || (location.hostname === 'pubmed.ncbi.nlm.nih.gov' && here.match(/^\/(\d+)/)?.[1]) || ''
  const isPdf = document.contentType === 'application/pdf' || /\.pdf$/i.test(here)
  const block = document.querySelector('section[role="doc-abstract"], #abstract, section.abstract, div.abstract, .abstract-content, [id^="abstract"]')
  const other = /suppl|disclos|appendix|appendices|protocol|icmje|conflicts?[-_. ]of|data[-_. ]?shar|permission|reprint|checklist|transcript|visual[-_. ]?abstract|peer[-_. ]?review|author[-_. ]?(?:form|instructions)|\bcover\b|patient[-_. ]?page/i
  const links = [one('citation_pdf_url'), ...[...document.querySelectorAll('link[type="application/pdf"]')].map(l => l.href), ...[...document.querySelectorAll('a[href]')].filter(a => !other.test(`${decodeURI(a.getAttribute('href'))} ${a.textContent}`)).map(a => a.href).filter(h => /\/doi\/(?:e?pdf|pdfdirect)\/|\/articlepdf\/|\/action\/showPdf|\/pdf\/?(?:[?#]|$)|\.pdf(?:[?#]|$)/i.test(h) && (!/\/doi\//.test(h) || !doi || decodeURIComponent(h).toLowerCase().includes(doi.toLowerCase())))]
  if (doi && (/(^|[.-])nejm[.-]/.test(location.hostname) || /\/doi\//.test(here))) links.splice(1, 0, `${location.origin}/doi/pdf/${doi}?download=true`, `${location.origin}/doi/pdf/${doi}`)
  const pdfs = [...new Set(links.filter(Boolean).map(h => { try { return new URL(h, location.href).href.replace('/doi/epdf/', '/doi/pdf/') } catch { return '' } }).filter(h => /^https?:/.test(h)))].slice(0, 4)
  return {
    isPdf, pdfs, doi, pmid, url: location.origin + location.pathname + (/__cf_|\/doi\//.test(location.href) ? '' : location.search), blocked: /^(just a moment|attention required|access denied|verify(ing)? you are|are you a robot|403|404|error|page not found)/i.test(document.title) || !!document.querySelector('#challenge-form, #challenge-running, script[src*="/cdn-cgi/challenge-platform/"][src*="orchestrate"]'), known: !!(one('citation_title', 'dc.title') || doi || pmid),
    title: one('citation_title', 'dc.title', 'og:title') || (isPdf ? '' : document.title),
    authors: (tags['citation_author'] ?? tags['dc.creator'] ?? []).slice(0, 60).join('; '),
    journal: one('citation_journal_abbrev', 'citation_journal_title', 'prism.publicationname'),
    year: one('citation_publication_date', 'citation_date', 'citation_online_date', 'dc.date', 'prism.publicationdate').match(/\d{4}/)?.[0] ?? '',
    abstract: (one('citation_abstract').replace(/<[^>]+>/g, ' ') || (isPdf ? '' : block?.innerText ?? '')).replace(/\s+/g, ' ').trim().slice(0, 12000),
  }
}

export async function grab(url, most) {
  try {
    const r = await fetch(url, { credentials: 'include' })
    if (!r.ok) return ''
    const b = await r.blob()
    if (b.size > most) return 'big'
    if (!(await b.slice(0, 1024).text()).includes('%PDF-')) return ''
    const bytes = new Uint8Array(await b.arrayBuffer()), out = []
    for (let i = 0; i < bytes.length; i += 32766) out.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 32766))))
    return out.join('')
  } catch { return '' }
}
