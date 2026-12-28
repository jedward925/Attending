export interface Guideline { org: string; title: string; date: string; pmid: string; url?: string; part?: boolean; concern?: { pmid: string; date: string; withdrawn: boolean } }
export interface Guidance { state: 'newer' | 'none' | 'topic' | 'date'; topic: string; since: string; list: Guideline[]; checked: number }
export const RULES = 3
export interface Condition { name: string; says: string[]; guide: string[]; yearly?: { org: string; title: string; url: string } }

const YEARLY: Record<string, { org: string; title: string; url: string }> = {
  COPD: { org: 'GOLD', title: 'GOLD updates its COPD report every year', url: 'https://goldcopd.org/' },
  asthma: { org: 'GINA', title: 'GINA updates its asthma report every year', url: 'https://ginasthma.org/' },
  diabetes: { org: 'ADA', title: 'The ADA updates its Standards of Care in Diabetes every year', url: 'https://professional.diabetes.org/standards-of-care' },
}
const TABLE = `acute coronary syndrome|NSTEMI|STEMI|myocardial infarction|unstable angina > acute coronary syndrome|myocardial infarction
chronic coronary disease|stable angina|stable coronary disease|chronic coronary syndrome > chronic coronary disease|chronic coronary syndrome
heart failure|cardiomyopathy with reduced ejection fraction > heart failure
atrial fibrillation|left atrial appendage > atrial fibrillation
aortic stenosis|mitral regurgitation|valvular heart disease > valvular heart disease
aortic dissection|aortic aneurysm|aortic disease > aortic disease|aortic dissection|aortic aneurysm|peripheral arterial and aortic disease
hypertension|hypertensive emergency|high blood pressure > high blood pressure|elevated blood pressure|hypertension
pulmonary hypertension
myocarditis|pericarditis > myocarditis|pericarditis|pericardial disease
endocarditis|infective endocarditis > endocarditis
hypertrophic cardiomyopathy
cardiac amyloidosis|transthyretin amyloidosis > cardiac amyloidosis
ventricular arrhythmia|ventricular tachycardia > ventricular arrhythmia|ventricular arrhythmias and the prevention of sudden cardiac death
bradycardia|heart block|atrioventricular block > bradycardia
syncope
peripheral artery disease|peripheral arterial disease > peripheral artery disease|peripheral arterial disease|peripheral arterial and aortic disease
dyslipidemia|hypercholesterolemia|blood cholesterol > dyslipidemia|dyslipidaemia|blood cholesterol
pulmonary embolism|venous thromboembolism > pulmonary embolism|venous thromboembolism|venous thromboembolic disease|deep vein thrombosis and pulmonary embolism|antithrombotic therapy for VTE|VTE
deep vein thrombosis|deep venous thrombosis > deep vein thrombosis|venous thromboembolism|venous thromboembolic disease|deep vein thrombosis and pulmonary embolism|antithrombotic therapy for VTE|VTE
COPD|chronic obstructive pulmonary disease
asthma
community-acquired pneumonia
hospital-acquired pneumonia|ventilator-associated pneumonia
acute respiratory distress syndrome|ARDS
interstitial lung disease|pulmonary fibrosis > interstitial lung disease|pulmonary fibrosis
sarcoidosis
pleural effusion|pleural disease|pneumothorax > pleural disease|pneumothorax|pleural effusion
sleep apnea
upper gastrointestinal bleeding|peptic ulcer|ulcer bleeding > upper gastrointestinal bleeding|ulcer bleeding|peptic ulcer
helicobacter pylori
gastroesophageal reflux|GERD
acute pancreatitis
chronic pancreatitis
Clostridioides difficile|clostridium difficile
cirrhosis|portal hypertension > cirrhosis|portal hypertension
hepatic encephalopathy
ascites|hepatorenal syndrome|spontaneous bacterial peritonitis > ascites|hepatorenal syndrome|spontaneous bacterial peritonitis
alcohol-associated hepatitis|alcoholic hepatitis > alcohol-associated liver disease|alcoholic hepatitis
hepatitis B
hepatitis C
steatotic liver disease|fatty liver disease|steatohepatitis > steatotic liver disease|fatty liver disease|metabolic dysfunction-associated steatotic liver disease|nonalcoholic fatty liver disease
ulcerative colitis
Crohn disease|Crohn's disease
celiac disease|coeliac disease
eosinophilic esophagitis
diverticulitis
acute kidney injury
chronic kidney disease
glomerulonephritis|glomerular disease|nephrotic syndrome > glomerulonephritis|glomerular disease|nephrotic syndrome
IgA nephropathy > IgA nephropathy|immunoglobulin A nephropathy
lupus nephritis
kidney stones|nephrolithiasis|urolithiasis > kidney stones|nephrolithiasis|urolithiasis
hyponatremia|hyponatraemia
hyperkalemia|hyperkalaemia
diabetic ketoacidosis|hyperglycemic crises > diabetic ketoacidosis|hyperglycemic crises
diabetes|type 2 diabetes|type 1 diabetes > diabetes
hypothyroidism|myxedema coma > hypothyroidism
hyperthyroidism|thyroid storm|thyrotoxicosis|graves disease > hyperthyroidism|thyrotoxicosis
thyroid nodule|thyroid cancer > thyroid nodule|thyroid cancer
adrenal insufficiency|adrenal crisis
primary aldosteronism
primary hyperparathyroidism
Cushing syndrome|Cushing's syndrome
osteoporosis > osteoporosis|low bone mass to prevent fractures
obesity
iron deficiency
sickle cell disease
immune thrombocytopenia
heparin-induced thrombocytopenia
thrombotic thrombocytopenic purpura
febrile neutropenia|neutropenic fever > febrile neutropenia|fever and neutropenia
hemophagocytic lymphohistiocytosis
antiphospholipid syndrome
sepsis|septic shock
bacterial meningitis
cellulitis|skin and soft tissue infection|necrotizing fasciitis > skin and soft tissue infection|cellulitis
urinary tract infection|pyelonephritis > urinary tract infection|pyelonephritis
osteomyelitis
prosthetic joint infection|periprosthetic joint infection
tuberculosis
HIV|antiretroviral > HIV|antiretroviral
cytomegalovirus|CMV
candidiasis|candidemia
influenza
Lyme disease
rheumatoid arthritis
psoriatic arthritis
axial spondyloarthritis|ankylosing spondylitis
gout
osteoarthritis
systemic lupus erythematosus|lupus > systemic lupus erythematosus
Sjogren's syndrome|Sjögren disease|Sjogren disease > Sjogren's syndrome|Sjögren disease|Sjogren disease
ANCA-associated vasculitis|granulomatosis with polyangiitis > ANCA-associated vasculitis|antineutrophil cytoplasmic antibody-associated vasculitis
giant cell arteritis
polymyalgia rheumatica
systemic sclerosis
inflammatory myopathy|inflammatory myopathies|dermatomyositis > inflammatory myopathy|dermatomyositis
ischemic stroke|acute stroke > ischemic stroke
transient ischemic attack
subarachnoid hemorrhage|subarachnoid haemorrhage
intracerebral hemorrhage
status epilepticus
Guillain-Barre syndrome
myasthenia gravis
migraine
multiple sclerosis
delirium
atopic dermatitis
psoriasis
Stevens-Johnson syndrome
alcohol withdrawal
opioid use disorder
major depressive disorder
preeclampsia
anaphylaxis
lung cancer screening|screening for lung cancer
colorectal cancer screening|screening for colorectal cancer`

const tokens = (t: string) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]s\b/g, '').replace(/ae/g, 'e').split(/[^a-z0-9]+/).filter(Boolean).map(w => w.length > 3 ? w.replace(/ies$/, 'y').replace(/(?<![siu])s$/, '') : w)
const OTHER = /\b((chronic thromboembolic )?pulmonary( arterial)?|portal|intracranial|ocular|intraocular) hypertension\b|\bdiabetes insipidus\b/gi
const at = (phrase: string, whole: string, title = /^(hypertension|diabetes)$/i.test(phrase) ? whole.replace(OTHER, 'other') : whole) => ` ${tokens(title).join(' ')} `.indexOf(` ${tokens(phrase).join(' ')} `)
export const CONDITIONS: Condition[] = TABLE.split('\n').map(l => { const [says, guide] = l.split(' > ').map(x => x.split('|')); return { name: says[0], says, guide: guide ?? says, yearly: YEARLY[says[0]] } })

const hits = (text: string) => CONDITIONS.flatMap(c => c.says.map(s => ({ c, i: at(s, text), n: tokens(s).join(' ').length }))).filter(x => x.i >= 0).sort((a, b) => a.i - b.i || b.n - a.n)
export const conditionOf = (title: string, topic = ''): Condition | null => hits(title)[0]?.c ?? (topic ? hits(topic)[0]?.c ?? null : null)
export function conditionsOf(text: string, max = 3): Condition[] {
  const out: Condition[] = []
  let end = -1
  for (const h of hits(text)) if (h.i > end) { end = h.i + h.n; if (!out.includes(h.c)) out.push(h.c) }
  return out.slice(0, max)
}
export const when = (d: string) => { const [y, m, day] = d.split('-').map(Number); return m && day ? new Date(y, m - 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : String(y || '') }

const ORGS: [string, string][] = [['ACC', 'ACC|American College of Cardiology'], ['AHA', 'AHA|American Heart Association'], ['ESC', 'ESC|European Society of Cardiology'], ['WHF', 'WHF|World Heart Federation'], ['HFSA', 'HFSA|Heart Failure Society of America'], ['HRS', 'HRS|Heart Rhythm Society'], ['IDSA', 'IDSA|Infectious Diseases Society of America'], ['ATS', 'ATS|American Thoracic Society'], ['ERS', 'ERS|European Respiratory Society'], ['CHEST', 'CHEST|(?<!/)ACCP(?!/)|American College of Chest Physicians'], ['BTS', 'BTS|British Thoracic Society'], ['SCCM', 'SCCM|Society of Critical Care Medicine'], ['ESICM', 'ESICM|European Society of Intensive Care Medicine'], ['Surviving Sepsis Campaign', 'Surviving Sepsis Campaign'], ['ACG', 'ACG|American College of Gastroenterology'], ['AGA', 'AGA|American Gastroenterological Association'], ['ASGE', 'ASGE|American Society for Gastrointestinal Endoscopy'], ['IAP', 'International Association of Pancreatology'], ['AASLD', 'AASLD|American Association for the Study of Liver Diseases'], ['EASL', 'EASL|European Association for the Study of the Liver'], ['ECCO', 'ECCO'], ['ACR', 'ACR|American College of Rheumatology'], ['EULAR', 'EULAR|European Alliance of Associations for Rheumatology|European League Against Rheumatism'], ['KDIGO', 'KDIGO|Kidney Disease: Improving Global Outcomes'], ['ADA', 'ADA|American Diabetes Association'], ['Endocrine Society', 'Endocrine Society'], ['ATA', 'American Thyroid Association'], ['AACE', 'AACE|American Association of Clinical Endocrinolog(?:y|ists)'], ['ASH', 'ASH|American Society of Hematology'], ['ISTH', 'ISTH|International Society on Thrombosis and Haemostasis'], ['ASCO', 'ASCO|American Society of Clinical Oncology'], ['ESCMID', 'ESCMID|European Society of Clinical Microbiology and Infectious Diseases'], ['USPSTF', 'USPSTF|US Preventive Services Task Force'], ['ACP', 'ACP|American College of Physicians'], ['AUA', 'AUA|American Urological Association'], ['EAU', 'EAU|European Association of Urology'], ['AAN', 'AAN|American Academy of Neurology'], ['ASA', 'ASA|American Stroke Association'], ['ESO', 'ESO|European Stroke Organi[sz]ation'], ['AAD', 'AAD|American Academy of Dermatology'], ['ACOG', 'ACOG|American College of Obstetricians and Gynecologists'], ['ASAM', 'ASAM|American Society of Addiction Medicine'], ['WHO', 'WHO|World Health Organization'], ['ESE', 'ESE|European Society of Endocrinology'], ['APA', 'American Psychiatric Association'], ['IAS-USA', 'International Antiviral Society'], ['ECMM', 'ECMM'], ['BSR', 'British Society for Rheumatology'], ['NICE', 'NICE']]
const ORG = ORGS.map(([n, p]) => [n, new RegExp(`(?<![\\w])(?:${p})(?![\\w])`)] as const)
const ABOUT = /\b(correction|corrigendum|erratum|perspectives?|adherence|adherent|commentary|commandments|insights?|viewpoint|in context|implications?|editorial|reply|response to|letter|lessons|critique|apprais\w+|reapprais\w+|performance|concordan\w+|compar\w+|versus|vs|view|gaps?|review of|survey|validation|external|impact|using|applying|implement\w+|reflections?|highlights|synopsis|key points|focus on|critical|controvers\w+|uncertaint\w+|what|how|why|new in|misinformation|evidence review|systematic review|meta-analysis|summary of|supplement|translation|infographic|patient version|protocol|methodology|disparities|strengths|limitations|effects? of|associations? (of|between)|experience|adaptation|uptake|more|better|finally|era|towards?|time to|beyond|challenges?|opportunit\w+|call|need|missing|ahead|future|rethink\w*|primary care|pharmacists?|nurs\w+|eligib\w+|cohort|registry|prevalence|characteristics|patients fulfilling|utility|introduction|turning point|dissenting|opinion|caution\w*|harmoni\w+|priorit\w+|primer|interpretation|revisit\w*|learn\w*|complementary|clinicians?|practitioners?|overview|novelties|scope|pertinent|archived|pearls|a guide to|major changes|comments?|concerns?|guidelines? review|retirement|life cycle|expert witness|qualitative|aligned|guidelines and risk|novel|hellenic|korean?|japan\w*|chin(a|ese)|taiwan\w*|india\w*|brazil\w*|ital(y|ian)|french|german\w*|spanish|canadian|saudi|asian?|asia-pacific)\b|\?/i
const JOURNALS: [RegExp, string][] = [[/^Diabetes Care$/, 'ADA'], [/^J Am Acad Dermatol$/, 'AAD'], [/^Ann Allergy Asthma Immunol$/, 'AAAAI, ACAAI'], [/^J Clin Endocrinol Metab$/, 'Endocrine Society'], [/^Crit Care Med$/, 'SCCM']]
const KEY = /\bguidelines?\b|\brecommendation statement\b|\bconsensus (document|statement|report)\b|\brecommendations\b|\bpractice (guidance|parameter)\b|\bconsensus decision pathway\b/i
const PLAIN = new Set('the a an and of on for by from in with joint official clinical practice focused focus update updated revised living expert evidence based international european american british world national society societies association college academy organization task force committee working group campaign report multisociety statement scientific surviving sepsis infectious diseases thoracic respiratory heart cardiology liver chest physicians guideline guidelines management treatment diagnosis endocrinology rheumatology panel vasculitis foundation global consensus executive summary care therapy psychiatric antiviral'.split(' '))

const main = (title: string) => title.replace(/[:.,]?\s*\(?(?:supported and )?endorsed by\b.*$/i, '')
export function guidelineOf(whole: string, types: string[], journal = ''): string {
  const title = main(whole)
  if (/^Am Fam Physician/i.test(journal)) return ''
  if (types.some(t => /editorial|comment|letter|erratum|news|review|case reports|trial|observational|retracted|interview/i.test(t)) && !types.some(t => /practice guideline|^guideline$|consensus statement/i.test(t))) return ''
  if (types.some(t => /editorial|comment|letter|erratum|news|retracted/i.test(t)) || ABOUT.test(unsigned(title))) return ''
  const formal = types.some(t => /practice guideline|^guideline$|consensus statement/i.test(t)), named = ORG.filter(([, r]) => r.test(title)).map(([n]) => n)
  const house = formal ? JOURNALS.find(([j]) => j.test(journal))?.[1] : undefined, orgs = named.length ? named : house ? [house] : []
  if (!orgs.length) return ''
  const parts = title.split(/(?:[:?.]\s+)|\s[-–—]\s/).map(p => p.trim()).filter(Boolean)
  if (parts.some(p => /^(the )?(\w+ )?universal definition of [\w\s-]+(\(\d{4}\))?\.?$/i.test(p))) return orgs.join(', ')
  const open = (head: string) => { let h = head; for (const [, r] of ORG) h = h.replace(new RegExp(r.source, 'g'), ' '); return h.split(/[^\p{L}\p{N}]+/u).filter(Boolean).every(w => /^(19|20)\d\d$/.test(w) || PLAIN.has(w.toLowerCase()) || /^[A-Z][A-Za-z]*[A-Z]+[a-z]?$/.test(w)) }
  if (!named.length && parts.some(p => KEY.test(p))) return house!
  return parts.some((p, i) => { const m = p.match(KEY); return !!m && open(p.slice(0, m.index)) && (formal || i === parts.length - 1 || p.length > m.index! + m[0].length) }) ? orgs.join(', ') : ''
}

const SPECIAL = /\b(child\w*|p(a)?ediatric\w*|infants?|neonat\w*|newborn\w*|adolescen\w*|pregnan\w*|congenital|perinatal)\b/i
export const about = (c: Condition, title: string) => c.guide.some(g => at(g, title) >= 0)
const WIDE = new Set('patient person people adult prevention detection evaluation acute chronic care pharmacologic pharmacological therapy initial assessment intervention disorder disease multisociety executive summary spontaneous drug primary lower extremity testing managing treating virus infection guidance recommendation of behalf on concise second early'.split(' '))
const headline = (title: string) => main(title).split(/[:.]\s+(?:(?:an?|the) (?:updated )?(?:20\d\d )?(?:report|joint|clinical|living|scientific|policy|consensus|(?:\w+ ){0,2}guideline)|developed|the task|on behalf|report)\b/i)[0]
const unsigned = (t: string) => ORG.reduce((x, [, o]) => x.replace(new RegExp(o.source, 'g'), ' '), t)
export const gist = (title: string) => new Set(tokens(unsigned(headline(title).replace(/\S*[A-Z]{2,}(?:\/\s?[A-Z]\w+)+/g, ' ')).replace(/\([^)]*\)/g, ' ')).filter(w => !PLAIN.has(w) && !/^(19|20)\d\d$/.test(w)))
export const overlap = (a: Set<string>, b: Set<string>) => { const both = [...a].filter(w => b.has(w)).length; return both ? both / (a.size + b.size - both) : +(!a.size && !b.size) }
export const yearIn = (t: string) => t.match(/\b20\d\d\b/)?.[0] ?? ''
const months = (d: string) => +d.slice(0, 4) * 12 + (+d.slice(5, 7) || 6)
export const same = (a: Guideline, b: Guideline) => {
  const x = yearIn(a.title), y = yearIn(b.title)
  return a.org.split(', ').some(o => b.org.split(', ').includes(o)) && (!x || !y || x === y) && Math.abs(months(a.date) - months(b.date)) < 18 && overlap(gist(a.title), gist(b.title)) >= 0.8
}
export const breadth = (c: Condition, title: string) => {
  const known = new Set(c.guide.flatMap(tokens)), main = headline(title)
  const bare = unsigned(main).replace(/\b[A-Z]{2,}(\/[A-Z]{2,})+\b|\b[A-Z][A-Za-z]*[A-Z][A-Za-z]*\b/g, ' ')
  return tokens(bare).filter(w => !known.has(w) && !PLAIN.has(w) && !WIDE.has(w) && !/^\d+$/.test(w)).length
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const day = (d = '') => { const m = d.toLowerCase().match(/^(\d{4})(?:[/ -]+(\d{1,2}|[a-z]{3})[a-z]*)?(?:[/ -]+(\d{1,2}))?/); if (!m) return ''; const n = m[2] ? /^\d/.test(m[2]) ? +m[2] : MONTHS.indexOf(m[2]) + 1 : 0; return [m[1], n ? String(n).padStart(2, '0') : '', n && m[3] ? m[3].padStart(2, '0') : ''].filter(Boolean).join('-') }
export interface Summary { uid: string; title: string; source: string; pubtype: string[]; sortpubdate: string; epubdate: string; history?: { pubstatus: string; date: string }[] }
export const dated = (x: Pick<Summary, 'sortpubdate' | 'epubdate' | 'history'>) => [day(x.epubdate), day(x.sortpubdate), day(x.history?.find(h => h.pubstatus === 'entrez')?.date)].filter(Boolean).sort()[0] ?? ''
export const plainTitle = (t = '') => t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/\.$/, '').trim()
export function guidelineFrom(x: Summary): Guideline | null {
  const title = plainTitle(x.title), org = title ? guidelineOf(title, x.pubtype ?? [], x.source) : '', date = dated(x)
  if (!org || !date) return null
  const year = title.split(/:\s/)[0].match(/\b20\d\d\b/)?.[0]
  return { org, title, pmid: x.uid, date: year && year < date.slice(0, 4) && +date.slice(0, 4) - +year < 2 ? `${year}-12` : date }
}

export function newer(c: Condition, all: Guideline[], since: string, title: string, now = new Date()): Guideline[] {
  const late = (d: string) => since.length > 4 && d.length > 4 ? d.slice(0, since.length) > since.slice(0, d.length) : d.slice(0, 4) > since.slice(0, 4)
  const plain = (t: string) => tokens(t.replace(/executive summary( of)?( the)?:?/i, ' ')).filter((w, i) => i < 14 || /^20\d\d$/.test(w)).join(' '), brief = (g: Guideline) => +/executive summary/i.test(g.title)
  const special = SPECIAL.test(title), defines = (g: Guideline) => +/universal definition/i.test(g.title), size = (g: Guideline) => defines(g) ? 0 : breadth(c, g.title), each: Guideline[] = []
  for (const g of [...all].sort((a, b) => a.date.localeCompare(b.date) || brief(a) - brief(b))) if (!each.some(h => same(h, g))) each.push(g)
  const found = each.filter(g => late(g.date) && plain(g.title) !== plain(title) && about(c, g.title) && (special || !SPECIAL.test(g.title))), wide = found.filter(g => size(g) <= 1), taken = new Set<string>()
  const list = (wide.length || c.yearly ? wide : found.filter(g => size(g) <= 3))
    .sort((a, b) => defines(b) - defines(a) || Math.min(size(a), 2) - Math.min(size(b), 2) || b.date.localeCompare(a.date))
    .filter(g => { const k = defines(g) ? 'definition' : g.org.split(', ')[0]; if (taken.has(k)) return false; taken.add(k); return true }).slice(0, 3)
    .map(g => size(g) ? { ...g, part: true } : g)
  return c.yearly && since.slice(0, 4) < String(now.getFullYear()) ? [...list.slice(0, 2), { org: c.yearly.org, title: c.yearly.title, date: '', pmid: '', url: c.yearly.url }] : list
}
const phrase = (g: string) => `"${g.replace(/"/g, '').replace(/y$/, '')}${/^[A-Z]{2,5}$/.test(g) ? '' : '*'}"[ti]`
const FORMAL = `(practice guideline[pt] OR guideline[pt] OR guideline*[ti] OR "recommendation statement"[ti] OR "universal definition"[ti] OR "consensus document"[ti] OR recommendations[ti] OR "practice guidance"[ti] OR "practice parameter"[ti] OR "decision pathway"[ti] OR "consensus report"[ti]) AND (${ORGS.map(([n, p]) => p.split('|').filter(x => !/[?()[]/.test(x)).map(x => `"${x}"[ti]`).join(' OR ')).join(' OR ')} OR "universal definition"[ti] OR "Diabetes Care"[jour] OR "J Am Acad Dermatol"[jour] OR "Ann Allergy Asthma Immunol"[jour] OR "J Clin Endocrinol Metab"[jour] OR "Crit Care Med"[jour]) AND english[la]`
export const guidelineQuery = (c: Condition) => `(${c.guide.map(g => g.includes(' and ') ? `(${g.split(' and ').map(phrase).join(' AND ')})` : phrase(g)).join(' OR ')}) AND ${FORMAL} AND "last 10 years"[dp]`
export const recentQuery = (days: number) => `${FORMAL} AND "last ${days} days"[edat]`
export const SPECIAL_AGE = SPECIAL
