/**
 * Écran Devis du design final, argent et numéros officiels : une seule facture quoi qu'il arrive (écran quitté puis rouvert,
 * deux onglets), et des montants annoncés qui sont ceux du document émis, au centime, sur des devis difficiles. Le reste est
 * dans devis-finaux.test.tsx et devis-finaux-cas-durs.test.tsx. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/devis-envois')).supabaseDesDevis())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/factures-envois')).pdfReleve())
vi.mock('@/lib/pdf/telechargement-groupe', async () => (await import('../helpers/factures-envois')).archiveRelevee())
vi.mock('@/lib/hooks/use-btp-data', () => ({
  signalerChargementImpossible: vi.fn(), useBTPData: () => ({ items: [], loading: false, error: null, refresh: vi.fn() }),
}))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { toast } from 'sonner'
import { NON_ENREGISTRE } from '@/components/dashboard/final/commun/stockage'
import DevisFinal from '@/components/dashboard/final/devis/DevisFinal'
import { basesHtParTaux } from '@/lib/acompte-par-taux'
import { docRevenueHT } from '@/lib/stats-doc-total'
import { propre } from '../helpers/ecran-final'
import { base, ENVOYE, envois, preparerLeReleve, REFUSE, viderLaBase, type Doc } from '../helpers/devis-envois'
import { attendre, boite, cliquer, fenetre, ligneDe, ouvrir, ouvrirSur, repondre, retenue, rienNePart, saisir, seule, valider } from '../helpers/devis-finaux'

const EMETTRE = 'Émettre la facture'
const DEJA_EN_COURS = "Un document est déjà en cours d'émission. Réessayez dans un instant."
const emis = () => envois.filter(([quoi]) => quoi === 'synchro').map(([, , doc]) => doc as Doc)
const numerosTires = () => envois.filter(([, , adresse]) => adresse === '/api/doc-number')
const annonceTotale = () => propre(document.querySelector('.jn-op small')?.textContent ?? '') ?? ''
/** « 1 234,56 € HT » en nombre. */
const montantDans = (texte: string) => Number(/([\d ]+(?:,\d+)?) € HT/.exec(texte)?.[1].replaceAll(' ', '').replace(',', '.'))

beforeEach(() => { preparerLeReleve(); viderLaBase(); vi.clearAllMocks(); ecran.locale = 'fr' })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('une seule facture et un seul numéro', () => {
  it('écran quitté puis rouvert pendant l’envoi : le second essai est refusé, la première facture arrive dans la liste', async () => {
    const numero = retenue({ number: 'FACT-1' })
    repondre({ statut: 200, corps: {} }, numero.reponse)
    const { page, props, unmount } = ouvrirSur('DEV-2026-001', 'Facturer')
    valider(EMETTRE)
    await waitFor(() => expect(numerosTires()).toHaveLength(1))
    unmount()
    render(<DevisFinal {...props} />)
    cliquer('DEV-2026-001', 'Facturer')
    valider(EMETTRE)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(DEJA_EN_COURS))
    expect(boite()).not.toBeNull()
    await numero.lacher()
    await waitFor(() => expect(emis()).toHaveLength(1))
    expect(numerosTires()).toHaveLength(1)
    expect(page.liste.filter(({ docNumber }) => docNumber === 'FACT-1')).toHaveLength(1)
  })

  /** Verrou du navigateur, que jsdom n'a pas. */
  const poserLeVerrou = (request: (nom: string, options: object, faire: (verrou: object | null) => unknown) => unknown) =>
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as object, { locks: { request } }))

  it('un autre onglet est en train d’émettre : rien ne part, et c’est dit', async () => {
    poserLeVerrou(async (_nom, _options, faire) => faire(null))
    ouvrirSur('DEV-2026-001', 'Facturer')
    valider(EMETTRE)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(DEJA_EN_COURS))
    expect(envois).toEqual([])
  })

  it('verrou libre : la facture part, sous le verrou de ce compte', async () => {
    const pris: string[] = []
    poserLeVerrou(async (nom, _options, faire) => { pris.push(nom); return faire({}) })
    ouvrirSur('DEV-2026-001', 'Facturer')
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(pris).toEqual(['vitfix-emission-fiche-1'])
    expect(emis()).toHaveLength(1)
  })

  it('stockage du site bloqué : le navigateur refuse son verrou, rien ne part, et la fenêtre resert', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    poserLeVerrou(async () => { throw new DOMException('bloqué', 'SecurityError') })
    ouvrirSur('DEV-2026-001', 'Facturer')
    valider(EMETTRE)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(NON_ENREGISTRE.fr))
    expect(envois).toEqual([])
    await waitFor(() => expect(fenetre().getByRole('button', { name: EMETTRE })).toBeEnabled())
  })

  const lie = { sourceDevisNumber: 'DEV-2026-001', sourceDevisId: ENVOYE.id, docType: 'facture', status: 'envoye' }
  const TOTALE: Doc = { ...ENVOYE, ...lie, id: 'f7', docNumber: 'FACT-7', factureSubType: 'standard' }
  const ACOMPTE: Doc = { ...ENVOYE, ...lie, id: 'a7', docNumber: 'AC-7', factureSubType: 'acompte', acompteOrdre: 1, acomptePourcentage: 10, materialLines: [], lines: [{ id: 1, qty: 1, priceHT: 150, tvaRate: 20, totalHT: 150 }] }
  /** Un autre onglet enregistre dans la copie commune ; la liste de celui-ci n'en sait rien. */
  const emisDansUnAutreOnglet = (page: { stockage: () => { documents: Doc[] } }, doc: Doc) =>
    localStorage.setItem('fixit_documents_fiche-1', JSON.stringify([...page.stockage().documents, doc]))

  it.each([
    ['fr', 'Facturer', EMETTRE, 'dans une autre fenêtre (FACT-7)', /déjà été facturé \(FACT-7\)/],
    ['pt', 'Faturar', 'Emitir a fatura', 'noutra janela (FACT-7)', /já foi faturado \(FACT-7\)/],
  ] as const)('déjà facturé dans un autre onglet, %s : aucun numéro tiré, la liste le reprend et la fenêtre le dit', async (locale, facturer, emettre, message, raison) => {
    ecran.locale = locale
    const { page } = ouvrir({ suivre: true })
    emisDansUnAutreOnglet(page, TOTALE)
    cliquer('DEV-2026-001', facturer)
    valider(emettre)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(message)))
    expect(envois).toEqual([])
    expect(annonceTotale()).toMatch(raison)
    expect(page.liste.filter(({ id }) => id === 'f7')).toHaveLength(1)
  })

  it('acompte émis dans un autre onglet : le montant annoncé est corrigé avant l’envoi, puis émis tel qu’annoncé', async () => {
    const { page } = ouvrir({ suivre: true })
    emisDansUnAutreOnglet(page, ACOMPTE)
    cliquer('DEV-2026-001', 'Facturer')
    expect(montantDans(annonceTotale())).toBe(1500)
    valider(EMETTRE)
    await waitFor(() => expect(montantDans(annonceTotale())).toBe(1350))
    expect(numerosTires()).toEqual([])
    await waitFor(() => expect(fenetre().getByRole('button', { name: EMETTRE })).toBeEnabled())
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis().map(docRevenueHT)).toEqual([1350])
  })

  it('copie de ce navigateur abîmée : la facture part quand même, d’après la liste venue de la base', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    ouvrirSur('DEV-2026-001', 'Facturer')
    localStorage.setItem('fixit_documents_fiche-1', '{')
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis()).toHaveLength(1)
  })
})

describe('deux anciens devis au même numéro, sans identifiant de base', () => {
  const UN: Doc = { ...ENVOYE, id: '1700000000001' }
  const DEUX: Doc = { ...ENVOYE, id: '1700000000002', clientName: 'Autre client', materialLines: [], lines: [{ id: 1, description: 'Pose', qty: 1, unit: 'u', priceHT: 77, tvaRate: 20, totalHT: 77 }] }

  it('« Facturer » porte sur le devis cliqué, pas sur le premier', async () => {
    ouvrir({ documents: [UN, DEUX] })
    cliquer('Autre client', 'Facturer')
    expect(boite()).toHaveTextContent('Autre client')
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis()).toEqual([expect.objectContaining({ clientName: 'Autre client', sourceDevisId: DEUX.id })])
    expect(emis().map(docRevenueHT)).toEqual([77])
  })

  it('cocher l’un ne coche pas l’autre', () => {
    ouvrir({ documents: [UN, DEUX] })
    fireEvent.click(ligneDe('Autre client').getByRole('checkbox'))
    expect(ligneDe('Client Exemple').getByRole('checkbox')).not.toBeChecked()
  })
})

describe('motif de refus', () => {
  it('écran quitté avec la fenêtre ouverte (Retour du téléphone) : le devis n’est pas refusé', async () => {
    const { page, unmount } = ouvrirSur('DEV-2026-001', 'Refusé')
    saisir(/Détail/, 'trop cher')
    unmount()
    await rienNePart()
    expect(page.setSavedDocuments).not.toHaveBeenCalled()
  })

  it.each(['fr', 'pt'] as const)('%s, détail le plus long puis un motif plus long : le serveur le garde entier', async (locale) => {
    ecran.locale = locale
    const isPt = locale === 'pt'
    ouvrirSur('DEV-2026-001', isPt ? 'Recusado' : 'Refusé')
    const [motif, detail] = isPt ? [/Motivo da recusa/, /Detalhe/] : [/Motif du refus/, /Détail/]
    saisir(motif, isPt ? 'Outro' : 'Autre')
    const place = Number(fenetre().getByLabelText(detail).getAttribute('maxlength'))
    saisir(detail, 'x'.repeat(place))
    const plusLong = [...fenetre().getByLabelText(motif).querySelectorAll('option')].map(({ value }) => value).reduce((a, b) => (b.length > a.length ? b : a))
    saisir(motif, plusLong)
    valider(isPt ? 'Marcar como recusado' : 'Marquer comme refusé')
    await waitFor(() => expect(envois).toHaveLength(1))
    const { reason } = envois[0][3] as { reason: string }
    expect(reason.length).toBeLessThanOrEqual(500)
    expect(reason.endsWith('x'.repeat(place))).toBe(true)
  })

  it('copie du navigateur en retard sur la base : les motifs ne se lisent qu’une fois', async () => {
    const { props, unmount } = ouvrir({ documents: [] })
    unmount()
    const autre = { ...REFUSE, id: '7a2d3b51-9e3f-4c8b-8d22-000000000077', docNumber: 'DEV-2026-077' }
    const documents = (liste: Doc[]) => liste as unknown as typeof props.documents
    const { rerender } = render(<DevisFinal {...props} documents={documents([REFUSE])} lectureDocuments="en cours" />)
    await attendre()
    rerender(<DevisFinal {...props} documents={documents([REFUSE, autre])} lectureDocuments="faite" />)
    await attendre()
    expect(base.lectures.map(([, , numeros]) => numeros)).toEqual([['DEV-2026-003', 'DEV-2026-077']])
  })
})

const ligne = (id: number, qty: unknown, priceHT: number, tvaRate: number, plus: object = {}) =>
  ({ id, description: `Ligne ${id}`, qty, unit: 'u', priceHT, tvaRate, totalHT: Math.round(Number(qty) * priceHT * 100) / 100, ...plus })
const PARTS = [30.01, 33.33, 12.5, 24.16]
const MODELE: Doc = { ...ENVOYE, materialLines: [], prestationDate: '', acomptes: PARTS.map((pourcentage, i) => ({ ordre: i + 1, pourcentage, declencheur: `Étape ${i + 1}` })) }
const DEUX_TAUX = [ligne(1, 1, 101.01, 23), ligne(2, 3, 9.99, 6)]

/** Total hors taxes compté à la main, et taux attendus sur un acompte. */
const JEUX: ReadonlyArray<readonly [nom: string, champs: Doc, totalHT: number, taux: number[]]> = [
  ['trois taux', { lines: [ligne(1, 3, 33.33, 23), ligne(2, 7, 12.47, 13), ligne(3, 1, 0.97, 6)] }, 188.25, [23, 13, 6]],
  ['taux zéro', { lines: [ligne(1, 1, 101.01, 0), ligne(2, 1, 99.99, 23)] }, 201, [23, 0]],
  ['autoliquidation', { regimeTva: 'autoliquidation_btp', clientType: 'professionnel', clientSiret: '12345678900011', tvaNumber: 'FR12345678901', lines: DEUX_TAUX }, 130.98, [0]],
  ['franchise', { regimeTva: 'franchise_293b', tvaEnabled: false, lines: DEUX_TAUX }, 130.98, [0]],
  ['remise en pourcentage', { remiseGlobale: { type: 'pourcentage', valeur: 7.5 }, lines: DEUX_TAUX }, 121.16, [23, 6]],
  ['remise en montant, écrite en texte', { remiseGlobale: { type: 'montant', valeur: '13,37' }, lines: DEUX_TAUX }, 117.61, [23, 6]],
  ['remise sur une ligne', { lines: [ligne(1, 3, 101.01, 23, { remise: { type: 'pourcentage', valeur: 5 }, totalHT: 287.88 }), ligne(2, 3, 9.99, 6)] }, 317.85, [23, 6]],
  ['frais annexes, tableau ajouté et section masquée', {
    lines: [ligne(1, 1, 101.01, 23)], fraisAnnexes: [{ total_ht: 45.5, tvaRate: 23 }], customTables: [{ id: 't', name: 'Lot', lines: [ligne(9, 3, 7.77, 6)] }, null],
    materialLinesEnabled: false, materialLines: [ligne(8, 1, 999, 23)],
  }, 169.82, [23, 6]],
  ['lignes négatives', { lines: [ligne(1, 1, 500.55, 23), ligne(2, 1, -100.1, 23), ligne(3, 1, -20, 6), ligne(4, 1, 90, 6)] }, 470.45, [23, 6]],
  ['quantité en texte', { lines: [ligne(1, '3', 33.33, 23), ligne(2, 1, 9.99, 6)] }, 109.98, [23, 6]],
]
const tauxDe = (doc: Doc) => (doc.lines as Array<{ tvaRate: number }>).map(({ tvaRate }) => tvaRate)
const cumul = (docs: Doc[]) => docs.reduce((somme, doc) => somme + Math.round(docRevenueHT(doc) * 100), 0) / 100

describe('montants annoncés, montants émis', () => {
  it.each(JEUX)('%s : la facture totale', async (_nom, champs, totalHT) => {
    ouvrirSur('DEV-2026-001', 'Facturer', seule({ ...MODELE, ...champs }))
    expect(montantDans(annonceTotale())).toBe(totalHT)
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    const [facture] = emis()
    expect([docRevenueHT(facture), basesHtParTaux(facture).reduce((somme, { baseCents }) => somme + baseCents, 0)]).toEqual([totalHT, Math.round(totalHT * 100)])
  })

  it.each(JEUX)('%s : chaque échéance, une ligne par taux ; la dernière solde le devis', async (_nom, champs, totalHT, taux) => {
    let numero = 0
    vi.stubGlobal('fetch', async (adresse: string) => {
      if (adresse === '/api/doc-number') numero += 1
      return new Response(JSON.stringify({ number: `AC-${numero}` }), { status: 200 })
    })
    ouvrir({ ...seule({ ...MODELE, ...champs }), suivre: true })
    for (const [i, part] of PARTS.entries()) {
      cliquer('DEV-2026-001', 'Facturer')
      const choix = fenetre().getByRole('radio', { name: new RegExp(`Étape ${i + 1}`) })
      const annonce = montantDans((propre(choix.closest('.jn-ec')?.textContent ?? '') ?? '').split(`Étape ${i + 1}`)[1])
      // La même règle que la fenêtre « Acompte » de Factures ; seule la dernière échéance absorbe les arrondis.
      if (i < PARTS.length - 1) expect(annonce).toBe(Math.round(totalHT * part) / 100)
      fireEvent.click(choix)
      valider(EMETTRE)
      await waitFor(() => expect(boite()).toBeNull())
      expect([docRevenueHT(emis()[i]), tauxDe(emis()[i])]).toEqual([annonce, taux])
    }
    expect(cumul(emis())).toBe(totalHT)
    cliquer('DEV-2026-001', 'Facturer')
    expect(annonceTotale()).toContain('couvrent la totalité du devis')
  })

  const acompte = (docNumber: string, montant: number, champs: Doc = {}): Doc => ({
    ...MODELE, id: docNumber, docType: 'facture', docNumber, status: 'envoye', factureSubType: 'acompte', parentInvoiceNumber: 'DEV-2026-001', sourceDevisNumber: 'DEV-2026-001',
    acompteOrdre: 1, acomptePourcentage: 10, acomptes: [], lines: [ligne(1, 1, montant, 23)], ...champs,
  })
  const avoir = (docNumber: string, sur: string, montant: number): Doc => ({ ...acompte(docNumber, montant), factureSubType: 'avoir', parentInvoiceNumber: sur })
  it.each([
    ['émis et payé', [acompte('AC-1', 100), acompte('AC-2', 50.05, { status: 'paid', acompteOrdre: 2 })], 849.95, 'AC-1, AC-2 · 150,05 €'],
    ['annulé', [acompte('AC-1', 100, { status: 'annule' }), acompte('AC-2', 50.05)], 949.95, 'AC-2 · 50,05 €'],
    ['couvert par un avoir', [acompte('AC-1', 100), avoir('AV-1', 'AC-1', -100), acompte('AC-2', 50.05)], 949.95, 'AC-2 · 50,05 €'],
    ['réduit par un avoir', [acompte('AC-1', 100), avoir('AV-1', 'AC-1', -30.03)], 930.03, 'AC-1 · 69,97 €'],
  ])('acompte %s : ce qu’il reste à facturer, annoncé et émis', async (_nom, factures, reste, deduits) => {
    ouvrirSur('DEV-2026-001', 'Facturer', { documents: [{ ...MODELE, lines: [ligne(1, 1, 1000, 23)] }, ...factures] })
    expect(annonceTotale()).toContain(`(acomptes déjà facturés déduits : ${deduits})`)
    expect(montantDans(annonceTotale())).toBe(reste)
    valider(EMETTRE)
    await waitFor(() => expect(boite()).toBeNull())
    expect(emis().map(docRevenueHT)).toEqual([reste])
  })
})
