// La logique de l'éditeur de devis et de factures BTP, sans son affichage (hooks/dashboard/devis-btp/) : brouillon
// automatique, numéro tiré une seule fois, onglets, acompte, tables, imports. L'éditeur écrit tout seul : ces règles
// tiennent quel que soit l'écran qui l'habille.
import { StrictMode, type ReactNode } from 'react'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DevisFactureFormProps, ProductLine } from '@/lib/devis-types'

vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('@/lib/pdf/devis-pdf-v3', () => ({ generateDevisPdfV3: vi.fn() }))

import { useEditeurDevisBtp, type EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { syncDocumentSafe } from '@/lib/document-sync'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { generateDevisPdfV3 } from '@/lib/pdf/devis-pdf-v3'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'

const ID = 'art-editeur'
const ARTISAN = { id: ID, user_id: 'uid-societe', company_name: 'BATIR TEST', email: 'contact@batir.test', language: 'fr' } as DevisFactureFormProps['artisan']
const ligne = (id: number, description: string, qty: number, priceHT: number, plus: Partial<ProductLine> = {}): ProductLine =>
  ({ id, description, qty, unit: 'u', priceHT, tvaRate: 20, totalHT: Math.round(qty * priceHT * 100) / 100, ...plus })
const BROUILLON = {
  id: '6f1c2a34-0000-4000-8000-00000000f001', docType: 'facture', docNumber: '', status: 'brouillon', docTitle: 'Ravalement',
  clientName: 'SCI Test', lines: [ligne(1, 'Ravalement', 3, 33.33)], materialLines: [ligne(1, 'Enduit', 2, 19.99)], fraisLines: [],
  customTables: [{ id: 'ct1', name: 'ISOLATION', category: 'labor', lines: [ligne(7, 'Isolant', 1, 250)] }],
  remiseGlobale: { type: 'montant', valeur: 50 },
}

const lire = (cle: string) => JSON.parse(localStorage.getItem(`fixit_${cle}_${ID}`) || '[]') as Array<Record<string, unknown>>
let numerosDemandes = 0
const options = { onBack: vi.fn(), onSave: vi.fn() }

function monter(initialData?: unknown, plus: Partial<DevisFactureFormProps> = {}, strict = false) {
  const props = { artisan: ARTISAN, services: [], bookings: [], initialData, ...options, ...plus } as DevisFactureFormProps
  return renderHook(() => useEditeurDevisBtp(props), strict ? { wrapper: ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode> } : {})
}
type Vue = { result: { current: EditeurDevisBtp } }
const faire = (vue: Vue, geste: (e: EditeurDevisBtp) => unknown) => act(async () => { await geste(vue.result.current) })
const attendre = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-12-26T14:30:00.000Z') })
  localStorage.clear()
  vi.clearAllMocks()
  numerosDemandes = 0
  vi.stubGlobal('fetch', vi.fn(async (url: unknown) => {
    if (!String(url).includes('/api/doc-number')) return Response.json({})
    numerosDemandes += 1
    return Response.json({ number: `FACT-2026-${numerosDemandes}` })
  }))
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

// Un champ de chaque sujet : le contenu enregistré est une liste explicite, un champ oublié y est perdu sans un mot.
const COMPLET = {
  ...BROUILLON, docValidity: 45, executionDelayDays: 12, executionDelayType: 'calendaires', prestationDate: '2027-01-15', chantierId: 'ch1',
  factureSubType: 'situation', situationNumber: 2, situationAvancement: 40, acompteOrdre: 1, acompteTotal: 3, acomptePourcentage: 30,
  parentInvoiceNumber: 'FACT-2026-003', avoirMotif: 'Erreur de quantité', sourceDevisNumber: 'DEV-2026-001', sourceDevisId: 'd1',
  companyRCS: 'RCS Essai', companyPhone: '0400000000', companyEmail: 'devis@batir.test', tvaNumber: 'FR00', companyAPE: '4391B', companyCapital: '1 000',
  insuranceType: 'both', insuranceName: 'Assureur', insuranceNumber: 'M-1', insuranceCoverage: 'France', mediatorName: 'Médiateur', mediatorUrl: 'mediateur.test',
  clientType: 'professionnel', clientEmail: 'client@exemple.test', clientPhone: '0600000000', clientSiret: '73282932000074',
  clientFirstName: 'SCI', clientLastName: 'Test', clientStreet: '3 rue Basse', clientFloor: '2', clientApartmentNumber: '4B', clientPostalCode: '13001', clientCity: 'Marseille', clientCountry: 'France',
  interventionAddress: '3 quai du Lieu', interventionBatiment: 'B', interventionEtage: '1', interventionEspacesCommuns: 'Hall', interventionExterieur: 'Cour', ordreDeService: 'OS-7',
  linesName: 'POSE', materialLinesName: 'FOURNITURES', fraisLinesName: 'FRAIS', fraisLines: [ligne(1, 'Déplacement', 1, 30)],
  acomptesEnabled: true, acomptes: [{ id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 40, declencheur: 'À la livraison' }],
  paymentMode: 'Chèque', paymentDelay: '45 jours', penaltyRate: '4', recoveryFee: '41', escompte: '1 %', regimeTva: 'autoliquidation_btp',
  dechetsChantier: { nature: 'Bois', quantiteEstimee: '2', unite: 't', installationNom: 'Déchèterie', installationAdresse: 'Zone A', modalitesTri: 'Tri', coutGestion: '50' },
  marchePrincipalRef: 'M-9', maitreOuvrageFinal: 'Ville', notes: 'Accès cour',
}

describe('contenu enregistré', () => {
  it('document rouvert puis enregistré : aucun champ perdu ni changé', async () => {
    monter(COMPLET)
    await attendre(1500)
    expect(lire('drafts')[0]).toMatchObject(COMPLET)
  })
})

describe('brouillon automatique', () => {
  it('1,5 s après la dernière saisie, pas avant, avec le nom et l’adresse composés du client', async () => {
    const vue = monter()
    await faire(vue, (e) => { e.setClientFirstName('Léa'); e.setClientLastName('Essai'); e.setClientStreet('3 rue Basse'); e.setClientPostalCode('13001'); e.setClientCity('Marseille') })
    await attendre(1000)
    await faire(vue, (e) => e.setNotes('Accès par la cour'))
    await attendre(1499)
    expect(lire('drafts')).toEqual([])
    expect(vue.result.current.lastAutosaveAt).toBeNull()
    await attendre(1)
    expect(lire('drafts')).toHaveLength(1)
    expect(lire('drafts')[0]).toMatchObject({ clientName: 'Léa Essai', clientAddress: '3 rue Basse, 13001 Marseille', notes: 'Accès par la cour', status: 'brouillon', docNumber: '' })
    expect(vue.result.current.lastAutosaveAt).toBe(Date.now())
    expect(toast.success).not.toHaveBeenCalled()
    expect(numerosDemandes).toBe(0)
  })

  it('éditeur fermé pendant l’attente : plus rien ne s’écrit', async () => {
    const vue = monter()
    await faire(vue, (e) => e.setClientFirstName('Léa'))
    await attendre(1000)
    vue.unmount()
    await attendre(5000)
    expect(lire('drafts')).toEqual([])
    expect(syncDocumentSafe).not.toHaveBeenCalled()
  })

  it('document vide, ou déjà émis : jamais enregistré de lui-même', async () => {
    const vide = monter()
    await faire(vide, (e) => e.setNotes('Une note seule'))
    const emis = monter({ ...BROUILLON, docNumber: 'FACT-2026-007', status: 'envoye' })
    await faire(emis, (e) => e.setNotes('Retouche'))
    await attendre(5000)
    expect(localStorage).toHaveLength(0)
  })

  it('une table ajoutée, seule remplie, suffit à enregistrer', async () => {
    monter({ ...BROUILLON, clientName: '', lines: [], materialLines: [] })
    await attendre(1500)
    expect(lire('drafts')).toHaveLength(1)
  })
})

describe('validation', () => {
  it('double montage de React : un seul numéro, un seul document émis, plus de brouillon', async () => {
    localStorage.setItem(`fixit_drafts_${ID}`, JSON.stringify([BROUILLON]))
    const vue = monter(BROUILLON, {}, true)
    await faire(vue, (e) => e.saveAndSend())
    expect(numerosDemandes).toBe(1)
    expect(lire('documents').map((d) => [d.id, d.docNumber, d.status])).toEqual([[BROUILLON.id, 'FACT-2026-1', 'envoye']])
    expect(lire('drafts')).toEqual([])
    expect(options.onBack).toHaveBeenCalledTimes(1)
    // La liste reçoit le document avant que l'éditeur ne se ferme.
    expect(options.onSave.mock.invocationCallOrder.at(-1)).toBeLessThan(options.onBack.mock.invocationCallOrder[0])
  })

  it('numéro déjà tiré, enregistrement en échec : la nouvelle tentative reprend le même numéro', async () => {
    const vue = monter(BROUILLON)
    const ecrire = vi.spyOn(Storage.prototype, 'setItem')
    vi.mocked(fetch).mockImplementationOnce(async () => {
      numerosDemandes += 1
      // Le navigateur se remplit pendant la demande : le numéro est tiré, l'écriture échoue.
      ecrire.mockImplementation(() => { throw new Error('QuotaExceededError') })
      return Response.json({ number: 'FACT-2026-1' })
    })
    await faire(vue, (e) => e.saveAndSend())
    expect(lire('documents')).toEqual([])
    ecrire.mockRestore()
    await faire(vue, (e) => e.saveAndSend())
    expect(numerosDemandes).toBe(1)
    expect(lire('documents')[0].docNumber).toBe('FACT-2026-1')
  })

  it.each([
    ['sans client', (e: EditeurDevisBtp) => e.setClientName(' ')],
    ['sans ligne chiffrée', (e: EditeurDevisBtp) => { e.updateLine(1, { priceHT: 0 }); e.updateMaterialLine(1, { priceHT: 0 }) }],
    ['avoir sans facture d’origine', (e: EditeurDevisBtp) => e.handleSelectSubType('avoir')],
    ['autoliquidation pour un particulier', (e: EditeurDevisBtp) => e.setRegimeTva('autoliquidation_btp')],
  ])('%s : refusée avant tout numéro', async (_cas, geste) => {
    const vue = monter(BROUILLON)
    await faire(vue, geste)
    await faire(vue, (e) => e.saveAndSend())
    expect(toast.error).toHaveBeenCalled()
    expect(numerosDemandes).toBe(0)
    expect(lire('documents')).toEqual([])
  })

  it.each([['acompte', 'acompte'], ['avoir', 'avoir'], ['situation', 'facture']] as const)('%s : numéro demandé dans la série « %s »', async (sousType, serie) => {
    const vue = monter({ ...BROUILLON, factureSubType: sousType, parentInvoiceNumber: 'FACT-2026-007', avoirMotif: 'Erreur de quantité' })
    await faire(vue, (e) => e.saveAndSend())
    const demande = vi.mocked(fetch).mock.calls.find(([url]) => String(url).includes('/api/doc-number'))
    expect(JSON.parse(String(demande?.[1]?.body))).toEqual({ docType: serie, year: 2026 })
  })
})

describe('serveur de numéros en panne', () => {
  it.each([
    ['titulaire : la base numérote', {}, 1, 'FACT-2026-9'],
    ['salarié invité : jamais la base, qui ne lit pas son rôle', { fiche_societe_id: 'fiche-societe' }, 0, undefined],
  ])('%s', async (_cas, fiche, appels, numero) => {
    vi.mocked(fetch).mockImplementation(async (url) => Response.json({}, { status: String(url).includes('/api/doc-number') ? 500 : 200 }))
    vi.mocked(supabase.rpc).mockResolvedValue({ data: 'FACT-2026-9', error: null } as never)
    const vue = monter(BROUILLON, { artisan: { ...ARTISAN, ...fiche } as DevisFactureFormProps['artisan'] })
    await faire(vue, (e) => e.saveAndSend())
    expect(supabase.rpc).toHaveBeenCalledTimes(appels)
    expect(lire('documents')[0]?.docNumber).toBe(numero)
  })
})

describe('onglets Devis et Facture', () => {
  it('deux documents distincts : aucun ne remplace l’autre', async () => {
    const vue = monter({ ...BROUILLON, docType: 'devis', docDate: '2026-11-03' })
    await attendre(1500)
    await faire(vue, (e) => e.changerDeType('facture'))
    expect(vue.result.current.docId).not.toBe(BROUILLON.id)
    expect(vue.result.current.docDate).toBe('2026-12-26')
    await attendre(1500)
    expect(lire('drafts').map((d) => d.docType)).toEqual(['devis', 'facture'])
    await faire(vue, (e) => e.changerDeType('devis'))
    expect([vue.result.current.docId, vue.result.current.docDate]).toEqual([BROUILLON.id, '2026-11-03'])
  })

  // Un devis validé devenait une facture à son numéro : le type est figé dès qu'un numéro de série existe.
  it.each([
    ['brouillon sans numéro', { docNumber: '' }, false],
    ['brouillon au numéro provisoire', { docNumber: 'BR-2026-003' }, false],
    ['ancien brouillon qui porte déjà un numéro de série', { docNumber: 'FACT-2026-007' }, true],
    ['document émis', { docNumber: 'FACT-2026-007', status: 'envoye' }, true],
  ])('%s : l’autre onglet est ouvert ou grisé', (_cas, etat, fige) => {
    const { current } = monter({ ...BROUILLON, ...etat }).result
    expect(current.typeFige).toBe(fige)
    expect(current.ongletFige('facture')).toEqual({})
    expect(current.ongletFige('devis')).toEqual(fige ? { disabled: true, title: expect.stringContaining('son type ne change plus') } : {})
  })

  it('facture émise dont « Acompte » vide le numéro affiché : le type reste figé', async () => {
    const vue = monter({ ...BROUILLON, docNumber: 'FACT-2026-007', status: 'envoye' })
    await faire(vue, (e) => e.handleSelectSubType('acompte'))
    expect([vue.result.current.docNumber, vue.result.current.typeFige]).toEqual(['', true])
  })
})

describe('avoir', () => {
  it('prix négatif accepté dès le choix du type, refusé de nouveau en facture normale', async () => {
    const vue = monter(BROUILLON)
    const lu = () => vue.result.current.priceHtParser('-12,5')
    expect(lu()).toBe(0)
    await faire(vue, (e) => e.handleSelectSubType('avoir'))
    expect(lu()).toBe(-12.5)
    await faire(vue, (e) => e.handleSelectSubType('standard'))
    expect(lu()).toBe(0)
  })
})

describe('facture d’acompte', () => {
  it('lignes, tables et remise suivent le pourcentage depuis les montants pleins, et reviennent intactes', async () => {
    const vue = monter({ ...BROUILLON, docNumber: 'FACT-2026-007' })
    const pleins = () => [vue.result.current.lines, vue.result.current.materialLines, vue.result.current.customTables, vue.result.current.remiseGlobale]
    const avant = pleins()
    await faire(vue, (e) => e.handleSelectSubType('acompte'))
    expect(vue.result.current.acomptePourcentage).toBe(50)
    expect([vue.result.current.docNumber, vue.result.current.parentInvoiceNumber]).toEqual(['', 'FACT-2026-007'])
    expect(vue.result.current.customTables[0].lines[0].priceHT).toBe(125)
    for (const pct of [33, 7, undefined, 30]) await faire(vue, (e) => e.changerPourcentageAcompte(pct))
    expect(vue.result.current.customTables[0].lines[0].priceHT).toBe(75)
    expect(vue.result.current.materialLines[0].priceHT).toBe(6)
    expect(vue.result.current.remiseGlobale).toMatchObject({ valeur: 15 })
    await faire(vue, (e) => e.handleSelectSubType('standard'))
    expect(pleins()).toEqual(avant)
  })

  it('facture d’origine déjà renseignée : le document ouvert ne la remplace pas', async () => {
    const vue = monter({ ...BROUILLON, docNumber: 'FACT-2026-007', parentInvoiceNumber: 'FACT-2026-003' })
    await faire(vue, (e) => e.handleSelectSubType('acompte'))
    expect(vue.result.current.parentInvoiceNumber).toBe('FACT-2026-003')
  })

  it('document rouvert déjà en acompte : changer le pourcentage ne touche pas ses lignes', async () => {
    const vue = monter({ ...BROUILLON, factureSubType: 'acompte', acomptePourcentage: 30 })
    await faire(vue, (e) => e.changerPourcentageAcompte(60))
    expect(vue.result.current.acomptePourcentage).toBe(60)
    expect(vue.result.current.lines[0].priceHT).toBe(33.33)
  })
})

describe('catalogue', () => {
  it('prestation choisie : la quantité déjà saisie est gardée et comptée dans le total', async () => {
    const services = [{ id: 's1', name: 'Enduit', description: '[unit:m2]', price_ht: 40, price_ttc: 40 }] as unknown as DevisFactureFormProps['services']
    const vue = monter(BROUILLON, { services })
    await faire(vue, (e) => e.selectMotif(1, 's1'))
    expect(vue.result.current.lines[0]).toMatchObject({ description: 'Enduit', qty: 3, unit: 'm2', priceHT: 40, totalHT: 120 })
  })
})

describe('échéancier', () => {
  it('actif d’office sur un devis neuf, jamais sur une facture neuve ; un document garde le sien', () => {
    expect(monter(undefined, { initialDocType: 'devis' }).result.current.acomptesEnabled).toBe(true)
    expect(monter(undefined, { initialDocType: 'facture' }).result.current.acomptesEnabled).toBe(false)
    expect(monter({ ...BROUILLON, acomptesEnabled: true }).result.current.acomptesEnabled).toBe(true)
  })
})

describe('lignes et tables', () => {
  it('table créée au nom saisi, avec une ligne ; sa dernière ligne supprimée, elle disparaît', async () => {
    const vue = monter()
    await faire(vue, (e) => e.setNewTableModal({ open: true, cat: 'labor', catLabel: "Main d'œuvre", name: ' électricité ' }))
    await faire(vue, (e) => e.creerTable())
    const [table] = vue.result.current.customTables
    expect(table).toMatchObject({ name: 'ÉLECTRICITÉ', category: 'labor', lines: [{ id: 1, unit: 'f', tvaRate: 10 }] })
    expect(vue.result.current.newTableModal).toMatchObject({ open: false, name: '' })
    await faire(vue, (e) => e.removeCustomLine(table.id, 1))
    expect(vue.result.current.customTables).toEqual([])
  })

  it('section masquée : hors du total et de l’enregistrement, ses lignes restent à l’écran', async () => {
    const vue = monter({ ...BROUILLON, remiseGlobale: undefined })
    expect(vue.result.current.totaux.totalHT).toBe(389.97)
    await faire(vue, (e) => e.setMaterialLinesEnabled(false))
    expect(vue.result.current.totaux.totalHT).toBe(349.99)
    await attendre(1500)
    expect(lire('drafts')[0]).toMatchObject({ materialLines: [], materialLinesEnabled: false })
    expect(vue.result.current.materialLines).toHaveLength(1)
  })

  it('sections masquées : absentes du PDF, dont le total est celui de l’écran', async () => {
    const vue = monter({ ...BROUILLON, fraisLines: [ligne(1, 'Déplacement', 1, 30)] })
    await faire(vue, (e) => { e.setMaterialLinesEnabled(false); e.setFraisLinesEnabled(false) })
    await faire(vue, (e) => e.generatePdf('preview'))
    const [pdf] = vi.mocked(generateDevisPdfV3).mock.calls[0]
    expect([pdf.materialLines, pdf.fraisLines, pdf.lines.map((l) => l.description)]).toEqual([[], [], ['Ravalement', 'Isolant']])
    expect([pdf.subtotalHT, pdf.totalTTC]).toEqual([vue.result.current.totaux.totalHT, vue.result.current.totaux.totalTTC])
  })
})

describe('client', () => {
  it('repassé en particulier : son SIRET caché est vidé', async () => {
    const vue = monter({ ...BROUILLON, clientType: 'professionnel', clientSiret: '73282932000074' })
    await faire(vue, (e) => e.changerTypeClient('particulier'))
    expect([vue.result.current.clientType, vue.result.current.clientSiret]).toEqual(['particulier', ''])
  })

  it('recherche dans la base : nom, e-mail ou SIRET, sans casse, 30 clients au plus', async () => {
    const clients = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, name: `Client ${i}`, email: i === 5 ? 'Contact@Exemple.test' : undefined, siret: i === 6 ? '73282932000074' : undefined }))
    vi.mocked(fetchAuthentifie).mockResolvedValueOnce(Response.json({ clients }))
    const vue = monter()
    await faire(vue, (e) => e.openClientPicker())
    expect(vue.result.current.clientsTrouves()).toHaveLength(30)
    const chercher = async (texte: string) => { await faire(vue, (e) => e.setClientDbSearch(texte)); return vue.result.current.clientsTrouves().map((c) => c.id) }
    expect(await chercher('contact@')).toEqual(['c5'])
    expect(await chercher('732829')).toEqual(['c6'])
    expect(await chercher('client 39')).toEqual(['c39'])
  })
})

describe('client choisi dans la base', () => {
  it('ses coordonnées remplacent les précédentes, le lieu du client d’avant est vidé, les siens sont proposés', async () => {
    const vue = monter({ ...BROUILLON, interventionAddress: '3 quai du Lieu', interventionBatiment: 'B', interventionEtage: '2' })
    const lieu = { id: 'l1', label: 'Atelier', address: '8 rue de l’Atelier' }
    await faire(vue, (e) => e.setInterventionEspacesCommuns('Hall'))
    await faire(vue, (e) => e.setShowClientPicker(true))
    await faire(vue, (e) => e.selectClient({ id: 'c1', name: 'SCI Mimosa', siret: '73282932000074', mainAddress: '1 rue A, 13100 Aix', interventionAddresses: [lieu] }))
    const e = vue.result.current
    expect([e.clientName, e.clientType, e.clientSiret, e.clientStreet, e.clientPostalCode, e.clientCity])
      .toEqual(['SCI Mimosa', 'professionnel', '73282932000074', '1 rue A', '13100', 'Aix'])
    expect([e.interventionAddress, e.interventionBatiment, e.interventionEtage, e.interventionEspacesCommuns, e.interventionExterieur]).toEqual(['', '', '', '', ''])
    expect([e.selectedClientInterventionAddresses, e.showClientPicker]).toEqual([[lieu], false])
  })
})

describe('imports', () => {
  it('devis fournisseur : remplace la ligne vide, puis s’ajoute, totaux au centime', async () => {
    vi.mocked(fetch).mockImplementation(async (url) => Response.json(String(url).includes('supplier-invoice-scan')
      ? { result: { confidence: 'haute', lines: [{ name: 'Ciment', qty: 3, unit: 'sac', unitPriceHT: 7.333, tvaRate: 20 }] } }
      : {}))
    const vue = monter()
    vi.useRealTimers() // lecture du fichier par le navigateur simulé
    for (let i = 0; i < 2; i++) await faire(vue, (e) => e.handleSupplierImport(new File(['x'], 'devis.png', { type: 'image/png' })))
    expect(vue.result.current.materialLines.map((l) => [l.id, l.description, l.totalHT])).toEqual([[2, 'Ciment', 22], [3, 'Ciment', 22]])
    expect(vue.result.current.supplierScanning).toBe(false)
  })

  it('intervention : client, lieu et ligne repris ; le reste de la saisie gardé', async () => {
    const bookings = [{ id: 'b1', status: 'confirmed', client_name: 'Rosa Test', address: '7 rue du Port', services: { name: 'Carrelage' } }, { id: 'b2', status: 'pending' }]
    const vue = monter({ ...BROUILLON, notes: 'Accès cour' }, { bookings: bookings as unknown as DevisFactureFormProps['bookings'] })
    expect(vue.result.current.importableBookings.map((b) => b.id)).toEqual(['b1'])
    await faire(vue, (e) => e.importFromBooking('b1'))
    const e = vue.result.current
    expect([e.clientName, e.interventionAddress, e.notes]).toEqual(['Rosa Test', '7 rue du Port', 'Accès cour'])
    expect(e.lines.map((l) => [l.id, l.description, l.unit])).toEqual([[1, 'Ravalement', 'u'], [2, 'Carrelage', 'f']])
  })

  it('intervention sans adresse ni client : ceux déjà saisis restent', async () => {
    const bookings = [{ id: 'b1', status: 'confirmed' }] as unknown as DevisFactureFormProps['bookings']
    const vue = monter({ ...BROUILLON, interventionAddress: '3 quai du Lieu' }, { bookings })
    await faire(vue, (e) => e.importFromBooking('b1'))
    expect([vue.result.current.clientName, vue.result.current.interventionAddress]).toEqual(['SCI Test', '3 quai du Lieu'])
  })
})

describe('entreprise', () => {
  it('RCS, TVA, APE et capital absents de la fiche : repris du dernier document, brouillon compris', () => {
    const mentions = { companyRCS: 'RCS Essai', tvaNumber: 'FR00', companyAPE: '4391B', companyCapital: '1 000' }
    localStorage.setItem(`fixit_drafts_${ID}`, JSON.stringify([{ id: 'x', ...mentions }]))
    expect(monter().result.current).toMatchObject(mentions)
  })
})
