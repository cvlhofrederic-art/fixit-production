// Téléchargement BTP depuis la liste (downloadSavedDevis → generateDevisPdfV3) :
// délai, titre par défaut et type de client suivent les mêmes règles que
// l'aperçu du formulaire BTP (lib/devis-btp-libelles.ts).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const recu = vi.hoisted(() => ({
  entrees: [] as Array<Record<string, unknown>>,
  fiche: {} as Record<string, unknown>,
  echec: false,
  selections: [] as string[],
  // RIB du profil rendu par /api/artisan-payment-info (lib/rib-profil.ts) ; null : illisible ou aucun virement.
  rib: null as { iban: string; bic: string } | null,
  lecturesRib: 0,
  // Genre de document demandé à chaque lecture : le RIB peut être masqué sur les devis et pas sur les factures.
  genresRib: [] as string[],
}))

vi.mock('@/lib/rib-profil', () => ({
  chargerRibProfil: vi.fn(async (genre: string) => { recu.lecturesRib++; recu.genresRib.push(genre); return recu.rib }),
}))

vi.mock('@/lib/supabase', async () => {
  const { COLONNES_PROFILES_ARTISAN_PRODUCTION } = await import('../helpers/colonnes-profiles-artisan')
  const colonnesProduction = new Set(COLONNES_PROFILES_ARTISAN_PRODUCTION)
  const chaine: Record<string, unknown> = {}
  let colonnes: string[] = []
  // Comme PostgREST : seules les colonnes demandées par le select reviennent, et une colonne absente de la production
  // fait échouer tout le select (42703) : la fiche reste vide (IBAN, identité légale et assurance perdus)
  chaine.select = (liste: string) => { recu.selections.push(liste); colonnes = liste.split(',').map((c) => c.trim()); return chaine }
  chaine.eq = () => chaine
  chaine.single = async () => {
    if (recu.echec) return { data: null, error: { code: 'PGRST000', message: 'réseau' } }
    const absente = colonnes.find((c) => !colonnesProduction.has(c))
    if (absente) return { data: null, error: { code: '42703', message: `column profiles_artisan.${absente} does not exist` } }
    const fiche: Record<string, unknown> = { paiement_modes: [], categories: null, type_activite: null, logo_url: null, ...recu.fiche }
    return { data: Object.fromEntries(Object.entries(fiche).filter(([cle]) => colonnes.includes(cle))), error: null }
  }
  return { supabase: { from: () => chaine } }
})

vi.mock('@/lib/pdf/devis-pdf-v3', () => ({
  generateDevisPdfV3: vi.fn(async (entree: Record<string, unknown>) => {
    recu.entrees.push(entree)
    return { filename: 'x.pdf', pdfArrayBuffer: new ArrayBuffer(0) }
  }),
}))

const SIRET_VALIDE = '13119725300019'

function document(surcharge: Record<string, unknown> = {}) {
  return {
    docType: 'devis',
    docNumber: 'DEV-2026-030',
    docTitle: 'Ravalement',
    docDate: '2026-10-17',
    clientName: 'M. Client',
    clientType: 'particulier',
    clientSiret: '',
    isHorsEtablissement: true,
    lines: [{ id: 1, description: 'Lavage', qty: 1, unit: 'f', priceHT: 100, tvaRate: 10, totalHT: 100 }],
    ...surcharge,
  }
}

async function telecharger(doc: Record<string, unknown>, locale: 'fr' | 'pt' = 'fr') {
  const { downloadSavedDevis } = await import('@/lib/pdf/download-saved-devis')
  await downloadSavedDevis(doc as never, {
    locale, t: (k: string) => k, artisan: { id: '11111111-2222-3333-4444-555555555555' }, useBtpDesign: true,
  })
  return recu.entrees[recu.entrees.length - 1]
}

beforeEach(() => {
  recu.entrees.length = 0; recu.fiche = {}; recu.echec = false
  recu.selections.length = 0; recu.rib = null; recu.lecturesRib = 0; recu.genresRib.length = 0
})

// Constat F1 du 18/12/2026 : les moyens de paiement de la fiche ne se lisent plus avec la session du navigateur
// (migration 20261219_profiles_artisan_lecture_comptes.sql) ; le RIB d'un ancien document vient du profil, par la même
// route que le formulaire BTP, qui contrôle le droit d'un salarié sur ceux de sa société.
describe('downloadSavedDevis (BTP) — RIB d’un ancien document', () => {
  it('document sans RIB : celui du profil, jamais les moyens de paiement de la fiche', async () => {
    recu.rib = { iban: 'IBAN-EXEMPLE-PROFIL', bic: 'BIC-EXEMPLE' }
    const e = await telecharger(document())
    expect(e).toMatchObject({ iban: 'IBAN-EXEMPLE-PROFIL', bic: 'BIC-EXEMPLE' })
    expect(recu.lecturesRib).toBe(1)
    expect(recu.selections.length).toBeGreaterThan(0)
    expect(recu.selections.filter((s) => s.includes('paiement_modes'))).toEqual([])
  })

  it('document avec son RIB : gardé, aucune lecture du profil', async () => {
    recu.rib = { iban: 'IBAN-EXEMPLE-PROFIL', bic: 'BIC-EXEMPLE' }
    const e = await telecharger(document({ iban: 'IBAN-EXEMPLE-DOCUMENT', bic: 'BIC-DOCUMENT' }))
    expect(e).toMatchObject({ iban: 'IBAN-EXEMPLE-DOCUMENT', bic: 'BIC-DOCUMENT' })
    expect(recu.lecturesRib).toBe(0)
  })

  it('RIB du profil illisible (hors ligne, salarié sans droit) : PDF sans RIB, identité de la fiche gardée', async () => {
    recu.fiche = { siret: SIRET_VALIDE }
    const e = await telecharger(document())
    expect(e).toMatchObject({ iban: '', bic: '', companySiret: SIRET_VALIDE })
    expect(recu.lecturesRib).toBe(1)
  })

  it('lot d’anciens documents (téléchargement groupé, un seul contexte) : le RIB du profil est lu une fois', async () => {
    recu.rib = { iban: 'IBAN-EXEMPLE-PROFIL', bic: 'BIC-EXEMPLE' }
    const { produireFichierDocument } = await import('@/lib/pdf/download-saved-devis')
    const ctx = { locale: 'fr' as const, t: (k: string) => k, artisan: { id: '11111111-2222-3333-4444-555555555555' }, useBtpDesign: true }
    for (const numero of ['DEV-2026-030', 'DEV-2026-031', 'DEV-2026-032']) await produireFichierDocument(document({ docNumber: numero }) as never, ctx)
    expect(recu.entrees.map((e) => e.iban)).toEqual(['IBAN-EXEMPLE-PROFIL', 'IBAN-EXEMPLE-PROFIL', 'IBAN-EXEMPLE-PROFIL'])
    expect(recu.lecturesRib).toBe(1)
  })

  // 26/12/2026 : le RIB se masque séparément sur les devis et sur les factures (Mon profil).
  it('chaque document demande le RIB de son genre, même dans un lot mêlé', async () => {
    recu.rib = { iban: 'IBAN-EXEMPLE-PROFIL', bic: 'BIC-EXEMPLE' }
    const { produireFichierDocument } = await import('@/lib/pdf/download-saved-devis')
    const ctx = { locale: 'fr' as const, t: (k: string) => k, artisan: { id: '11111111-2222-3333-4444-555555555555' }, useBtpDesign: true }
    for (const docType of ['devis', 'facture', 'devis', 'facture', undefined]) await produireFichierDocument(document({ docType }) as never, ctx)
    expect(recu.genresRib).toEqual(['devis', 'facture'])
  })

  // Un avoir d'avant le 05/06/2026 porte docType « avoir » : ni devis ni facture, il suit la case des factures.
  it('ancien avoir : le RIB des factures, et les métiers de la fiche', async () => {
    recu.rib = { iban: 'IBAN-EXEMPLE-PROFIL', bic: 'BIC-EXEMPLE' }
    expect(await telecharger(document({ docType: 'avoir' }))).toMatchObject({ iban: 'IBAN-EXEMPLE-PROFIL' })
    expect(recu.genresRib).toEqual(['facture'])
  })

  it('deux téléchargements séparés (un contexte par clic) : le RIB est relu, jamais celui d’un clic précédent', async () => {
    recu.rib = { iban: 'IBAN-EXEMPLE-ANCIEN', bic: 'BIC-EXEMPLE' }
    await telecharger(document())
    recu.rib = { iban: 'IBAN-EXEMPLE-NOUVEAU', bic: 'BIC-EXEMPLE' }
    expect(await telecharger(document())).toMatchObject({ iban: 'IBAN-EXEMPLE-NOUVEAU' })
    expect(recu.lecturesRib).toBe(2)
  })
})

describe('downloadSavedDevis (BTP) — libellés alignés sur le formulaire', () => {
  it("délai en semaines ou en mois : l'unité est gardée", async () => {
    expect((await telecharger(document({ executionDelayDays: 5, executionDelayType: 'semaines' }))).executionDelay).toBe('5 semaines')
    expect((await telecharger(document({ executionDelayDays: 2, executionDelayType: 'mois' }))).executionDelay).toBe('2 mois')
    expect((await telecharger(document({ executionDelayDays: 10, executionDelayType: 'ouvres' }))).executionDelay).toBe('10 jours ouvrés')
    expect((await telecharger(document({ executionDelayDays: 3, executionDelayType: 'semaines' }), 'pt')).executionDelay).toBe('3 semanas')
  })

  it('un délai déjà rédigé (ancien format) est repris tel quel', async () => {
    const e = await telecharger(document({ executionDelay: '3 à 4 semaines', executionDelayDays: 5, executionDelayType: 'ouvres' }))
    expect(e.executionDelay).toBe('3 à 4 semaines')
  })

  it('facture sans titre : « Facture N° », en portugais « Fatura N° »', async () => {
    expect((await telecharger(document({ docType: 'facture', docNumber: 'FACT-2026-009', docTitle: '' }))).docTitle).toBe('Facture FACT-2026-009')
    expect((await telecharger(document({ docType: 'facture', docNumber: 'FT-9', docTitle: '' }), 'pt')).docTitle).toBe('Fatura FT-9')
    expect((await telecharger(document({ docTitle: '' }))).docTitle).toBe('Devis DEV-2026-030')
  })

  it('particulier avec un SIRET valide : traité en professionnel, sans rétractation hors établissement', async () => {
    const e = await telecharger(document({ clientType: 'particulier', clientSiret: SIRET_VALIDE, isHorsEtablissement: true }))
    expect(e.clientType).toBe('professionnel')
    expect(e.isHorsEtablissement).toBe(false)
  })

  it('particulier sans SIRET valide : inchangé', async () => {
    const e = await telecharger(document({ clientType: 'particulier', clientSiret: '12345678901234', isHorsEtablissement: true }))
    expect(e.clientType).toBe('particulier')
    expect(e.isHorsEtablissement).toBe(true)
    const ancien = await telecharger(document({ clientType: 'particulier', isHorsEtablissement: undefined }))
    expect(ancien.isHorsEtablissement).toBe(true)
  })

  it('ancien devis sans type de client ni rétractation enregistrée (démo) : pas de rétractation, comme avant', async () => {
    const e = await telecharger(document({ clientType: undefined, isHorsEtablissement: undefined }))
    expect(e.clientType).toBe('particulier')
    expect(e.isHorsEtablissement).toBe(false)
  })

  it('avoir sans titre : « Avoir N° »', async () => {
    const e = await telecharger(document({ docType: 'facture', factureSubType: 'avoir', docNumber: 'AV-2026-001', docTitle: '' }))
    expect(e.docTitle).toBe('Avoir AV-2026-001')
  })

  it('sans délai : chaîne vide (le PDF affiche lui-même « À convenir »)', async () => {
    expect((await telecharger(document({ executionDelayDays: 0 }))).executionDelay).toBe('')
  })

  it('identité légale vide dans le devis : reprise de la fiche société, comme le formulaire', async () => {
    recu.fiche = {
      siret: '13119725300019', company_address: '205 Chemin du Haut des Plaines 13650 Meyrargues',
      rcs_number: 'RCS Aix-en-Provence 131 197 253', share_capital: '600', tva_intra: 'FR12131197253', ape_code: '4120A',
    }
    const e = await telecharger(document())
    expect(e).toMatchObject({
      companySiret: '13119725300019', companyAddress: '205 Chemin du Haut des Plaines 13650 Meyrargues',
      companyRCS: 'RCS Aix-en-Provence 131 197 253', companyCapital: '600', tvaNumber: 'FR12131197253', companyAPE: '4120A',
    })
  })

  it('identité légale enregistrée dans le devis : prioritaire sur la fiche', async () => {
    recu.fiche = { rcs_number: 'RCS Marseille 999 999 999', share_capital: '5000' }
    const e = await telecharger(document({ companyRCS: 'RCS Aix-en-Provence 131 197 253', companyCapital: '600' }))
    expect(e).toMatchObject({ companyRCS: 'RCS Aix-en-Provence 131 197 253', companyCapital: '600' })
  })
})

// Demande de Frédéric du 20/11/2026 : orçamentos d'une société portugaise émis le 17/11 avant le correctif des formes
// portugaises, enregistrés en « Entreprise Individuelle (EI) » avec la couverture française par défaut de la fiche.
describe('downloadSavedDevis (BTP) — anciens documents d\'une société portugaise', () => {
  const ANCIEN = { companyStatus: 'Entreprise Individuelle (EI)', insuranceName: 'Seguradora Exemplo', insuranceNumber: 'RC-2026-000123' }

  it('forme portugaise de la fiche à la place de l\'EI, couverture française remplacée par le défaut portugais', async () => {
    recu.fiche = { legal_form: 'Sociedade por Quotas (Lda.)' }
    const e = await telecharger(document({ ...ANCIEN, insuranceCoverage: 'France metropolitaine' }), 'pt')
    expect(e).toMatchObject({ companyStatus: 'lda', insuranceCoverage: 'Portugal continental' })
    // Sur /fr aussi : le modèle V3 n'imprime pas son défaut « France métropolitaine »
    expect(await telecharger(document({ ...ANCIEN, insuranceCoverage: '' }))).toMatchObject({ companyStatus: 'lda', insuranceCoverage: 'Portugal continental' })
  })

  it('forme portugaise déjà enregistrée et couverture portugaise : gardées', async () => {
    recu.fiche = { legal_form: 'Sociedade por Quotas (Lda.)' }
    const e = await telecharger(document({ ...ANCIEN, companyStatus: 'Sociedade Anónima (SA)', insuranceCoverage: 'Portugal' }), 'pt')
    expect(e).toMatchObject({ companyStatus: 'sa', insuranceCoverage: 'Portugal' })
  })

  it('société française : EI et « France métropolitaine » du document gardés, comme avant', async () => {
    recu.fiche = { legal_form: 'SAS' }
    const e = await telecharger(document({ ...ANCIEN, insuranceCoverage: 'France métropolitaine' }))
    expect(e).toMatchObject({ companyStatus: 'ei', insuranceCoverage: 'France métropolitaine' })
    recu.fiche = {}
    expect(await telecharger(document({ ...ANCIEN, companyStatus: '', insuranceCoverage: undefined }))).toMatchObject({ companyStatus: 'ei', insuranceCoverage: '' })
  })

  // Demandes de Frédéric des 21 et 22/11/2026 : l'assureur et le médiateur de la fiche, comme le formulaire à
  // l'ouverture du document
  const FICHE_ASSUREE = {
    legal_form: 'Sociedade por Quotas (Lda.)', insurance_name: 'Seguradora Exemplo', insurance_number: 'RC-2026-000123',
    insurance_type: 'both', insurance_coverage: 'Portugal',
    mediator_name: 'Centro de Arbitragem Exemplo', mediator_url: 'https://arbitragem.exemplo.pt',
  }

  it('document sans assureur ni médiateur : ceux de la fiche, depuis la liste comme dans le ZIP', async () => {
    recu.fiche = FICHE_ASSUREE
    const sansAssureur = document({ companyStatus: 'Entreprise Individuelle (EI)', insuranceName: '', insuranceNumber: '', insuranceCoverage: 'France metropolitaine' })
    const attendu = {
      companyStatus: 'lda', insuranceName: 'Seguradora Exemplo', insuranceNumber: 'RC-2026-000123', insuranceType: 'both', insuranceCoverage: 'Portugal',
      mediatorName: 'Centro de Arbitragem Exemplo', mediatorUrl: 'https://arbitragem.exemplo.pt',
    }
    expect(await telecharger(sansAssureur, 'pt')).toMatchObject(attendu)
    expect(await telecharger(document({ companyStatus: 'Entreprise Individuelle (EI)' }))).toMatchObject(attendu)
    const { produireFichierDocument } = await import('@/lib/pdf/download-saved-devis')
    await produireFichierDocument(sansAssureur as never, { locale: 'pt', t: (k: string) => k, artisan: { id: 'a1' }, useBtpDesign: true })
    expect(recu.entrees.at(-1)).toMatchObject(attendu)
  })

  it('document avec son assureur : nom et numéro du document, couverture de la fiche à défaut', async () => {
    recu.fiche = { ...FICHE_ASSUREE, insurance_name: 'Outra Seguradora', insurance_number: 'AP-0000-0001' }
    const e = await telecharger(document({ ...ANCIEN, insuranceCoverage: 'France metropolitaine' }), 'pt')
    expect(e).toMatchObject({ insuranceName: 'Seguradora Exemplo', insuranceNumber: 'RC-2026-000123', insuranceCoverage: 'Portugal' })
    expect(await telecharger(document({ ...ANCIEN, mediatorName: 'Outro Centro' }), 'pt')).toMatchObject({ mediatorName: 'Outro Centro', mediatorUrl: '' })
    // Médiateur de la fiche sans adresse : jamais l'adresse restée seule dans le document
    recu.fiche = { ...FICHE_ASSUREE, mediator_url: null }
    expect(await telecharger(document({ ...ANCIEN, mediatorName: '', mediatorUrl: 'https://doc.exemplo.test' }), 'pt'))
      .toMatchObject({ mediatorName: 'Centro de Arbitragem Exemplo', mediatorUrl: '' })
  })

  it('société française : jamais l\'assureur ni le médiateur de la fiche, le document tel qu\'enregistré', async () => {
    recu.fiche = { ...FICHE_ASSUREE, legal_form: 'SAS', insurance_type: 'decennale', insurance_coverage: 'France métropolitaine' }
    expect(await telecharger(document({ companyStatus: 'SAS' }))).toMatchObject({
      insuranceName: '', insuranceNumber: '', insuranceType: 'rc_pro', insuranceCoverage: '', mediatorName: '', mediatorUrl: '',
    })
  })
})

// Constat du 27/11/2026 : facture d'acompte AC-2026-030 de SUD TRAVAUX (société française) téléchargée depuis /pt →
// « FATURA DE ADIANTAMENTO », « EMITENTE », « Sociedade Anónima » pour une SAS, DL 62/2013. Le PDF suit la langue de
// la fiche relue au téléchargement (lib/btp/langue-documents.ts), avec les libellés de cette langue.
describe('downloadSavedDevis (BTP) — langue de la société, pas de l\'écran', () => {
  const ACOMPTE = { docType: 'facture', docNumber: 'AC-2026-030', docTitle: '', factureSubType: 'acompte', clientType: 'professionnel' }
  const libelles = (e: Record<string, unknown>) => ({
    locale: e.locale,
    taxe: (e.localeFormats as { taxLabel: string }).taxLabel,
    designation: (e.t as (k: string) => string)('devis.designation'),
    forme: (e.t as (k: string) => string)('devis.statusLabels.sas'),
    titre: e.docTitle,
  })

  it('société française téléchargée depuis /pt : PDF français, « SAS » et non « Sociedade Anónima »', async () => {
    recu.fiche = { language: 'fr', legal_form: 'SAS' }
    expect(libelles(await telecharger(document(ACOMPTE), 'pt'))).toEqual({
      locale: 'fr', taxe: 'TVA', designation: 'Désignation', forme: 'SAS', titre: 'Facture AC-2026-030',
    })
  })

  it('fiche sans langue (null) : société française, comme la série de numérotation du serveur', async () => {
    recu.fiche = { language: null }
    expect(libelles(await telecharger(document(ACOMPTE), 'pt')).locale).toBe('fr')
  })

  it('société portugaise téléchargée depuis /fr : PDF portugais', async () => {
    recu.fiche = { language: 'pt' }
    expect(libelles(await telecharger(document({ ...ACOMPTE, docNumber: 'FA-2026-004' }), 'fr'))).toMatchObject({
      locale: 'pt', taxe: 'IVA', designation: 'Designação', titre: 'Fatura FA-2026-004',
    })
  })

  it('même langue que l\'écran, ou fiche illisible : traductions de l\'écran, comme avant', async () => {
    recu.fiche = { language: 'pt' }
    expect(libelles(await telecharger(document(ACOMPTE), 'pt'))).toMatchObject({ locale: 'pt', designation: 'devis.designation' })
    recu.echec = true
    expect(libelles(await telecharger(document(ACOMPTE), 'pt'))).toMatchObject({ locale: 'pt', designation: 'devis.designation' })
  })
})
