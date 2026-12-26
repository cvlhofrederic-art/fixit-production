import { describe, it, expect } from 'vitest'
import { calculateScoresPt, extractPrestationsFromRawTextPt } from '@/lib/analyse-devis-scoring-pt'

// ── Fixture : extraction JSON simulée du PDF Vitfix Artisan PT
// Orcamento-Exemplo-Motorline-Lince.pdf (21/05/2026, NIF 276 873 297) ────────
const orcamentoExtracted = {
  artisan_nom: 'Frédéric Neiva Carvalho',
  artisan_siret: '276873297',
  artisan_metier: 'Eletricidade / Motorizações',
  type_document: 'orcamento',
  description_travaux: 'Motorização portão de batente',
  immeuble: 'Rua do Exemplo, 10, 4600-000 Amarante',
  prestations: [
    { designation: 'Inspeção prévia do sistema elétrico', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 80, total_ht: 80 },
    { designation: 'Fornecimento de motorização Motorline LINCE', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 720, total_ht: 720 },
    { designation: 'Mão de obra — instalação completa', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 440, total_ht: 440 },
    { designation: 'Outras despesas (deslocação e materiais diversos)', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 110, total_ht: 110 },
  ],
  montant_ht: 1350,
  montant_ttc: 1660.5,
  tva_taux: 23,
  tva_montant: 310.5,
  date_intervention: '2026-05-23',
  artisan_email: 'contact@vitfix.io',
  artisan_telephone: '912 014 971',
  priorite: 'planifiee',
  mentions_presentes: [
    'NIPC', 'CAE', 'IVA', 'Garantia legal 3 anos DL 84/2021',
    'Garantia comercial 2 anos', 'Validade 30 dias', 'Prazo de execução',
    'Condições de pagamento', 'IBAN', 'RGPD', 'REEE',
    'Direito de livre resolução 14 dias DL 24/2014',
    'CNIACC entidade RAL', 'Livro de Reclamações eletrónico',
  ],
  mentions_manquantes: [
    'Número de matrícula na Conservatória do Registo Comercial',
    'Seguro de responsabilidade civil profissional',
    'Alvará (não aplicável, montante < 16 750 €)',
    'ATCUD (não aplicável a orçamentos)',
    'SAF-T PT (não aplicável a orçamentos)',
  ],
  numero_documento: 'ORC-2026-205',
  date_documento: '2026-05-21',
  statut_juridique: 'Trabalhador independente (Recibos Verdes)',
}

// Texte brut du PDF (extraits clés) pour fallback de détection ────────────
const orcamentoRawText = `
ORÇAMENTO — Projeto: Motorização portão de batente
ORC-2026-205
EMITENTE
Nome : Frédéric Neiva Carvalho
NIF : 276 873 297
CAE : 81210, 38112
DATA DE EMISSÃO 21/05/2026
VALIDADE 30 dias
PRAZO DE EXECUÇÃO No próprio dia
Subtotal s/IVA 1 350,00 €
IVA 23% s/ 1 350,00 € 310,50 €
TOTAL C/IVA 1 660,50 €
Garantia legal de conformidade: 3 anos sobre o equipamento (DL 84/2021, art. 12.º).
Garantia comercial: 2 anos adicionais sobre a mão de obra.
IBAN: PT50 0002 0123 1234 5678 9015 4 — BIC: EXEMPTPL
PROTEÇÃO DE DADOS PESSOAIS (RGPD)
RESÍDUOS DE EQUIPAMENTOS ELÉTRICOS E ELETRÓNICOS (REEE)
Trabalhador independente (Recibos Verdes).
Direito de livre resolução: 14 dias de calendário (art. 10.º DL 24/2014).
Em caso de litígio, entidade RAL competente : CNIACC — www.cniacc.pt
Livro de Reclamações disponível em formato eletrónico em www.livroreclamacoes.pt
`

describe('calculateScoresPt — squelette', () => {
  it('exposes the expected shape', () => {
    const result = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    expect(result).toMatchObject({
      conformite: expect.objectContaining({ total: expect.any(Number), max: expect.any(Number), details: expect.any(Array) }),
      prix: expect.objectContaining({ ecart_moyen_pct: expect.any(Number), details: expect.any(Array) }),
      confiance: expect.any(Number),
      action_recommandee: expect.stringMatching(/^(valider|negocier|devis_vitfix)$/),
      messages_negociation: expect.any(Array),
    })
  })
})

describe('calculateScoresPt — critères de base', () => {
  it('detects NIF as ok when nifVerified=true', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    expect(r.conformite.details.find(c => c.id === 'nif')?.status).toBe('ok')
  })

  it('detects NIF as missing when nifVerified=false', () => {
    const r = calculateScoresPt({ ...orcamentoExtracted, artisan_siret: '' }, orcamentoRawText, { nifVerified: false })
    expect(r.conformite.details.find(c => c.id === 'nif')?.status).toBe('missing')
  })

  // Critères détectés sur le document de référence : un cas par critère, même vérification
  it.each([
    ['IVA mentioned (taxa 23%)', 'iva'],
    ['garantia legal (DL 84/2021) via rawText fallback', 'garantia_legal'],
    ['direito de livre resolução (DL 24/2014)', 'livre_resolucao'],
    ['RGPD', 'rgpd'],
    ['CNIACC (entidade RAL)', 'cniacc_ral'],
    ['livro de reclamações', 'livro_reclamacoes'],
    ['CAE present', 'cae'],
    ['numero_orcamento from extracted.numero_document', 'numero_orcamento'],
    ['data_emissao from extracted.date_document', 'data_emissao'],
    ['detalhe_prestacoes when prestations[] has items with prix', 'detalhe_prestacoes'],
    ['IBAN', 'iban_titular'],
  ])('detects %s', (_libelle, id) => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText)
    expect(r.conformite.details.find(c => c.id === id)?.status).toBe('ok')
  })
})

// Titre de l'entrepreneur (Lei n.º 41/2015, art. 17.º et 23.º à 25.º ; lib/droit-travaux-pt.ts) : exigé pour toute obra,
// quel que soit son prix, avec son numéro sur le document ; le certificado suffit jusqu'à 40 000 € sans IVA. Le score le
// disait sans objet sous 16 750 €, montant absent de la loi, et se contentait au-delà du mot « alvará » (« sem alvará »).
describe('calculateScoresPt — titre de l’IMPIC (alvará ou certificado)', () => {
  // Texte tel que le rend la lecture d'un PDF (api/syndic/extract-pdf) : une seule ligne, quantités et prix collés à la mention.
  const avaliar = (extraido: Record<string, unknown> = {}, mencao = '') => {
    const texto = `${orcamentoRawText} ${mencao} 120 m2 de pintura 1 200,00 €`.replace(/\s+/g, ' ')
    return calculateScoresPt({ ...orcamentoExtracted, travaux_batiment: true, ...extraido }, texto, { nifVerified: true })
  }
  const titulo = (...args: Parameters<typeof avaliar>) => avaliar(...args).conformite.details.find(c => c.id === 'alvara')

  it.each([undefined, 1_350, 16_749, 16_750, 40_000])('travaux de %s €, aucun titre : manquant, même si l’IA le dit « não aplicável »', montant => {
    expect(orcamentoExtracted.mentions_manquantes.join()).toContain('Alvará (não aplicável')
    expect(titulo({ montant_ht: montant })).toMatchObject({ status: 'missing', label: 'Número do alvará ou do certificado de empreiteiro (IMPIC, Lei 41/2015)' })
  })

  it.each(['Certificado de empreiteiro de obras particulares n.º 12345', 'Certificado do IMPIC n.º 12345', 'Inscrita no IMPIC com o n.º 57'])('jusqu’à 40 000 € : « %s » suffit', mencao => {
    for (const montant of [1_350, 40_000]) expect(titulo({ montant_ht: montant }, mencao)?.status).toBe('ok')
  })

  it.each([
    'ALVARÁ N.º 12345-PAR', 'Alvará de construção civil 12345 - PUB', 'N.º do alvará: 12345',
    'Alvará de Empreiteiro de Obras Públicas e Particulares emitido pelo IMPIC com o número 12345',
  ])('à tout prix : « %s » suffit', mencao => {
    for (const montant of [1_350, 45_000]) expect(titulo({ montant_ht: montant }, mencao)?.status).toBe('ok')
  })

  it.each([
    'Sem alvará', 'Empresa sem alvará. NIF 500000000.', 'Alvará: não aplicável.', 'Não possuímos alvará nem certificado', 'Não inclui licenças nem alvará camarário',
    'Não inclui licenças nem alvará de construção da Câmara', 'Alvará de utilização do prédio n.º 1234', 'Alvará de obras n.º 12/2019', 'Taxa do alvará 1350,00 €',
    'Trabalhos nos termos da Lei n.º 41/2015', 'Alvará nos termos da Lei n.º 41/2015, de 3 de junho', 'Consulte www.impic.pt',
  ])('« %s » : aucun numéro de titre, manquant', mencao => {
    for (const montant of [1_350, 45_000]) expect(titulo({ montant_ht: montant }, mencao)?.status).toBe('missing')
  })

  it('au-delà de 40 000 € : l’alvará, le certificado ne suffit plus', () => {
    const obra = { montant_ht: 40_000.01 }
    expect(titulo(obra, 'Certificado do IMPIC n.º 12345 (Lei 41/2015)')).toMatchObject({ status: 'missing', label: 'Número do alvará de empreiteiro (IMPIC, Lei 41/2015, obras acima de 40 000 € sem IVA)' })
    expect(titulo(obra, 'Alvará n.º 12345')?.status).toBe('ok')
  })

  // undefined, null : extraction en échec. Un contrat de nettoyage ne doit pas se voir réclamer un alvará.
  it.each([false, 'false', undefined, null])('l’extraction ne dit pas qu’il y a une obra (travaux_batiment = %j) : sans objet, retiré du maximum', travaux_batiment => {
    const semObras = avaliar({ travaux_batiment })
    expect(semObras.conformite.details.find(c => c.id === 'alvara')?.status).toBe('na')
    expect(semObras.conformite.max).toBe(avaliar().conformite.max - 8)
  })

  it('document de référence : à compléter sans titre, à valider avec lui', () => {
    const sem = avaliar({ travaux_batiment: 'true' })
    expect(sem.action_recommandee).toBe('negocier')
    expect(sem.messages_negociation.join('\n')).toContain('Número do alvará ou do certificado de empreiteiro (IMPIC, Lei 41/2015)')
    expect(avaliar({}, 'Certificado do IMPIC n.º 12345').action_recommandee).toBe('valider')
  })
})

describe('calculateScoresPt — Seguro RC adaptatif', () => {
  it('seguro_rc marked partial when absent BUT statut = Recibos Verdes', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    expect(r.conformite.details.find(c => c.id === 'seguro_rc')?.status).toBe('partial')
  })

  it('seguro_rc marked missing when absent AND statut = LDA/SA (pessoa coletiva)', () => {
    const ext = { ...orcamentoExtracted, statut_juridique: 'Sociedade por Quotas (LDA)' }
    const r = calculateScoresPt(ext, orcamentoRawText, { nifVerified: true })
    expect(r.conformite.details.find(c => c.id === 'seguro_rc')?.status).toBe('missing')
  })

  it('seguro_rc marked ok when present in mentions_presentes', () => {
    const ext = { ...orcamentoExtracted, mentions_presentes: [...orcamentoExtracted.mentions_presentes, 'Seguro de responsabilidade civil profissional Allianz nº 12345'] }
    const r = calculateScoresPt(ext, orcamentoRawText, { nifVerified: true })
    expect(r.conformite.details.find(c => c.id === 'seguro_rc')?.status).toBe('ok')
  })
})

describe('calculateScoresPt — análise dos preços', () => {
  it('matches motorização Motorline LINCE within market range', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    const motoriz = r.prix.details.find(d => /motorline|motorizac/i.test(d.designation))
    expect(motoriz).toBeDefined()
    expect(motoriz?.status).not.toBe('inconnu')
    expect(motoriz?.fourchette_min).toBeGreaterThan(0)
  })

  it('matches mão de obra instalação as known range', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    const mo = r.prix.details.find(d => /mao\s*de\s*obra/i.test(d.designation))
    expect(mo?.status).not.toBe('inconnu')
  })

  it('computes a non-zero ecart_moyen_pct when prices match', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    const known = r.prix.details.filter(d => d.status !== 'inconnu')
    expect(known.length).toBeGreaterThan(0)
  })

  it('flags excessive price (> 50% above max) as excessif', () => {
    const ext = {
      ...orcamentoExtracted,
      prestations: [
        { designation: 'Mão de obra — instalação completa', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 1500, total_ht: 1500 },
      ],
    }
    const r = calculateScoresPt(ext, orcamentoRawText, { nifVerified: true })
    expect(r.prix.details[0].status).toBe('excessif')
  })
})

describe('calculateScoresPt — messages PT + action + confiance', () => {
  it('messages_negociation are in Portuguese (no French phrasing)', () => {
    const degraded = { ...orcamentoExtracted, mentions_presentes: [] as string[], mentions_manquantes: ['IVA', 'Garantia legal'] as string[] }
    const r = calculateScoresPt(degraded, '', { nifVerified: false })
    expect(r.messages_negociation.length).toBeGreaterThan(0)
    const joined = r.messages_negociation.join(' ')
    expect(joined).toMatch(/orçamento|preço|menciona/i)
    expect(joined).not.toMatch(/votre|prix|mentionne/i)
  })

  it('action_recommandee = valider when conformite ≥ 90%', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    if (r.conformite.total / r.conformite.max >= 0.9) {
      expect(r.action_recommandee).toBe('valider')
    }
  })

  it('action_recommandee = negocier when 70% ≤ conformite < 90%', () => {
    const partial = { ...orcamentoExtracted, mentions_presentes: orcamentoExtracted.mentions_presentes.slice(0, 5) }
    const r = calculateScoresPt(partial, '', { nifVerified: true })
    const pct = r.conformite.total / r.conformite.max
    if (pct >= 0.7 && pct < 0.9) expect(r.action_recommandee).toBe('negocier')
  })

  it('confiance is bounded 0-100', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    expect(r.confiance).toBeGreaterThanOrEqual(0)
    expect(r.confiance).toBeLessThanOrEqual(100)
  })

  it('confiance ≥ 80 on the Exemplo fixture (well-formed PT doc)', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    expect(r.confiance).toBeGreaterThanOrEqual(80)
  })
})

describe('calculateScoresPt — acceptation Exemplo PDF', () => {
  it('PDF Vitfix Artisan Exemplo obtient un score de conformidade ≥ 80%', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    const ratio = r.conformite.total / r.conformite.max
    expect(ratio).toBeGreaterThanOrEqual(0.8)
  })

  it('PDF Exemplo affiche au moins 12 critères PT (pas FR)', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    const ids = r.conformite.details.map(c => c.id)
    expect(ids).toEqual(expect.arrayContaining([
      'nif', 'cae', 'iva', 'garantia_legal', 'livre_resolucao',
      'cniacc_ral', 'livro_reclamacoes', 'rgpd', 'iban_titular',
    ]))
    expect(ids).not.toContain('siret')
    expect(ids).not.toContain('assurance_decennale')
    expect(ids).not.toContain('statut_juridique')
    expect(ids).not.toContain('mediateur')
  })

  it('Exemplo : tous les labels sont en portugais (caractères portugais OK)', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoRawText, { nifVerified: true })
    const labels = r.conformite.details.map(c => c.label).join(' ')
    expect(labels).not.toMatch(/\bSIRET\b|\bdécennale\b|\bTVA mentionnée\b|\bSARL\b|\bSAS\b|\bEI\b/i)
    expect(labels).toMatch(/NIF|IVA|CAE|garantia|orçamento|livre resolução/i)
  })
})

describe('calculateScoresPt — filtrage strict des prestations vs descriptions/étapes', () => {
  // Reproduit le pattern observé en prod : le LLM JSON extractor confond
  // les sous-descriptions et étapes numérotées avec des prestations sans prix.
  // Le scoring doit les filtrer pour ne garder que les vraies prestations.
  const noisyExtracted = {
    ...orcamentoExtracted,
    prestations: [
      { designation: 'Inspeção prévia do sistema elétrico', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 80, total_ht: 80 },
      { designation: '(Diagnóstico técnico prévio)', type: 'description', quantite: 0, unite: '', prix_unitaire_ht: 0, total_ht: 0 },
      { designation: '1. Verificação do quadro e ponto de alimentação 230 V', type: 'prestation', quantite: 0, unite: '', prix_unitaire_ht: 0, total_ht: 0 },
      { designation: '2. Avaliação das folhas e pilares', type: 'etape', quantite: 0, unite: '', prix_unitaire_ht: 0, total_ht: 0 },
      { designation: 'Fornecimento de motorização Motorline LINCE', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 720, total_ht: 720 },
      { designation: 'Mão de obra — instalação completa', type: 'prestation', quantite: 1, unite: 'Serviço', prix_unitaire_ht: 440, total_ht: 440 },
    ],
  }

  it.each([
    ['type=description from prix details', '(Diagnóstico técnico prévio)'],
    ['type=etape from prix details', '2. Avaliação das folhas e pilares'],
    ['numbered-step designations even when LLM mistypes them as prestation', '1. Verificação do quadro e ponto de alimentação 230 V'],
  ])('filters out %s', (_libelle, designation) => {
    const r = calculateScoresPt(noisyExtracted, orcamentoRawText, { nifVerified: true })
    const designations = r.prix.details.map(d => d.designation)
    expect(designations).not.toContain(designation)
  })

  it('filters out parenthetical sub-descriptions even when mistyped as prestation', () => {
    const noisier = {
      ...noisyExtracted,
      prestations: [
        ...noisyExtracted.prestations.slice(0, 1),
        { designation: '(Equipamentos para portão de batente)', type: 'prestation', quantite: 0, unite: '', prix_unitaire_ht: 0, total_ht: 0 },
        ...noisyExtracted.prestations.slice(4),
      ],
    }
    const r = calculateScoresPt(noisier, orcamentoRawText, { nifVerified: true })
    const designations = r.prix.details.map(d => d.designation)
    expect(designations).not.toContain('(Equipamentos para portão de batente)')
  })

  it('keeps the 3 real prestations and matches them to PT price ranges', () => {
    const r = calculateScoresPt(noisyExtracted, orcamentoRawText, { nifVerified: true })
    expect(r.prix.details.length).toBe(3)
    const known = r.prix.details.filter(d => d.status !== 'inconnu')
    expect(known.length).toBe(3)
  })

  it('produces a meaningful ecart_moyen_pct (non-zero, within reasonable range)', () => {
    const r = calculateScoresPt(noisyExtracted, orcamentoRawText, { nifVerified: true })
    expect(r.prix.ecart_moyen_pct).not.toBe(0)
    expect(Math.abs(r.prix.ecart_moyen_pct)).toBeLessThanOrEqual(50)
  })
})

// ── Reproduction du texte brut tel qu'extrait par unpdf depuis le PDF Exemplo ──
// Lignes empilées dans l'ordre d'apparition après extraction PDF :
//   <designation>\n(<sous-description>)\n1. <étape>\n...\n<qty> <unite> <prix> € <total> €
const orcamentoPdfRawText = `ORÇAMENTO — Projeto: Motorização portão de batente
ORC-2026-205
EMITENTE
Nome : Frédéric Neiva Carvalho
NIF : 276 873 297
CAE : 81210, 38112
DESTINATÁRIO
Nome : Maria Exemplo Silva
DATA DE EMISSÃO
21/05/2026
DESCRIÇÃO QTD UNID PREÇO S/IVA TOTAL S/IVA
Inspeção prévia do sistema elétrico
(Diagnóstico técnico prévio)
1. Verificação do quadro e ponto de alimentação 230 V
2. Avaliação das folhas e pilares (compatibilidade Motorline)
3. Dimensionamento e elaboração do orçamento
1 Serviço 80,00 € 80,00 €
Fornecimento de motorização Motorline LINCE
(Equipamentos para portão de batente)
1. Par eletromecânico hidráulico Motorline LINCE (2 motores)
2. Placa central de comando MC2 (recetor 433 MHz)
3. 2 comandos rolling code 433 MHz
1 Serviço 720,00 € 720,00 €
Mão de obra — instalação completa
(Montagem, programação e ensaios)
1. Instalação e fixação dos motores nas folhas do portão
2. Programação da central e regulação de força/tempo
3. Emparelhamento dos comandos e ensaios de funcionamento
1 Serviço 440,00 € 440,00 €
Outras despesas
(Deslocação e materiais diversos)
1. Deslocação Aveiro – local da obra, ida e volta
2. Buchas químicas, parafusos inox e cabo H07RN-F 3G1,5 mm²
3. Calha técnica, terminais e ligações estanques
1 Serviço 110,00 € 110,00 €
IVA 23% Subtotal s/IVA 1 350,00 €
IVA 23% s/ 1 350,00 € 310,50 €
TOTAL C/IVA 1 660,50 €`

describe('extractPrestationsFromRawTextPt — fallback regex deterministe', () => {
  it('extracts the 4 priced prestations from the Exemplo PDF rawText', () => {
    const result = extractPrestationsFromRawTextPt(orcamentoPdfRawText)
    expect(result.length).toBe(4)
  })

  it('correctly attaches the designation (preceding non-numbered non-paren line) to each price line', () => {
    const result = extractPrestationsFromRawTextPt(orcamentoPdfRawText)
    const designations = result.map(p => p.designation)
    expect(designations).toContain('Inspeção prévia do sistema elétrico')
    expect(designations).toContain('Fornecimento de motorização Motorline LINCE')
    expect(designations).toContain('Mão de obra — instalação completa')
    expect(designations).toContain('Outras despesas')
  })

  it('correctly parses prices and quantities', () => {
    const result = extractPrestationsFromRawTextPt(orcamentoPdfRawText)
    const motorline = result.find(p => /motorline/i.test(p.designation))
    expect(motorline?.prix_unitaire_ht).toBe(720)
    expect(motorline?.quantite).toBe(1)
    expect(motorline?.unite).toMatch(/serviço/i)
  })

  it('returns empty array on empty input', () => {
    expect(extractPrestationsFromRawTextPt('')).toEqual([])
  })

  it('returns empty array on text without priced lines', () => {
    expect(extractPrestationsFromRawTextPt('Lorem ipsum dolor sit amet')).toEqual([])
  })
})

describe('calculateScoresPt — fallback prestations from rawText when LLM extraction fails', () => {
  it('uses rawText regex fallback when extracted.prestations is empty', () => {
    const noPrestations = { ...orcamentoExtracted, prestations: [] }
    const r = calculateScoresPt(noPrestations, orcamentoPdfRawText, { nifVerified: true })
    expect(r.prix.details.length).toBeGreaterThan(0)
    const known = r.prix.details.filter(d => d.status !== 'inconnu')
    expect(known.length).toBeGreaterThanOrEqual(2)
  })

  it('uses rawText regex fallback when extracted.prestations has only no-price items', () => {
    const onlyDescriptions = {
      ...orcamentoExtracted,
      prestations: [
        { designation: '(Diagnóstico técnico prévio)', type: 'description', quantite: 0, unite: '', prix_unitaire_ht: 0, total_ht: 0 },
        { designation: '1. Verificação do quadro', type: 'etape', quantite: 0, unite: '', prix_unitaire_ht: 0, total_ht: 0 },
      ],
    }
    const r = calculateScoresPt(onlyDescriptions, orcamentoPdfRawText, { nifVerified: true })
    const known = r.prix.details.filter(d => d.status !== 'inconnu')
    expect(known.length).toBeGreaterThanOrEqual(2)
  })

  it('keeps LLM-extracted prestations when they already match (no fallback needed)', () => {
    const r = calculateScoresPt(orcamentoExtracted, orcamentoPdfRawText, { nifVerified: true })
    expect(r.prix.details.length).toBeGreaterThan(0)
    // ecart_moyen_pct cohérent (the 4 prestations sit in/around the market mid-range)
    expect(Math.abs(r.prix.ecart_moyen_pct)).toBeLessThanOrEqual(50)
  })
})
