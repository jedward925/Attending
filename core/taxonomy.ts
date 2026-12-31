import type { ItemKind, Section } from './types.ts'

export interface Category { id: string; name: string; words: string }

export const SYSTEMS: Category[] = [
  { id: 'cardiovascular', name: 'Cardiovascular', words: 'heart heart-failure jvp gallop s3 orthopnea congestive diuretic diuretics cardiac myocardial infarction stemi nstemi angina coronary atrial ventricular fibrillation flutter tachycardia bradycardia arrhythmia pacemaker ecg ekg murmur aortic mitral tricuspid stenosis regurgitation endocarditis pericarditis tamponade hypertension hypotension shock vascular aneurysm dissection troponin ejection qrs st-elevation cardiomyopathy beta-blocker statin vasculitis inferior-mi mi dvt claudication walking-distance triage-pulse vasopressor lv rv cardiogenic syncope' },
  { id: 'respiratory', name: 'Respiratory', words: 'lung pulmonary asthma copd pneumonia ards ventilator intubated intubation oxygen hypoxemia hypoxia dyspnea pleural effusion pneumothorax bronchiectasis bronchitis spirometry fev1 embolism sarcoidosis sleep-apnea cough wheeze respiratory airway fibrosis-lung ild peep hemoptysis tuberculosis trachea' },
  { id: 'gastrointestinal', name: 'Gastrointestinal and liver', words: 'liver hepatic hepatitis cirrhosis ascites gi gastrointestinal bowel colon colitis crohn crohns ulcerative esophageal esophagus esophagitis gastric gastritis stomach duodenal peptic ulcer pancreatitis pancreas pancreatic biliary cholangitis cholecystitis gallbladder diarrhea constipation varices variceal melena hematochezia celiac diverticulitis bilirubin jaundice fib-4 h-pylori appendicitis nausea vomiting hepatorenal' },
  { id: 'renal', name: 'Renal and urinary', words: 'kidney renal nephritic nephrotic glomerulonephritis aki ckd dialysis creatinine gfr proteinuria hematuria hyponatremia hypernatremia hyperkalemia hypokalemia acidosis alkalosis electrolyte urinary bladder ureter nephrolithiasis stones urine urinalysis fena anion-gap hagma siadh tubular nephropathy uti cystitis pyelonephritis prostate prostatitis' },
  { id: 'endocrine', name: 'Endocrine and metabolic', words: 'diabetes diabetic insulin dka hhs glucose hypoglycemia hyperglycemia a1c thyroid hypothyroidism hyperthyroidism graves grave ophthalmopathy dexamethasone acth hashimoto tsh adrenal cortisol cushing addison aldosterone aldosteronism pheochromocytoma pituitary prolactin acromegaly parathyroid calcium hypercalcemia hypocalcemia osteoporosis lipid obesity metformin sglt2 glp-1 metabolic vitamin' },
  { id: 'hematologic', name: 'Blood and lymphatic', words: 'anemia hemoglobin iron ferritin b12 folate thrombocytopenia platelet platelets hemophilia coagulation anticoagulation warfarin heparin dic apixaban rivaroxaban doac hlh cytopenia cytopenias myeloproliferative ttp hus itp leukemia lymphoma myeloma myelodysplastic polycythemia thrombocythemia neutropenia sickle thalassemia hemolysis hemolytic transfusion bleeding clotting thrombosis thrombophilia lymph spleen marrow von-willebrand' },
  { id: 'immune', name: 'Immune and infectious', words: 'infection infectious sepsis septic bacteremia hiv cd4 alpha-gal ige hlh neutropenic pjp antifungal antifungals c-diff antibiotic antibiotics antimicrobial vancomycin fungal candida aspergillus histoplasma virus viral influenza covid typhus rickettsial rickketsial lyme malaria syphilis gonorrhea chlamydia mrsa pseudomonas staphylococcus streptococcus cellulitis fever parasite tick allergy anaphylaxis immunodeficiency immune autoimmune herpes cmv meningococcal bacteria organism vaccine' },
  { id: 'musculoskeletal', name: 'Musculoskeletal', words: 'arthritis rheumatoid gout pseudogout joint osteoarthritis lupus sle scleroderma sclerodermal sjogren myositis dermatomyositis polymyalgia fibromyalgia ankylosing spondylitis spondyloarthritis bone fracture osteomyelitis muscle tendon rhabdomyolysis back-pain anca polyangiitis granulomatosis connective-tissue' },
  { id: 'nervous', name: 'Nervous', words: 'stroke tia seizure epilepsy brain neurologic neuropathy meningitis encephalitis headache migraine parkinson parkinsons dementia alzheimer delirium multiple-sclerosis myasthenia guillain-barre spinal cord nerve cerebellar cerebral saccades subarachnoid subdural vertigo ataxia encephalopathy csf coma reflex tremor nystagmus huntington optic ophthalmoplegia intracranial neuroinvasive west-nile vision-loss lumbar-puncture' },
  { id: 'integumentary', name: 'Skin', words: 'skin rash dermatitis eczema psoriasis melanoma basal-cell squamous-cell urticaria pemphigus pemphigoid erythema pressure-ulcer burn acne rosacea dermatology sjs dress' },
  { id: 'reproductive', name: 'Reproductive', words: 'pregnancy pregnant ovarian ovary uterine cervical cervix breast menopause menstrual menstruation contraception testicular testosterone erectile pcos preeclampsia endometriosis vaginal vaginitis postpartum gestational' },
  { id: 'psychiatric', name: 'Mental health', words: 'depression depressive anxiety bipolar-disorder mania schizophrenia psychosis suicide ssri alcohol withdrawal opioid substance addiction ptsd insomnia lithium antipsychotic neuroleptic serotonin-syndrome panic' },
  { id: 'multisystem', name: 'Multisystem', words: 'multiorgan critical-care icu bundle fast-hugs supportive-care preventive screening statistics biostatistics ethics palliative geriatric perioperative toxicology overdose poisoning' },
]

export const SPECIALTIES: Category[] = [
  { id: 'cardiology', name: 'Cardiology', words: SYSTEMS[0].words },
  { id: 'pulmonary-critical-care', name: 'Pulmonary and critical care', words: SYSTEMS[1].words + ' icu critical-care supportive-care bundle fast-hugs pressors norepinephrine sedation septic shock' },
  { id: 'gastroenterology', name: 'Gastroenterology and hepatology', words: SYSTEMS[2].words },
  { id: 'nephrology', name: 'Nephrology', words: 'kidney renal nephritic nephrotic glomerulonephritis aki ckd dialysis creatinine gfr proteinuria hyponatremia hypernatremia hyperkalemia hypokalemia acidosis alkalosis electrolyte nephrolithiasis urinalysis fena anion-gap hagma siadh tubular nephropathy' },
  { id: 'endocrinology', name: 'Endocrinology', words: SYSTEMS[4].words },
  { id: 'hematology', name: 'Hematology', words: 'anemia hemoglobin iron ferritin b12 folate thrombocytopenia platelet platelets hemophilia coagulation warfarin heparin dic apixaban rivaroxaban doac hlh cytopenia cytopenias myeloproliferative ttp hus itp polycythemia neutropenia sickle thalassemia hemolysis hemolytic transfusion thrombosis thrombophilia von-willebrand' },
  { id: 'oncology', name: 'Oncology', words: 'cancer carcinoma tumor metastatic metastasis metastases chemotherapy lymphoma leukemia myeloma melanoma sarcoma malignancy malignant neoplasm paraneoplastic immunotherapy adenocarcinoma' },
  { id: 'infectious-disease', name: 'Infectious disease', words: SYSTEMS[6].words + ' pneumonia tuberculosis endocarditis osteomyelitis meningitis uti pyelonephritis' },
  { id: 'rheumatology', name: 'Rheumatology', words: SYSTEMS[7].words + ' vasculitis sarcoidosis' },
  { id: 'neurology', name: 'Neurology', words: SYSTEMS[8].words },
  { id: 'dermatology', name: 'Dermatology', words: SYSTEMS[9].words },
  { id: 'allergy-immunology', name: 'Allergy and immunology', words: 'allergy allergic anaphylaxis urticaria angioedema immunodeficiency hypersensitivity' },
  { id: 'womens-health', name: 'Obstetrics and gynecology', words: SYSTEMS[10].words },
  { id: 'psychiatry', name: 'Psychiatry', words: SYSTEMS[11].words },
  { id: 'geriatrics-palliative', name: 'Geriatrics and palliative care', words: 'geriatric elderly falls frailty polypharmacy hospice palliative delirium dementia goals-of-care' },
  { id: 'general-medicine', name: 'General medicine', words: 'screening preventive vaccine primary-care ambulatory perioperative preoperative statistics biostatistics sensitivity specificity ethics health-maintenance toxicology overdose poisoning' },
  { id: 'osteopathic', name: 'Osteopathic principles', words: 'osteopathic omt omm viscerosomatic somatic-dysfunction chapman counterstrain hvla sacral torsion' },
]

export const systemName = (id: string) => SYSTEMS.find(s => s.id === id)?.name ?? id
export const specialtyName = (id: string) => SPECIALTIES.find(s => s.id === id)?.name ?? id

const plain = (s: string) => ' ' + s.toLowerCase().replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/[^a-z0-9]+/g, ' ') + ' '

function rank(text: string, title: string, cats: Category[]) {
  const t = plain(text), h = plain(title)
  const has = (s: string, w: string) => s.includes(` ${w} `) || (w.length > 5 && s.includes(` ${w}s `))
  return cats.map(c => ({ id: c.id, n: [...new Set(c.words.split(' ').map(w => w.replace(/-/g, ' ')))].reduce((n, w) => n + (has(h, w) ? 3 : has(t, w) ? 1 : 0), 0) }))
    .filter(c => c.n).sort((a, b) => b.n - a.n)
}

export function suggest(text: string, title = ''): { systems: string[]; specialty: string } {
  const s = rank(text, title, SYSTEMS)
  const p = rank(text, title, SPECIALTIES)
  return { systems: s.filter(x => x.n === s[0].n || (x.n >= 2 && x.n >= s[0].n / 2)).slice(0, 2).map(x => x.id), specialty: p[0]?.id ?? '' }
}

const sec = (...labels: string[]): Section[] => labels.map(label => ({ key: label.toLowerCase().replace(/[^a-z]+/g, '-'), label, html: '' }))

export const KINDS: { id: ItemKind; name: string; plural: string; blurb: string; sections: () => Section[] }[] = [
  { id: 'note', name: 'Note', plural: 'Notes', blurb: 'Free-form notes on anything', sections: () => sec('Notes') },
  { id: 'schema', name: 'Diagnostic schema', plural: 'Schemas', blurb: 'Break a problem into a branching approach', sections: () => sec('First steps', 'Pearls and pitfalls') },
  { id: 'script', name: 'Illness script', plural: 'Illness scripts', blurb: 'The pattern of one disease', sections: () => sec('Who gets it', 'Pathophysiology', 'Time course', 'Key features', 'Workup', 'Management', 'Mimics and how to tell them apart', 'Do not miss') },
  { id: 'article', name: 'Journal article', plural: 'Articles', blurb: 'A paper, with its PDF and your appraisal', sections: () => sec('Bottom line', 'Question', 'Methods', 'Results', 'Limitations', 'How this changes what I do') },
  { id: 'case', name: 'Case', plural: 'Cases', blurb: 'A published or de-identified case', sections: () => sec('Presentation', 'Exam and data', 'Problem representation', 'Differential', 'Diagnosis and course', 'Teaching points') },
  { id: 'review', name: 'Review page', plural: 'Review pages', blurb: 'Portions of your notes, brought together', sections: () => sec('Notes') },
]
export const WEB_PARTS = ['bottom-line']
export const kindOf = (id: ItemKind) => KINDS.find(k => k.id === id)!
export const wordsOf = (sections: Section[]) => sections.find(s => s.key === 'fulltext' && s.html) ?? sections.find(s => s.key === 'abstract' && s.html)
export const withParts = (sections: Section[], parts: Record<string, string>): Section[] => [...(parts.notes && !sections.some(s => s.key === 'notes') ? [{ key: 'notes', label: 'Notes', html: parts.notes }] : []), ...sections.map(s => s.key in parts ? { ...s, html: parts[s.key] } : s)]
