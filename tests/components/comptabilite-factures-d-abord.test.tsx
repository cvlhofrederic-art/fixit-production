/**
 * Comptabilité & Fiscalité (components/dashboard/ComptabiliteSection.tsx), artisan et société en Rétro : un compte qui a des
 * factures. Jusqu'au 29/12/2026, l'écran ne lisait que les rendez-vous terminés : une facture sans rendez-vous n'était ni dans
 * le chiffre d'affaires, ni dans la TVA, ni dans l'impôt.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'pt' | 'fr' }))

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-d-essai' } } }) } } }))
vi.mock('@/components/common/RobotAvatars', () => ({ LeaAvatar: () => null }))
vi.mock('@/components/dashboard/btp/DepensesParObra', () => ({ DepensesParObra: () => null }))

import ComptabiliteSection from '@/components/dashboard/ComptabiliteSection'
import { fichierDeLaTva } from '@/hooks/dashboard/useComptabilite'

type Props = ComponentProps<typeof ComptabiliteSection>
type Role = 'pro_societe' | 'artisan'
type Langue = 'fr' | 'pt'
const ROLES: Role[] = ['artisan', 'pro_societe']

const facture = (docNumber: string, docDate: string, status: string, montant: number, tvaRate: number, reste: object = {}) => ({
  id: `id-${docNumber}`, docType: 'facture', docNumber, docDate, status, clientName: `Client ${docNumber}`, docTitle: `Travaux ${docNumber}`,
  lines: [{ id: 1, description: 'Travaux', qty: 1, unit: 'f', priceHT: montant, totalHT: montant, tvaRate }], ...reste,
})
// Mai 2031 : 1 300 HT et 1 510 TTC. Année 2031 : 4 300 HT et 5 110 TTC.
const FACTURES = [
  facture('F-1', '2031-02-03', 'paid', 3000, 20),
  facture('F-2', '2031-05-06', 'paid', 1000, 20),
  facture('F-3', '2031-05-10', 'envoye', 500, 10),
  facture('AV-1', '2031-05-12', 'envoye', -200, 20, { factureSubType: 'avoir', parentInvoiceNumber: 'F-2' }),
  facture('F-0', '2030-06-01', 'paid', 700, 20),
  facture('F-9', '2031-05-08', 'cancelled', 9000, 20),
]
// Sans TVA : l'artisan en franchise, le seul que le seuil concerne.
const FRANCHISE = FACTURES.map((doc) => ({ ...doc, tvaEnabled: false }))
const ENTREPRISE_INDIVIDUELLE = { id: 'fiche-essai', legal_form: 'Auto-entrepreneur', language: 'fr', country: 'FR' }
const SANS_FACTURE = [{ ...facture('D-1', '2031-05-06', 'envoye', 800, 20), docType: 'devis' }, { ...facture('BR-1', '2031-05-06', 'brouillon', 600, 20) }]
// Terminé le même mois : s'il s'ajoutait aux factures, le même travail compterait deux fois.
const RDV = [{ id: 'r1', booking_date: '2031-05-06', status: 'completed', price_ttc: 2400, notes: 'Client: Alpha Essai | porte', services: { name: 'Pose' } }]
const DEPENSES = [
  { id: 'd1', label: 'Sacs', amount: 120, category: 'materiel', date: '2031-05-03', notes: '' },
  { id: 'd2', label: 'Gazole', amount: 1180, category: 'transport', date: '2031-01-28', notes: '' },
  { id: 'd3', label: 'Ancienne', amount: 40, category: 'autre', date: '2030-05-03', notes: '' },
]
const FICHES = {
  fr: { id: 'fiche-essai', legal_form: 'SARL', language: 'fr', country: 'FR' },
  pt: { id: 'fiche-essai', legal_form: 'Lda.', language: 'pt', country: 'PT' },
}

const reponses = vi.fn()
const appels = () => reponses.mock.calls as Array<[string, RequestInit | undefined]>
const seuils = () => appels().filter(([url]) => url === '/api/tva/check').map(([, init]) => JSON.parse(String(init?.body)))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2031, 4, 15, 10) })
  localStorage.clear()
  localStorage.setItem('fixit_expenses_fiche-essai', JSON.stringify(DEPENSES))
  Element.prototype.scrollIntoView = () => {}
  reponses.mockReset()
  reponses.mockResolvedValue({ ok: true, status: 200, json: async () => ({ response: 'ok' }) })
  vi.stubGlobal('fetch', reponses)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function ecran(role: Role, langue: Langue, documents: object[], reste: Partial<Props>) {
  const props = { bookings: RDV, artisan: FICHES[langue], services: [], orgRole: role, savedDocuments: documents, ...reste }
  return <ComptabiliteSection {...(props as unknown as Props)} />
}
async function ouvrir(role: Role, langue: Langue = 'fr', documents: object[] = FACTURES, reste: Partial<Props> = {}) {
  etat.locale = langue
  const rendu = render(ecran(role, langue, documents, reste))
  await waitFor(() => expect(appels().some(([url]) => url === '/api/tva/settings')).toBe(true))
  await act(async () => { await Promise.resolve() })
  return (suite: Partial<Props>, autres = documents) => rendu.rerender(ecran(role, langue, autres, { ...reste, ...suite }))
}
const propre = (texte: string | null | undefined) => (texte ?? '').replace(/\s+/g, ' ').trim()
const ecrit = () => propre(document.body.textContent)
const presser = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }))
const indicateurs = () => [...document.querySelectorAll('.cpta-kpi')].map((tuile) => propre(tuile.textContent))
const tuilesDeLea = () => [...document.querySelectorAll('.v22-stat')].map((tuile) => `${propre(tuile.querySelector('.v22-stat-label')?.textContent)} ${propre(tuile.querySelector('.v22-stat-val')?.textContent)}`)
/** Pose une question à Léa et rend les chiffres joints. */
async function demanderALea(envoyer: RegExp) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Bonjour' } })
  presser(envoyer)
  await waitFor(() => expect(appels().some(([url]) => url === '/api/comptable-ai')).toBe(true))
  const envoi = appels().find(([url]) => url === '/api/comptable-ai')
  await screen.findByText('ok')
  return JSON.parse(String(envoi?.[1]?.body)).financialContext
}
const lignes = () => [...document.querySelectorAll('.v5-dt tbody tr')].map((ligne) => [...ligne.querySelectorAll('td')].map((case_) => propre(case_.textContent)))

describe('un compte qui a des factures', () => {
  it.each(ROLES)('%s : le chiffre d’affaires et la TVA viennent des factures, jamais des rendez-vous en plus', async (role) => {
    await ouvrir(role)
    expect(indicateurs()).toEqual([
      "Chiffre d'affaires TTC1 510,00 €2 facture(s), 1 avoir(s)", 'CA Hors Taxes1 300,00 €TVA : 210,00 €',
      // 120 € payés : 100 € hors taxe, les 20 € de TVA se récupèrent.
      'Charges déductibles100,00 €1 dépense(s), hors TVA', 'Résultat net1 200,00 €avant impôts',
    ])
    presser('Année')
    expect(indicateurs().slice(0, 2)).toEqual(["Chiffre d'affaires TTC5 110,00 €3 facture(s), 1 avoir(s)", 'CA Hors Taxes4 300,00 €TVA : 810,00 €'])
  })

  it.each(ROLES)('%s : le journal des ventes, avec les vrais numéros ; un avoir passe au débit', async (role) => {
    await ouvrir(role)
    expect(lignes()).toEqual([
      ['12 mai', 'AV-1', 'Client AV-1 — Travaux AV-1', '240,00 €', '—', 'Avoir'],
      ['10 mai', 'F-3', 'Client F-3 — Travaux F-3', '—', '550,00 €', 'À encaisser'],
      ['6 mai', 'F-2', 'Client F-2 — Travaux F-2', '—', '1 200,00 €', 'Encaissé'],
    ])
    expect(ecrit()).not.toContain('FAC-001')
  })

  it('en portugais', async () => {
    await ouvrir('artisan', 'pt', [
      facture('FT 1', '2031-05-06', 'envoye', 1000, 23), facture('NC 1', '2031-05-07', 'envoye', -1000, 23, { factureSubType: 'avoir', parentInvoiceNumber: 'FT 1', docTitle: '' }),
    ])
    expect(indicateurs().slice(0, 2)).toEqual(['Faturação c/IVA0,00 €1 fatura(s), 1 nota(s) de crédito', 'Faturação s/IVA0,00 €IVA: 0,00 €'])
    expect(lignes().map((ligne) => ligne.slice(1))).toEqual([
      ['NC 1', 'Client NC 1 — Nota de crédito', '1230,00 €', '—', 'Nota de crédito'],
      ['FT 1', 'Client FT 1 — Travaux FT 1', '—', '1230,00 €', 'Anulado por nota de crédito'],
    ])
    fireEvent.click(screen.getAllByRole('button', { name: 'Fev' })[0])
    expect(ecrit()).toContain('Nenhuma fatura emitida neste período')
    presser('Receitas')
    expect(ecrit()).toContain('Nenhuma receita encontrada')
    presser('Mai')
    expect([...document.querySelectorAll('.v5-dt th')].map((titre) => titre.textContent)).toContain('Fatura')
    expect([...screen.getAllByRole('combobox').at(-1)!.querySelectorAll('option')].map((choix) => choix.textContent))
      .toEqual(['Todos os estados', 'Recebido', 'Por receber', 'Anulado por nota de crédito', 'Nota de crédito'])
  })

  it.each(ROLES)('%s : Revenus, montants hors taxe et TTC, recherche par numéro, filtre par état', async (role) => {
    await ouvrir(role)
    presser('Revenus')
    expect(lignes()).toEqual([
      ['12 mai', 'AV-1 · Travaux AV-1', 'Client AV-1', '-200,00 €', '-240,00 €', 'Avoir'],
      ['10 mai', 'F-3 · Travaux F-3', 'Client F-3', '500,00 €', '550,00 €', 'À encaisser'],
      ['6 mai', 'F-2 · Travaux F-2', 'Client F-2', '1 000,00 €', '1 200,00 €', 'Encaissé'],
    ])
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'f-3' } })
    expect(lignes().map(([, nom]) => nom)).toEqual(['F-3 · Travaux F-3'])
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } })
    fireEvent.change(screen.getAllByRole('combobox').at(-1) as HTMLElement, { target: { value: 'encaissee' } })
    expect(lignes().map(([, nom]) => nom)).toEqual(['F-2 · Travaux F-2'])
  })

  it.each([
    // 4 300 HT de l'année moins 1 300 payés, soit 1 083,33 hors taxe : 3 216,67 à 15 %.
    ['pro_societe', '482,50 €'],
    // 21,2 % du chiffre d'affaires de l'année.
    ['artisan', '911,60 €'],
  ] as const)('%s : l’impôt et le résultat fiscal sont ceux de toute l’année', async (role, impot) => {
    await ouvrir(role)
    expect(ecrit()).not.toContain('Ces montants comprennent')
    presser('Déclaration')
    expect(ecrit()).toContain('Ces montants comprennent toutes les factures émises, payées ou non.')
    const tuiles = [...document.querySelectorAll('.tuile-chiffre')].map((tuile) => propre(tuile.textContent))
    expect(tuiles).toContain('Résultat fiscal3 216,67 €')
    expect(ecrit()).toContain(impot)
    expect(ecrit()).toContain('210,00 €')
    presser('Trimestre')
    expect([...document.querySelectorAll('.tuile-chiffre')].map((tuile) => propre(tuile.textContent))).toContain('Résultat fiscal3 216,67 €')
  })

  it('sans TVA (franchise) : aucune TVA collectée', async () => {
    await ouvrir('artisan', 'fr', FRANCHISE)
    expect(indicateurs().slice(0, 2)).toEqual(["Chiffre d'affaires TTC1 300,00 €2 facture(s), 1 avoir(s)", 'CA Hors Taxes1 300,00 €TVA : 0,00 €'])
  })

  it.each(ROLES)('%s : une facture et son avoir font zéro, ni « -0,00 € » ni crédit de TVA', async (role) => {
    localStorage.clear()
    // L'addition de ces nombres à virgule, la plus récente d'abord, laisse un reste négatif infime.
    await ouvrir(role, 'fr', [
      facture('F-1', '2031-05-02', 'paid', 3012.66, 20), { ...facture('F-2', '2031-05-03', 'paid', 1533.89, 20), tvaEnabled: false },
      facture('AV-1', '2031-05-04', 'envoye', -3012.66, 20, { factureSubType: 'avoir', parentInvoiceNumber: 'F-1' }),
    ])
    expect(indicateurs()[1]).toBe('CA Hors Taxes1 533,89 €TVA : 0,00 €')
    presser('Déclaration')
    expect(ecrit()).not.toContain('-0,00')
    expect(ecrit()).not.toContain('Crédit de TVA')
    expect(ecrit()).toContain('TVA à payer')
  })

  it.each(ROLES)('%s : des dépenses égales aux ventes font zéro, jamais « -0,00 € »', async (role) => {
    // Hors taxe : 89,90, 120,45 et 33,10, qui font 243,45000000000002 en binaire.
    const depenses = [107.88, 144.54, 39.72].map((amount, i) => ({ id: `d${i}`, label: 'Essai', amount, category: 'autre', date: '2031-05-03', notes: '' }))
    localStorage.setItem('fixit_expenses_fiche-essai', JSON.stringify(depenses))
    await ouvrir(role, 'fr', [facture('F-1', '2031-05-02', 'paid', 243.45, 20)])
    expect(indicateurs()[3]).toBe('Résultat net0,00 €avant impôts')
    expect(document.querySelector('.cpta-kpi-val.neg')).toBeNull()
    presser('Déclaration')
    expect(ecrit()).toContain('Résultat fiscal0,00 €')
    presser('Assistant IA')
    expect(ecrit()).not.toContain('-0,00')
  })

  it.each([[false, 'Solde TVA,0.00'], [true, 'Saldo IVA,0.00']])('fichier de TVA : un solde de moins d’un centime est zéro, comme à l’écran', (isPt, solde) => {
    const contenu = fichierDeLaTva({ ttc: 60.48, ht: 50.4, collectee: 10.08, deductible: 60.5 - 60.5 / 1.2 }, 'mai 2031', isPt)
    expect(contenu.split('\n').at(-1)).toBe(solde)
  })

  it.each(ROLES)('%s : une facture dont un acompte est payé est « En partie payée », et Léa sait ce qui reste', async (role) => {
    await ouvrir(role, 'fr', [
      facture('F-5', '2031-05-06', 'envoye', 1000, 20), facture('F-6', '2031-05-08', 'paid', 300, 20, { factureSubType: 'acompte', parentInvoiceNumber: 'F-5' }),
    ])
    expect(lignes()).toEqual([['6 mai', 'F-5', 'Client F-5 — Travaux F-5', '—', '1 200,00 €', 'En partie payée']])
    presser('Revenus')
    fireEvent.change(screen.getAllByRole('combobox').at(-1) as HTMLElement, { target: { value: 'aEncaisser' } })
    expect(lignes()).toHaveLength(1)
    presser('Assistant IA')
    const { allBookings } = await demanderALea(/Envoyer/)
    expect(allBookings.map(({ serviceName }: { serviceName: string }) => serviceName)).toEqual(['Facture F-5 (payée en partie, reste 700.00 € HT à encaisser) · Travaux F-5'])
  })

  it.each(ROLES)('%s : Léa reçoit les factures, sans le reste du document', async (role) => {
    await ouvrir(role)
    presser('Assistant IA')
    expect(ecrit()).toContain('Accès à 4 facture(s), 1 avoir(s)')
    expect(ecrit()).toContain('chaque facture, chaque dépense')
    const financialContext = await demanderALea(/Envoyer/)
    expect(financialContext).toMatchObject({
      annualCA: 5110, annualCAHT: 4300, completedCount: 4, tvaCollectee: 810, totalExpenses: 1083.33, quarterData: [3000, 1300, 0, 0],
    })
    const ligne = (serviceName: string, booking_date: string, price_ht: number, price_ttc: number, clientName: string) =>
      ({ status: 'completed', serviceName, booking_date, price_ht, price_ttc, clientName })
    expect(financialContext.allBookings).toEqual([
      ligne('Avoir AV-1 · Travaux AV-1', '2031-05-12', -200, -240, 'Client AV-1'),
      ligne('Facture F-3 (à encaisser) · Travaux F-3', '2031-05-10', 500, 550, 'Client F-3'),
      ligne('Facture F-2 · Travaux F-2', '2031-05-06', 1000, 1200, 'Client F-2'),
      ligne('Facture F-1 · Travaux F-1', '2031-02-03', 3000, 3600, 'Client F-1'),
      ligne('Facture F-0 · Travaux F-0', '2030-06-01', 700, 840, 'Client F-0'),
    ])
    expect(screen.getByRole('button', { name: /Par client/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Par service/ })).toBeNull()
  })

  it('en portugais, Léa reçoit des mots portugais', async () => {
    await ouvrir('artisan', 'pt', [
      facture('FT 1', '2031-05-06', 'envoye', 1000, 23), facture('FT 2', '2031-05-04', 'envoye', 400, 23),
      facture('FT 3', '2031-05-05', 'paid', 100, 23, { factureSubType: 'acompte', parentInvoiceNumber: 'FT 2' }),
      facture('NC 1', '2031-05-07', 'envoye', -50, 23, { factureSubType: 'avoir', parentInvoiceNumber: 'FT 9' }),
      { id: 'x', docType: 'facture', docNumber: 'FT 4', docDate: '2031-05-02', status: 'paid', totalHT: 300 },
    ])
    presser('Assistente IA')
    expect(ecrit()).toContain('Acesso a 3 fatura(s), 1 nota(s) de crédito')
    const { allBookings } = await demanderALea(/Enviar/)
    expect(allBookings.map(({ serviceName }: { serviceName: string }) => serviceName)).toEqual([
      'Nota de crédito NC 1 · Travaux NC 1', 'Fatura FT 1 (por receber) · Travaux FT 1', 'Fatura FT 2 (paga em parte, falta receber 300.00 € s/ IVA) · Travaux FT 2',
      'Fatura FT 4 (IVA desconhecido)',
    ])
  })

  it.each([
    // Impôt de l'onglet Déclaration : 15 % des 3 216,67 € de résultat. Jamais les cotisations d'un artisan.
    ['pro_societe', 'fr', ['CA TTC annuel 5 110,00 €', 'Charges déduites HT 1 083,33 €', 'IS estimé 482,50 €', 'Net estimé 2 734,17 €']],
    ['artisan', 'fr', ['CA TTC annuel 5 110,00 €', 'Charges déduites HT 1 083,33 €', 'URSSAF estimé 911,60 €', 'Net estimé 2 231,97 €']],
  ] as const)('%s, %s : les tuiles de Léa', async (role, langue, tuiles) => {
    await ouvrir(role, langue)
    presser('Assistant IA')
    expect(tuilesDeLea()).toEqual(tuiles)
  })

  it('société portugaise : IRC estimé, le même que dans l’onglet Déclaration', async () => {
    await ouvrir('pro_societe', 'pt', FACTURES, { pays: 'PT' })
    presser('Assistente IA')
    const irc = tuilesDeLea()[2]
    expect(irc).toMatch(/^IRC estimado [1-9]/)
    presser('Declaração')
    expect([...document.querySelectorAll('.tuile-chiffre')].map((tuile) => propre(tuile.textContent))).toContain(irc.replace('IRC estimado ', 'IRC estimado'))
  })
})

describe('un compte sans facture', () => {
  it.each(ROLES)('%s : les rendez-vous terminés, sans numéro de facture inventé ; ni devis, ni brouillon', async (role) => {
    await ouvrir(role, 'fr', SANS_FACTURE)
    expect(indicateurs().slice(0, 2)).toEqual(["Chiffre d'affaires TTC2 400,00 €1 intervention(s)", 'CA Hors Taxes2 000,00 €TVA : 400,00 €'])
    expect(lignes()).toEqual([['6 mai', '—', 'Alpha Essai — Pose', '—', '2 400,00 €', 'Encaissé']])
    presser('Revenus')
    expect(lignes()).toEqual([['6 mai', 'Pose', 'Alpha Essai', '2 000,00 €', '2 400,00 €', 'Encaissé']])
    expect([...screen.getAllByRole('combobox').at(-1)!.querySelectorAll('option')].map((choix) => choix.textContent)).toEqual(['Tous statuts', 'Encaissé'])
  })
})

describe('lecture des factures', () => {
  it.each(ROLES)('%s : tant qu’elle dure, l’écran le dit et ne montre aucun rendez-vous à leur place', async (role) => {
    const suite = await ouvrir(role, 'fr', [], { lectureDocuments: 'en cours' })
    expect(screen.getByRole('status').textContent).toBe('Lecture des factures en cours…')
    expect(indicateurs()[0]).toBe("Chiffre d'affaires TTC0,00 €0 facture(s)")
    expect(ecrit()).toContain('Aucune facture émise sur cette période')
    suite({ lectureDocuments: 'en cours' }, FACTURES)
    expect(indicateurs()[0]).toBe("Chiffre d'affaires TTC1 510,00 €2 facture(s), 1 avoir(s)")
    suite({ lectureDocuments: 'faite' }, FACTURES)
    expect(screen.queryByRole('status')).toBeNull()
    suite({ lectureDocuments: 'faite' }, [])
    expect(indicateurs()[0]).toBe("Chiffre d'affaires TTC2 400,00 €1 intervention(s)")
  })

  it('tant qu’elle dure, aucune question ne part à Léa', async () => {
    const suite = await ouvrir('artisan', 'pt', [], { lectureDocuments: 'en cours' })
    presser('Assistente IA')
    expect(screen.getByRole('status').textContent).toBe('A ler as faturas…')
    const champs = document.querySelector('fieldset')
    expect(champs?.disabled).toBe(true)
    expect(champs?.querySelectorAll('button, textarea').length).toBeGreaterThan(10)
    suite({ lectureDocuments: 'faite' })
    expect(champs?.disabled).toBe(false)
  })

  it('un état choisi pendant la lecture ne vide pas la liste des rendez-vous', async () => {
    const suite = await ouvrir('artisan', 'fr', [], { lectureDocuments: 'en cours' })
    presser('Revenus')
    const etats = () => screen.getAllByRole<HTMLSelectElement>('combobox').at(-1)!
    fireEvent.change(etats(), { target: { value: 'aEncaisser' } })
    expect(etats().value).toBe('aEncaisser')
    suite({ lectureDocuments: 'faite' })
    expect(etats().value).toBe('all')
    expect(lignes()).toHaveLength(1)
  })

  it('ouvert après un échec : il la fait refaire, et l’attend sans montrer de rendez-vous', async () => {
    const relireDocuments = vi.fn()
    const suite = await ouvrir('artisan', 'fr', [], { lectureDocuments: 'en échec', relireDocuments })
    expect(relireDocuments).toHaveBeenCalledTimes(1)
    expect(indicateurs()[0]).toBe("Chiffre d'affaires TTC0,00 €0 facture(s)")
    suite({ lectureDocuments: 'en cours' })
    suite({ lectureDocuments: 'en échec' })
    // Aucune facture connue : les rendez-vous, et l'écran dit que ses chiffres peuvent être incomplets.
    expect(indicateurs()[0]).toBe("Chiffre d'affaires TTC2 400,00 €1 intervention(s)")
    expect(screen.getByRole('status').textContent).toContain('ces chiffres peuvent être incomplets')
  })

  it('liste de la page vide : les factures gardées par ce navigateur', async () => {
    localStorage.setItem('fixit_documents_fiche-essai', JSON.stringify(FACTURES))
    await ouvrir('artisan', 'fr', [])
    expect(indicateurs()[0]).toBe("Chiffre d'affaires TTC1 510,00 €2 facture(s), 1 avoir(s)")
  })

  it.each([
    ['fr', "Les factures n'ont pas pu être lues : ces chiffres peuvent être incomplets.", 'Réessayer'],
    ['pt', 'Não foi possível ler as faturas: estes valores podem estar incompletos.', 'Tentar novamente'],
  ] as const)('en échec, %s : l’écran le dit et sait la refaire ; aucune alerte de seuil', async (langue, phrase, bouton) => {
    const relireDocuments = vi.fn()
    const suite = await ouvrir('artisan', langue, FRANCHISE, { lectureDocuments: 'en cours', relireDocuments })
    suite({ lectureDocuments: 'en échec' })
    expect(screen.getByRole('status').textContent).toContain(phrase)
    relireDocuments.mockClear()
    presser(bouton)
    expect(relireDocuments).toHaveBeenCalledTimes(1)
    expect(seuils()).toEqual([])
  })

})

describe('alerte de seuil de TVA', () => {
  it('artisan en franchise : une fois toutes les factures lues, son chiffre d’affaires de l’année en cours, une seule fois', async () => {
    const suite = await ouvrir('artisan', 'fr', FRANCHISE, { lectureDocuments: 'en cours' })
    expect(seuils()).toEqual([])
    suite({ lectureDocuments: 'faite' })
    await waitFor(() => expect(seuils()).toEqual([{ ca_ht: 4300, country: 'FR' }]))
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '2030' } })
    await act(async () => { await Promise.resolve() })
    expect(seuils()).toHaveLength(1)
  })

  it.each([
    ['une société', 'pro_societe', FRANCHISE], ['un artisan qui facture déjà la TVA', 'artisan', FACTURES],
    ['une année passée', 'artisan', FRANCHISE.filter(({ docNumber }) => docNumber === 'F-0')],
  ] as const)('aucune pour %s', async (_cas, role, documents) => {
    await ouvrir(role, 'fr', [...documents])
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '2030' } })
    await act(async () => { await Promise.resolve() })
    expect(indicateurs()).toHaveLength(4)
    expect(seuils()).toEqual([])
  })

  it('un chiffre d’affaires négatif (un avoir seul) ne donne ni alerte, ni cotisation', async () => {
    const avoir = facture('AV-7', '2031-05-06', 'envoye', -500, 20, { factureSubType: 'avoir', tvaEnabled: false })
    await ouvrir('artisan', 'fr', [avoir], { artisan: ENTREPRISE_INDIVIDUELLE as unknown as Props['artisan'] })
    expect(seuils()).toEqual([])
    expect(indicateurs()[1]).toBe('CA Hors Taxes-500,00 €TVA : 0,00 €')
    expect(ecrit()).toContain('Cotisations estimées0,00 €')
    presser('Assistant IA')
    // 500 € rendus et 1 300 € de dépenses : aucune cotisation n'en est retirée.
    expect(tuilesDeLea().slice(2)).toEqual(['URSSAF estimé 0,00 €', 'Net estimé -1 800,00 €'])
  })
})

describe('TVA d’un artisan', () => {
  const tuiles = () => [...document.querySelectorAll('.tuile-chiffre')].map((tuile) => propre(tuile.textContent))
  const solde = () => propre(document.querySelector('.compta-tva-solde')?.textContent)
  const bandeau = () => propre(document.querySelector('.cpta-tva-banner')?.textContent)
  const statut = () => propre(document.querySelector('.cpta-stat-card')?.textContent)
  const PAS_FACTUREE = { fr: 'celle de vos achats ne se récupère pas', pt: 'o das suas compras não se recupera' }

  it('sans elle : ses achats comptent au prix payé, ni TVA à récupérer, ni crédit', async () => {
    await ouvrir('artisan', 'fr', FRANCHISE)
    expect(indicateurs().slice(2)).toEqual(['Charges déductibles120,00 €1 dépense(s)', 'Résultat net1 180,00 €avant impôts'])
    expect(bandeau()).toContain('% du seuil')
    expect(statut()).toBe('✅Statut fiscalMicro-entrepreneurFranchise en base TVA')
    presser('Déclaration')
    expect(tuiles().slice(0, 3)).toEqual(['TVA collectée0,00 €', 'TVA déductible0,00 €', 'Résultat fiscal3 000,00 €'])
    expect(solde()).toBe('TVA à payerMontant à reverser0,00 €')
    expect(ecrit()).toContain(PAS_FACTUREE.fr)
    expect(ecrit()).not.toContain('CA3 — Déclaration TVA')
    presser('Assistant IA')
    expect(tuilesDeLea().slice(1)).toEqual(['Charges déduites 1 300,00 €', 'URSSAF estimé 911,60 €', 'Net estimé 2 015,30 €'])
    expect(await demanderALea(/Envoyer/)).toMatchObject({ factureLaTva: false, totalExpenses: 1300, allExpenses: DEPENSES })
  })

  it('Léa sait qu’il la facture aujourd’hui, même devant une année où il ne la facturait pas', async () => {
    await ouvrir('artisan', 'fr', [facture('F-1', '2030-02-03', 'paid', 3000, 20, { tvaEnabled: false }), facture('F-2', '2031-05-06', 'paid', 1000, 20)])
    fireEvent.change(document.querySelector('.cpta-yr select') as Element, { target: { value: '2030' } })
    expect(statut()).toContain('Franchise en base TVA')
    presser('Assistant IA')
    expect((await demanderALea(/Envoyer/)).factureLaTva).toBe(true)
  })

  it('avec elle : l’écran ne le dit plus exonéré, et ses achats comptent hors taxe', async () => {
    await ouvrir('artisan')
    expect(bandeau()).toMatch(/Assujetti à la TVA ?ASSUJETTI TVA/)
    expect(bandeau()).toContain('vous récupérez celle de vos achats professionnels')
    expect(ecrit()).not.toMatch(/exonéré|non applicable|du seuil|293/i)
    expect(document.querySelector('.cpta-tva-prog')).toBeNull()
    expect(statut()).toBe('✅Statut fiscalMicro-entrepreneurAssujetti à la TVA')
    presser('Déclaration')
    expect(tuiles().slice(0, 2)).toEqual(['TVA collectée210,00 €', 'TVA déductible20,00 €'])
    expect(solde()).toBe('TVA à payerMontant à reverser190,00 €')
    expect(ecrit()).not.toContain(PAS_FACTUREE.fr)
    expect(ecrit()).toContain('CA3 — Déclaration TVA')
    presser('Assistant IA')
    const { allExpenses } = await demanderALea(/Envoyer/)
    expect(allExpenses.map(({ amount, notes }: { amount: number; notes: string }) => [amount, notes]))
      .toEqual([[100, 'montant hors taxe'], [983.33, 'montant hors taxe'], [33.33, 'montant hors taxe']])
  })

  it('en portugais, avec et sans', async () => {
    const enPt = (tvaEnabled: boolean) => [facture('FT 1', '2031-05-06', 'paid', 1000, 23, { tvaEnabled })]
    await ouvrir('artisan', 'pt', enPt(true))
    expect(bandeau()).toMatch(/Sujeito a IVA \(regime normal\) ?SUJEITO A IVA/)
    expect(ecrit()).not.toMatch(/isen[çt]|53\.º|do limite/i)
    expect(indicateurs()[2]).toBe('Despesas dedutíveis97,56 €1 despesa(s), sem IVA')
    presser('Declaração')
    expect(tuiles().slice(0, 2)).toEqual(['IVA cobrado230,00 €', 'IVA dedutível22,44 €'])
    expect(ecrit()).not.toContain(PAS_FACTUREE.pt)
    presser('Assistente IA')
    expect(tuilesDeLea()[1]).toBe('Despesas deduzidas s/IVA 1056,91 €')
    cleanup()
    await ouvrir('artisan', 'pt', enPt(false))
    expect(bandeau()).toContain('do limite')
    expect(indicateurs()[2]).toBe('Despesas dedutíveis120,00 €1 despesa(s)')
    presser('Declaração')
    expect(tuiles().slice(0, 2)).toEqual(['IVA cobrado0,00 €', 'IVA dedutível0,00 €'])
    expect(ecrit()).toContain(PAS_FACTUREE.pt)
    presser('Assistente IA')
    expect(tuilesDeLea()[1]).toBe('Despesas deduzidas 1300,00 €')
  })

  it('passé à la TVA en mai : les achats de janvier restent au prix payé, l’avis suit la période', async () => {
    await ouvrir('artisan', 'fr', [facture('F-1', '2031-02-03', 'paid', 3000, 20, { tvaEnabled: false }), facture('F-2', '2031-05-06', 'paid', 1000, 20)])
    presser('Déclaration')
    expect(ecrit()).not.toContain(PAS_FACTUREE.fr)
    presser('Janv')
    expect(tuiles().slice(0, 2)).toEqual(['TVA collectée0,00 €', 'TVA déductible0,00 €'])
    expect(ecrit()).toContain(PAS_FACTUREE.fr)
    // Mars fait déjà partie d'un trimestre où la TVA commence : le 4 février.
    presser('Trimestre')
    presser('T1 (Jan-Mars)')
    expect(ecrit()).not.toContain(PAS_FACTUREE.fr)
    presser('Tableau de bord')
    expect(bandeau()).toContain('Assujetti à la TVA')
    presser('Année')
    // 1 180 € de janvier, et 120 € de mai hors taxe.
    expect(indicateurs()[2]).toBe('Charges déductibles1 280,00 €2 dépense(s), hors TVA')
  })

  it.each([['Auto-entrepreneur', false], ['SARL', true]])('sans facture, %s : sa forme juridique le dit', async (legal_form, avec) => {
    await ouvrir('artisan', 'fr', [], { artisan: { ...ENTREPRISE_INDIVIDUELLE, legal_form } as unknown as Props['artisan'] })
    expect(bandeau().includes('Assujetti à la TVA')).toBe(avec)
    expect(indicateurs()[2]).toBe(avec ? 'Charges déductibles100,00 €1 dépense(s), hors TVA' : 'Charges déductibles120,00 €1 dépense(s)')
  })

  it.each([
    ['Auto-entrepreneur', true], // Il a coché la TVA sur ses documents.
    ['SARL', false], // Ses rendez-vous comptent une TVA, quoi que dise son dernier document.
  ])('sans facture, %s, documents avec TVA : %s ; il la facture', async (legal_form, tvaEnabled) => {
    localStorage.setItem('fixit_devis_template_fiche-essai', JSON.stringify({ tvaEnabled }))
    await ouvrir('artisan', 'fr', [], { artisan: { ...ENTREPRISE_INDIVIDUELLE, legal_form } as unknown as Props['artisan'] })
    expect(bandeau()).toContain('Assujetti à la TVA')
  })

  it('une dépense sans date suit le régime d’aujourd’hui', async () => {
    localStorage.setItem('fixit_expenses_fiche-essai', JSON.stringify([{ ...DEPENSES[0], date: '', notes: 'reçu' }]))
    await ouvrir('artisan')
    presser('Assistant IA')
    expect((await demanderALea(/Envoyer/)).allExpenses).toEqual([{ ...DEPENSES[0], date: '', amount: 100, notes: 'montant hors taxe · reçu' }])
  })

  it('société : l’encadré et sa barre ne changent pas', async () => {
    await ouvrir('pro_societe', 'fr', FRANCHISE)
    expect(bandeau()).toMatch(/ASSUJETTI TVA.*100% du seuil/)
    presser('Déclaration')
    expect(ecrit()).not.toContain(PAS_FACTUREE.fr)
    expect(tuiles()[1]).toBe('TVA déductible20,00 €')
  })
})

describe('cotisations d’un artisan', () => {
  it.each([
    // Portugal : 21,4 % de 70 % de 4 300 €. L'onglet de Léa prenait 21,4 % du tout : 920,20 €.
    // Le net : 4 300 € moins 1 300 € de dépenses et elles ; en France, moins l'impôt payé avec elles (1,7 %).
    ['pt', '644,14', 'Seg. Social est. (21,4% de 70%)', 'Resultado est. 2355,86 €', 'Declaração', 'Painel', 'Assistente IA'],
    ['fr', '911,60', 'URSSAF estimé', 'Net estimé 2 015,30 €', 'Déclaration', 'Tableau de bord', 'Assistant IA'],
  ] as const)('%s : les mêmes dans tous les onglets', async (langue, montant, nom, net, declaration, painel, lea) => {
    await ouvrir('artisan', langue, FRANCHISE)
    presser(painel)
    expect(ecrit()).toMatch(new RegExp(`(Contrib\\. estimadas|Cotisations estimées)${montant} €`))
    presser(declaration)
    expect(ecrit()).toMatch(new RegExp(`(Contribuições est\\.|Cotisations est\\.)${montant} €`))
    presser(lea)
    expect(tuilesDeLea().slice(2)).toEqual([`${nom} ${montant} €`, net])
  })

  it('le taux écrit est celui du calcul', async () => {
    await ouvrir('artisan')
    expect(ecrit()).toContain('Cotisations estimées911,60 €21,2% du CA HT annuel')
  })
})

it('en portugais : aucun titre de colonne, champ ou état en français, dans aucun onglet', async () => {
  await ouvrir('artisan', 'pt')
  const mots: string[] = []
  const relever = () => mots.push(...[...document.querySelectorAll('th, label, .cpta-kpi-lbl, .cpta-stat-title, .v22-stat-label, .badge')].map((el) => propre(el.textContent)).filter(Boolean))
  for (const onglet of ['Painel', 'Receitas', 'Despesas', 'Declaração', 'Assistente IA']) {
    presser(onglet)
    if (onglet === 'Despesas') presser(/Adicionar despesa/)
    relever()
  }
  expect(mots.length).toBeGreaterThan(30)
  expect(mots.filter((mot) => /^(Date|Client|Notes|Statut|Montant|Libellé|Catégorie|Pièce|Facture)\b/.test(mot))).toEqual([])
  expect(ecrit()).not.toContain('En ligne')
  expect(ecrit()).toContain('Online')
})

it('graphique des mois : chaque colonne a la hauteur du cadre, sinon ses barres, en %, n’en ont aucune ; et son mois dessous', async () => {
  await ouvrir('artisan')
  const barres = [...document.querySelectorAll<HTMLElement>('.cpta-bars > .cpta-bar-col > .cpta-bar')]
  expect(barres).toHaveLength(12)
  expect(barres[1].style.height).toBe('100%')
  const feuille = readFileSync(resolve(process.cwd(), 'app/globals.css'), 'utf8')
  const regle = (nom: string) => new RegExp(`^\\.${nom} \\{([^}]*)\\}`, 'm').exec(feuille)?.[1] ?? ''
  expect(regle('cpta-bars')).toMatch(/(^|[ ;])height: \d+px/)
  expect(regle('cpta-bar-col')).toContain(' height: 100%;')
  expect(regle('cpta-bar-col')).toContain('justify-content: flex-end;')
  // Sans elle, les 44 px que l'écran tactile donne à tout bouton poussent les mois hors du cadre : la barre de mai tombe sur mars.
  expect(regle('cpta-bar-lbl')).toContain(' min-width: 0;')
})

describe('factures incomplètes', () => {
  const sansDetail = { id: 'x', docType: 'facture', docNumber: 'F-7', docDate: '2031-05-06', status: 'paid', totalHT: 300 }
  it.each([
    ['fr', 'Factures sans date, absentes de ces chiffres : 1 (F-8). Factures sans détail, TVA non comptée : 1 (F-7).'],
    ['pt', 'Faturas sem data, não incluídas nestes valores: 1 (F-8). Faturas sem detalhe, IVA não contabilizado: 1 (F-7).'],
  ] as const)('%s : l’écran dit lesquelles, et ce qui manque', async (langue, phrase) => {
    await ouvrir('artisan', langue, [...FACTURES, sansDetail, facture('F-8', '', 'paid', 100, 20)])
    expect(screen.getByRole('status').textContent).toBe(phrase)
  })

  it('sans détail en février, mai ouvert : signalée là où un montant de l’année la compte, pas dans l’onglet du mois ; cinq numéros au plus', async () => {
    await ouvrir('artisan', 'fr', [...FACTURES, ...[1, 2, 3, 4, 5, 6].map((n) => ({ ...sansDetail, id: `x${n}`, docNumber: `S-${n}`, docDate: '2031-02-06' }))])
    const phrase = 'Factures sans détail, TVA non comptée : 6 (S-6, S-5, S-4, S-3, S-2…).'
    expect(screen.getByRole('status').textContent).toBe(phrase)
    presser('Assistant IA')
    expect(screen.getByRole('status').textContent).toBe(phrase)
    for (const onglet of ['Revenus', 'Déclaration', 'Dépenses']) {
      presser(onglet)
      expect(screen.queryByRole('status')).toBeNull()
    }
  })

  it('aucun avis quand toutes sont complètes, ou quand il n’y a que des rendez-vous', async () => {
    await ouvrir('artisan')
    expect(screen.queryByRole('status')).toBeNull()
    cleanup()
    await ouvrir('artisan', 'fr', [])
    expect(screen.queryByRole('status')).toBeNull()
  })
})

it('la page donne à l’écran ses factures et l’état de leur lecture', () => {
  const page = readFileSync(resolve(process.cwd(), 'app/(commun)/pro/dashboard/page.tsx'), 'utf8')
  const debut = page.indexOf('<ComptabiliteSection')
  const appel = page.slice(debut, page.indexOf('/>', debut))
  for (const prop of ['savedDocuments', 'lectureDocuments', 'relireDocuments']) expect(appel).toContain(`${prop}={${prop}}`)
})
