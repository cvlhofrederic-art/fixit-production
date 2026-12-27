// Comptabilité intelligente du BTP, écran d'avant le design final : ses chiffres, ses alertes et ses envois, tels qu'ils
// étaient quand sa logique est sortie du composant (26/12/2026). Un défaut constaté ici est gardé tel quel.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Artisan } from '@/lib/types'

const etat = vi.hoisted(() => ({ langue: 'fr' as 'fr' | 'pt', refusees: new Set<string>(), tables: {} as Record<string, unknown>, extra: {} as Record<string, object> }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.langue }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { CHARGES, DEPENSES, LIGNES, MEMBRES, REGLAGES } from '../helpers/compta-btp'

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
const SOCIETES = {
  FR: { id: 'a-1', user_id: 'u-1', company_name: 'Société Une', language: 'fr' },
  PT: { id: 'a-2', user_id: 'u-2', company_name: 'Sociedade Duas', language: 'pt' },
}
let envois: Record<string, unknown>[]

beforeEach(() => {
  // Le cache des réglages vit dans le module : chaque essai repart d'un module neuf.
  vi.resetModules()
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.warning).mockClear()
  Object.assign(etat, { langue: 'fr', refusees: new Set(), extra: {}, tables: { rentabilite: LIGNES, membres: MEMBRES, charges_fixes: CHARGES, depenses: DEPENSES, settings: REGLAGES } })
  envois = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.method === 'POST') { envois.push(JSON.parse(String(init.body))); return json({ success: true }) }
    const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') ?? ''
    return etat.refusees.has(table) ? json({ error: 'panne' }, 500) : json({ [table]: etat.tables[table], ...etat.extra[table] })
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

async function ouvrir(onglet?: RegExp, pays: 'FR' | 'PT' = 'FR') {
  const { ComptaBTPSection } = await import('@/components/dashboard/ComptaBTPSection')
  const vue = render(<ComptaBTPSection artisan={SOCIETES[pays] as unknown as Artisan} orgRole="pro_societe" />)
  const premier = await screen.findByRole('button', { name: etat.langue === 'pt' ? /Painel/ : /Tableau de bord/ })
  if (onglet) fireEvent.click(within(premier.parentElement as HTMLElement).getByRole('button', { name: onglet }))
  return vue
}
/** Espaces insécables et fines d'Intl ramenées à une espace. */
const lu = (noeud: Element | null | undefined) => (noeud?.textContent ?? '').replace(/\s+/g, ' ').trim()
const cartes = (vue: { container: HTMLElement }) => Array.from(vue.container.querySelectorAll('.v5-kpi')).map(lu)
const rangees = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map(lu))

describe('tableau de bord', () => {
  it('indicateurs : chantiers en cours et terminés, deux mois de début, gérant, frais et amortissements retirés', async () => {
    const vue = await ouvrir()
    // 13 000 € de CA, 9 000 € de coûts, 4 000 € de charges sur chacun des deux mois : −4 000 €. Le net, lui, s'arrête à 0.
    expect(cartes(vue)).toEqual([
      'CA HT cumulé13 000 €2 chantiers', 'Charges sous-traitance9 000 €69% du CA', 'Marge brute-30.8%objectif 30%', 'Trésorerie0 €net après impôts',
      'Taux effectif0%', 'Impôts0 €', 'TVA/IVA à payer2 060 €', 'Net après impôts0 €',
    ])
  })

  it('alertes et bulles de Léa', async () => {
    const vue = await ouvrir()
    expect(Array.from(vue.container.querySelectorAll('.v5-al')).map(lu)).toEqual([
      "Marge (-30.8%) en dessous de l'objectif de 30%", '1 chantier(s) en perte', '1 chantier(s) en retard (2j cumulés)',
    ])
    expect(Array.from(vue.container.querySelectorAll('.lea-bulle')).map(lu)).toEqual([
      "Votre sous-traitance représente 69% du CA — pensez à l'autoliquidation TVA.", '1 chantier(s) en perte. Revoyez les coûts.',
      "Marge (-30.8%) en dessous de l'objectif. Surveillez les coûts matériaux.",
    ])
  })

  it('un bénéfice compare l’IS et l’IR d’une société française, et eux seuls', async () => {
    etat.tables.rentabilite = [{ ...LIGNES[0], ca_reel: 300000, benefice_net: 295500 }]
    const vue = await ouvrir()
    const alertes = Array.from(vue.container.querySelectorAll('.v5-al')).map(lu)
    expect(alertes).toHaveLength(1)
    expect(alertes[0]).toMatch(/^L'IS est le choix optimal \(\d.*€ vs IR \d.*€\)$/)
  })

  it('tableau : postes, marge, note, tiret pour le carburant d’un compte sans les dépenses', async () => {
    await ouvrir()
    expect(rangees()).toEqual([
      ['', 'Chantier Alpha', '10 000', '1 600', '720', '80', '1 500', '150', '50', '2 100', '5 500', '55.0%', '550,00', '-480', '10/10'],
      ['', 'Chantier Beta', '3 000', '1 600', '720', '80', '1 500', '0', '0', '2 100', '-1 500', '-50.0%', '-150,00', '-400', '0/10'],
      // Statut hors des totaux : la note de 5 est inventée.
      ['', 'Chantier Gamma', '8 000', '1 600', '720', '80', '1 500', '0', '0', '2 100', '8 000', '100.0%', '550,00', '-480', '5/10'],
    ])
    cleanup()
    Object.assign(etat, { tables: { ...etat.tables, depenses: [] }, extra: { depenses: { restreint: true } } })
    await ouvrir()
    expect(rangees()[0].slice(7, 9)).toEqual(['—', '—'])
  })

  it('une conta d’obra s’ajoute aux coûts que rend la vue', async () => {
    etat.tables.depenses = [...DEPENSES, { id: 'conta:1', chantier_id: 'c-1', category: 'peage', amount: 100, origine: 'conta', date: '2030-01-14' }]
    await ouvrir()
    expect([rangees()[0][8], rangees()[0][9], rangees()[0][10]]).toEqual(['150', '2 200', '5 400'])
  })

  it('simulateur : jours de retard, et ouvriers payés sur les jours pointés', async () => {
    const vue = await ouvrir()
    fireEvent.click(screen.getByText('Chantier Alpha'))
    const [jours, ouvriers] = screen.getAllByRole('slider')
    fireEvent.change(jours, { target: { value: '2' } })
    fireEvent.change(ouvriers, { target: { value: '1' } })
    // 2 × 480 ; 8 h × 25 € × 1,4 × 5 jours pointés.
    const alertes = Array.from(vue.container.querySelectorAll('.v5-al')).map(lu)
    expect(alertes.slice(-3)).toEqual(['Perte par jour de retard: -480 €', '2j retard = -960 €', '+1 ouvriers = -1 400 €'])
    expect(cartes(vue).pop()).toBe('Nouveau bénéfice3 140 €Marge: 31.4%')
    fireEvent.click(screen.getAllByText('Chantier Alpha')[0])
    expect(screen.queryAllByRole('slider')).toHaveLength(0)
  })
})

describe('profil fiscal', () => {
  it('coût du gérant : salaire chargé, amortissements et ancienne liste de frais fixes', async () => {
    const vue = await ouvrir(/Profil patron/)
    expect(cartes(vue)).toEqual(['Coût réel mensuel du patronSalaire déclaré2 000 € netCoût chargé (cotisations incluses)3 800 €Amortissements100 €Frais fixes100 €TOTAL mensuel à couvrir4 000 €Par jour ouvré (22j)182 €'])
  })

  it('chaque frappe part au serveur, champ par champ', async () => {
    await ouvrir(/Profil patron/)
    const champ = (libelle: RegExp) => screen.getByText(libelle).parentElement?.querySelector('input, select') as HTMLInputElement
    const saisies: [RegExp, string][] = [
      [/^Salaire mensuel/, '2500'], [/^Type de salaire/, 'brut'], [/^Cotisations patronales/, '40'], [/^Régime de TVA/, 'franchise'], [/^Taux IS/, '15'],
      [/^Amortissements mensuels/, '200'], [/^Objectif de marge/, '35'], [/^Type de société/, 'sas'],
    ]
    for (const [libelle, value] of saisies) await act(async () => { fireEvent.change(champ(libelle), { target: { value } }) })
    expect(envois.map(({ table, action }) => `${String(table)} ${String(action)}`)).toEqual(saisies.map(() => 'settings_btp upsert_settings'))
    expect(envois.map(({ data }) => data)).toEqual([
      expect.objectContaining({ salaire_patron_mensuel: 2500 }), expect.objectContaining({ salaire_patron_type: 'brut' }), expect.objectContaining({ taux_cotisations_patron: 40 }),
      expect.objectContaining({ regime_tva: 'franchise' }), expect.objectContaining({ taux_is: 15 }), expect.objectContaining({ amortissements_mensuels: 200 }),
      expect.objectContaining({ objectif_marge_pct: 35 }), expect.objectContaining({ statut_juridique: 'sas' }),
    ])
  })
})

describe('coûts de l’équipe', () => {
  it('coût et charges de la fiche, sinon ceux des réglages ; les inactifs sont listés', async () => {
    await ouvrir(/Coûts équipe/)
    expect(rangees()).toEqual([
      ['Alix Un', 'ouvrier', 'cdi', '20 €', '50%', '15 €', '30,00 €', '255 €'],
      ['Bao Deux', 'chef_chantier', 'cdd', '25 €', '40%', '—', '35,00 €', '280 €'],
    ])
    cleanup()
    etat.tables.membres = []
    await ouvrir(/Coûts équipe/)
    expect(screen.getByText('Ajoutez des employés dans "Équipes"')).toBeInTheDocument()
  })
})

describe('frais fixes', () => {
  it('groupes, total ramené au mois et par jour ouvré ; décennale réclamée en France, assurance RC au Portugal', async () => {
    const vue = await ouvrir(/Frais fixes/)
    expect(Array.from(vue.container.querySelectorAll('.frais-ligne')).map(lu)).toEqual([
      'Assurancerc_proannuel1 200 €/an', 'Localloyermensuel900 €/mois', 'Comptablecomptabilitetrimestriel300 €/trim.',
    ])
    expect(cartes(vue)).toEqual(['TOTAL mensuel1 100 € / moisPar jour ouvré (÷22)50 € / jour'])
    expect(Array.from(vue.container.querySelectorAll('.v5-al')).map(lu)).toEqual(["Tu n'as pas renseigné d'assurance décennale. C'est obligatoire en BTP."])
    cleanup()
    etat.tables.charges_fixes = []
    const portugaise = await ouvrir(/Frais fixes/, 'PT')
    expect(Array.from(portugaise.container.querySelectorAll('.v5-al')).map(lu)).toEqual(['Seguro de responsabilidade civil não registado: recomendado na construção.'])
    expect(screen.getByText('Aucun frais enregistré')).toBeInTheDocument()
  })

  it('suppression : envoyée une fois, la ligne disparaît sans relire la liste', async () => {
    const vue = await ouvrir(/Frais fixes/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer ce frais' })[1])
    await waitFor(() => expect(vue.container.querySelectorAll('.frais-ligne')).toHaveLength(2))
    expect(envois).toEqual([{ table: 'charges_fixes', action: 'delete', id: 'f-1' }])
  })
})

describe('lectures', () => {
  it('une liste refusée : les autres s’affichent, un message le dit', async () => {
    etat.refusees.add('membres')
    const vue = await ouvrir()
    expect(cartes(vue)).toHaveLength(8)
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('chargées'), { id: 'btp-chargement' })
  })

  it('une liste coupée par le serveur : un message le dit', async () => {
    etat.extra.rentabilite = { plafondsAtteints: { rentabilite: 100 } }
    await ouvrir()
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('100 chantiers'), expect.anything())
  })

  it('aucun chantier : l’état vide, sans tableau ni Léa', async () => {
    etat.tables.rentabilite = []
    const vue = await ouvrir()
    expect(screen.getByText('Aucune donnée')).toBeInTheDocument()
    expect(vue.container.querySelector('table, .compta-lea-role')).toBeNull()
  })
})
