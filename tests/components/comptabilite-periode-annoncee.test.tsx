/**
 * Comptabilité (components/dashboard/ComptabiliteSection.tsx, artisan et société BTP) : la période écrite est celle des
 * montants (relevé du 23/12/2026).
 *  - « Prochaine déclaration », en France : en janvier, avril, juillet et octobre, l'échéance du mois était sautée ;
 *  - « Journal de ventes » et « Déclaration TVA » : titrés d'un mois au-dessus des montants d'un trimestre ou d'une année ;
 *  - CSV de TVA : nommé et titré de l'année en cours, avec les montants de la période choisie ;
 *  - assistant : hors taxe et trimestres de l'année choisie, TTC et charges de l'année en cours.
 * Puis, en France, les échéances et les taux de chaque compte (relevé du 25/12/2026) : « Prochaine déclaration » d'une société
 * datée par l'URSSAF, calendrier fiscal aux dates fausses, IS dit à 15 % quel que soit le résultat.
 * Horloge au 1er janvier 2027 à 0 h 30, heure de Paris, travaux de 2026. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { dansLeFuseau } from '../helpers/fuseau'

const h = vi.hoisted(() => ({ langue: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => h.langue }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }) } } }))
vi.mock('@/components/common/RobotAvatars', () => ({ LeaAvatar: () => null }))

import ComptabiliteSection from '@/components/dashboard/ComptabiliteSection'

dansLeFuseau('Europe/Paris')

type Langue = 'fr' | 'pt'
/** Rôle, langue de l'écran, fiche, et montant lu par le client de 1 000 € hors taxe. */
const COMPTES = [
  ['artisan en France', 'artisan', 'fr', 'EI', 1000],
  ['artisan au Portugal', 'artisan', 'pt', 'ENI', 1000],
  ['société BTP en France', 'pro_societe', 'fr', 'SARL', 1200],
  ['société BTP au Portugal', 'pro_societe', 'pt', 'Sociedade por Quotas (Lda.)', 1230],
] as const

const terminee = (booking_date: string, montant: number) => ({ id: booking_date, status: 'completed', booking_date, price_ht: montant, price_ttc: montant, services: { name: 'Dépannage' } })
const depense = (date: string, amount: number) => ({ id: date, label: 'Ciment', category: 'materiel', date, amount })
const lu = (element: Element | null | undefined) => (element?.textContent ?? '').replaceAll(/[\u00a0\u202f]/g, ' ')

const appels = vi.fn(async (_url: string, _init?: RequestInit) => ({ ok: true, json: async () => ({}) }))
async function ouvrir(orgRole: string, langue: Langue, legal_form: string, demandes: object[] = [], depenses: object[] = []) {
  h.langue = langue
  localStorage.setItem('fixit_expenses_fiche-1', JSON.stringify(depenses))
  const props = { artisan: { id: 'fiche-1', company_name: 'Entreprise Exemple', legal_form, language: langue }, bookings: demandes, services: [], orgRole }
  const page = render(<ComptabiliteSection {...(props as unknown as ComponentProps<typeof ComptabiliteSection>)} />).container
  await act(async () => { await Promise.resolve() })
  return page
}
const choisirAnnee = (page: Element, annee: number) => fireEvent.change(page.querySelector('.cpta-yr select')!, { target: { value: String(annee) } })
const onglet = (nom: RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }))
const tuile = (page: Element, titre: RegExp, partie: 'val' | 'sub' = 'val') => lu([...page.querySelectorAll('.cpta-stat-card')].find((carte) => titre.test(lu(carte)))?.querySelector(`.cpta-stat-${partie}`))
const ASSISTANT = /^Assistant IA$|^Assistente IA$/
/** Les chiffres que l'écran envoie à la route de l'assistant avec une question. */
async function contexteEnvoye() {
  await act(async () => { window.dispatchEvent(new CustomEvent('lea-ask', { detail: 'Mon chiffre d’affaires ?' })) })
  return JSON.parse(String(appels.mock.calls.find(([url]) => url === '/api/comptable-ai')?.[1]?.body)).financialContext
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 0, 30) })
  Element.prototype.scrollIntoView = () => {}
  appels.mockClear()
  vi.stubGlobal('fetch', appels)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('« Prochaine déclaration »', () => {
  // Le trimestre se déclare à l'URSSAF jusqu'à la fin du mois qui le suit : ce mois-là, son échéance est encore la prochaine.
  const ECHEANCES = ['31 Jan', '30 Avril', '30 Avril', '30 Avril', '31 Juillet', '31 Juillet', '31 Juillet', '31 Oct', '31 Oct', '31 Oct', '31 Jan', '31 Jan']
  it('artisan en France : l’échéance du mois en cours n’est plus sautée', async () => {
    const affichees: string[] = []
    for (let mois = 0; mois < 12; mois += 1) {
      vi.setSystemTime(new Date(2027, mois, 1, 0, 30))
      affichees.push(tuile(await ouvrir('artisan', 'fr', 'EI'), /Prochaine déclaration/))
      cleanup()
    }
    expect(affichees).toEqual(ECHEANCES)
  })

  // La CA3 se dépose entre le 15 et le 24 du mois qui suit la période. Rien ne dit si la société la dépose au mois ou au
  // trimestre : la tuile donne les deux dates quand elles diffèrent.
  it.each([
    ['1er janvier', 0, 1, '15-24 janv.', 'TVA (CA3) mensuelle ou trimestrielle'],
    ['10 février', 1, 10, '15-24 févr.', 'TVA (CA3) mensuelle ; trimestrielle : 15-24 avr.'],
    ['25 mars', 2, 25, '15-24 avr.', 'TVA (CA3) mensuelle ou trimestrielle'],
  ])('société BTP en France, le %s : sa TVA, pas l’URSSAF', async (_leJour, mois, jour, date, detail) => {
    vi.setSystemTime(new Date(2027, mois, jour, 0, 30))
    const page = await ouvrir('pro_societe', 'fr', 'SARL')
    expect([tuile(page, /Prochaine déclaration/), tuile(page, /Prochaine déclaration/, 'sub')]).toEqual([date, detail])
  })

  it.each([['artisan', 'ENI'], ['pro_societe', 'Lda']])('%s au Portugal : l’échéance d’IVA, inchangée', async (orgRole, forme) => {
    expect(tuile(await ouvrir(orgRole, 'pt', forme), /Próxima declaração/)).toBe('20 fev (IVA T4)')
  })
})

describe('onglet Déclaration, en France', () => {
  const carte = (page: Element, titre: string) => [...page.querySelectorAll('.v5-card')].find((bloc) => lu(bloc.querySelector('.v5-st')) === titre)!

  it.each([
    ['artisan', 'EI', [['Déclaration URSSAF', '30 avr.'], ['CFE — Cotisation foncière', '15 déc.'], ['Déclaration revenus', 'mai-juin ⚠️'], ['Déclaration URSSAF', '31 juil.']]],
    ['pro_societe', 'SARL', [['CA3 — Déclaration TVA', '15-24'], ['Acompte IS — 1er versement', '15 mars'], ['Liasse fiscale', '18-20 mai ⚠️'], ['Acompte IS — 2e versement', '15 juin']]],
  ])('%s : le calendrier fiscal a les échéances du compte', async (orgRole, forme, echeances) => {
    const page = await ouvrir(orgRole, 'fr', forme)
    onglet(/^Déclaration$/)
    const lignes = [...carte(page, 'Calendrier fiscal 2027').querySelectorAll('.bande-etat')]
    expect(lignes.map((ligne) => [lu(ligne.firstElementChild?.firstElementChild), lu(ligne.querySelector('.badge'))])).toEqual(echeances)
  })

  // 42 500 € de résultat à 15 %, le reste à 25 %.
  it.each([[30_000, '15%', '4 500,00 €'], [60_000, '15% / 25%', '10 750,00 €']])('société, %i € de résultat : les taux écrits sont ceux du calcul', async (ht, taux, impot) => {
    const page = await ouvrir('pro_societe', 'fr', 'SARL', [terminee('2027-01-01', 1.2 * ht)])
    onglet(/^Déclaration$/)
    const chiffres = [...carte(page, 'IS — Impôt sur les sociétés estimé 2027').querySelectorAll('.tuile-chiffre')].map((bloc) => lu(bloc.lastElementChild))
    expect(chiffres.slice(1, 3)).toEqual([taux, impot])
  })
})

describe.each(COMPTES)('titres et CSV de TVA, %s : la période choisie, celle des montants', (_cas, orgRole, langue, forme, montant) => {
  // Décembre 2026 choisi le 1er janvier 2027, puis la vue Trimestre ou Année : un, deux et quatre travaux terminés.
  it.each([
    ['Mois', 0, langue === 'pt' ? 'Dezembro 2026' : 'Décembre 2026', 'tva-2026-12.csv', 1],
    ['Trimestre', 1, 'T4 2026', 'tva-2026-T4.csv', 2],
    ['Année', 2, '2026', 'tva-2026.csv', 4],
  ])('vue %s', async (_vue, bouton, periode, fichierAttendu, travaux) => {
    let fichier: Blob | undefined
    let nom = ''
    URL.createObjectURL = vi.fn((contenu: Blob) => { fichier = contenu; return 'blob:essai' }) as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nom = this.download })

    const jours = ['2025-12-15', '2026-03-02', '2026-06-10', '2026-10-20', '2026-12-15', '2027-01-01']
    const page = await ouvrir(orgRole, langue, forme, jours.map((jour) => terminee(jour, montant)))
    const titres = () => [...page.querySelectorAll('.v5-st')].map(lu)
    choisirAnnee(page, 2026)
    fireEvent.click(page.querySelectorAll('.cpta-month')[11])
    fireEvent.click(page.querySelectorAll('.cpta-view-btn')[bouton])
    expect(titres()).toContain(langue === 'pt' ? `Jornal de vendas: ${periode}` : `Journal de ventes — ${periode}`)
    onglet(/^Déclaration$|^Declaração$/)
    expect(titres()).toContain(langue === 'pt' ? `Declaração de IVA: ${periode}` : `Déclaration TVA — CA3 ${periode}`)
    onglet(/CSV/)

    expect(nom).toBe(fichierAttendu)
    const [ttc, ht] = [travaux * montant, travaux * 1000].map((valeur) => valeur.toFixed(2))
    expect((await fichier!.text()).split('\n').slice(1, 3)).toEqual(langue === 'pt'
      ? [`Volume de negócios c/ IVA ${periode},${ttc}`, `Volume de negócios s/ IVA ${periode},${ht}`]
      : [`CA TTC ${periode},${ttc}`, `CA HT ${periode},${ht}`])
  })
})

describe('assistant : tout sur l’année en cours, comme la route l’écrit à l’IA', () => {
  const cartes = (page: Element) => [...page.querySelectorAll('.v22-stat-val')].map(lu)

  it.each(COMPTES)('%s : 2026 choisie le 1er janvier 2027', async (_cas, orgRole, langue, forme, montant) => {
    const page = await ouvrir(orgRole, langue, forme, [terminee('2026-12-15', 40 * montant)], [depense('2026-11-10', 9000)])
    choisirAnnee(page, 2026)
    onglet(ASSISTANT)
    expect(cartes(page)).toEqual(['0,00 €', '0,00 €', '0,00 €', '0,00 €'])
    expect(await contexteEnvoye()).toMatchObject({ annualCA: 0, annualCAHT: 0, tvaCollectee: 0, totalExpenses: 0, completedCount: 0, quarterData: [0, 0, 0, 0] })
  })

  it.each(COMPTES)('%s : les chiffres de 2027, quelle que soit l’année choisie', async (_cas, orgRole, langue, forme, montant) => {
    vi.setSystemTime(new Date(2027, 3, 10, 12))
    const page = await ouvrir(orgRole, langue, forme,
      [terminee('2026-12-15', 40 * montant), terminee('2027-01-01', montant), terminee('2027-04-02', 2 * montant)],
      [depense('2026-11-10', 9000), depense('2027-02-03', 200)])
    onglet(ASSISTANT)
    const deLAnnee = cartes(page)
    choisirAnnee(page, 2026)
    expect(cartes(page)).toEqual(deLAnnee)
    // Une société récupère la TVA de ses achats : 200 € payés lui coûtent leur montant hors taxe.
    const cout = Math.round(200 * 100 * 1000 / montant) / 100
    expect(deLAnnee.slice(0, 2)).toEqual([3 * montant, cout].map((v) => new Intl.NumberFormat(langue === 'pt' ? 'pt-PT' : 'fr-FR', { style: 'currency', currency: 'EUR' }).format(v).replaceAll(/[\u00a0\u202f]/g, ' ')))
    const contexte = await contexteEnvoye()
    expect(contexte).toMatchObject({ annualCA: 3 * montant, totalExpenses: cout, completedCount: 2 })
    expect(contexte.annualCAHT).toBeCloseTo(3000, 8)
    expect(contexte.quarterData.map(Math.round)).toEqual([1000, 2000, 0, 0])
  })

  it('l’écran, lui, suit l’année choisie', async () => {
    const page = await ouvrir('artisan', 'fr', 'EI', [terminee('2026-12-15', 40_000)])
    expect(tuile(page, /Cotisations estimées/)).toBe('0,00 €')
    choisirAnnee(page, 2026)
    expect(tuile(page, /Cotisations estimées/)).toBe('8 480,00 €')
  })
})

// « 2027-01-01 » relu en heure UTC y vaut le 31 décembre au soir : travaux et dépense du 1er janvier partaient en 2026.
describe.each([
  ['aux Açores', 'Atlantic/Azores', 'pt', 'ENI', '1000,00 €', '1/01'],
  ['en Guadeloupe', 'America/Guadeloupe', 'fr', 'EI', '1 000,00 €', '1 janv.'],
] as const)('1er janvier 2027 %s', (_lieu, fuseau, langue, forme, mille, premierJanvier) => {
  dansLeFuseau(fuseau)
  it('compté en janvier 2027 par tous les chiffres, et daté du 1er janvier', async () => {
    vi.setSystemTime(new Date(2027, 0, 15, 12))
    const page = await ouvrir('artisan', langue, forme, [terminee('2027-01-01', 1000)], [depense('2027-01-01', 200)])
    const dateDeLaLigne = () => lu(page.querySelector('.v5-dt tbody td'))
    expect([...page.querySelectorAll('.cpta-kpi-val')].map(lu)).toEqual([mille, mille, '200,00 €', '800,00 €'])
    expect(page.querySelectorAll('.cpta-bar.filled')).toHaveLength(1)
    expect(dateDeLaLigne()).toBe(premierJanvier)
    onglet(/^Revenus$|^Receitas$/)
    expect(dateDeLaLigne()).toBe(premierJanvier)
    onglet(/^Dépenses$|^Despesas$/)
    expect(dateDeLaLigne()).toBe(premierJanvier)
    expect(lu(page.querySelector('.compta-charge-val')?.parentElement)).toMatch(/200,00 €1 (achat|compra)\(s\)$/)
    onglet(ASSISTANT)
    expect(await contexteEnvoye()).toMatchObject({ annualCA: 1000, completedCount: 1, totalExpenses: 200, quarterData: [1000, 0, 0, 0] })
  })
})
