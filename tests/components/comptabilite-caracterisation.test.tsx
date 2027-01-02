/**
 * Comptabilité & Fiscalité (components/dashboard/ComptabiliteSection.tsx), écran partagé par l'artisan et la société : ce
 * qu'il montre, écrit et envoie, relevé avant que sa logique passe dans hooks/dashboard/useComptabilite.ts et
 * useAgentComptable.ts (design final, 26/12/2026). Ces attentes ne changent pas avec le déplacement.
 *
 * Le compte d'essai n'a aucune facture : l'écran compte alors les rendez-vous terminés. Avec des factures, voir
 * comptabilite-factures-d-abord.test.tsx.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'pt' | 'fr', jeton: 'jeton-d-essai' as string | null }))

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: etat.jeton ? { access_token: etat.jeton } : null } }) } },
}))
vi.mock('@/components/common/RobotAvatars', () => ({ LeaAvatar: () => null }))
vi.mock('@/components/dashboard/btp/DepensesParObra', () => ({ DepensesParObra: () => null }))

import ComptabiliteSection from '@/components/dashboard/ComptabiliteSection'
import type { Artisan, Booking, Service } from '@/lib/types'

const CLE = 'fixit_expenses_fiche-essai'
const RDV = [
  { id: 'r1', booking_date: '2031-05-06', status: 'completed', price_ttc: 2400, notes: 'Client: Alpha Essai | porte', services: { name: 'Pose' } },
  { id: 'r2', booking_date: '2031-04-02', status: 'completed', price_ttc: 600, notes: '', service_id: 's2' },
  { id: 'r3', booking_date: '2031-05-20', status: 'confirmed', price_ttc: 999 },
  { id: 'r4', booking_date: '2030-05-20', status: 'completed', price_ttc: 480 },
] as unknown as Booking[]
const DEPENSES = [
  { id: 'd1', label: 'Sacs', amount: 120, category: 'materiel', date: '2031-05-03', notes: 'dépôt' },
  { id: 'd2', label: 'Gazole', amount: '60', category: 'transport', date: '2031-04-28', notes: '' },
  { id: 'd3', label: 'Ancienne', amount: 40, category: 'autre', date: '2030-05-03', notes: '' },
]

type Role = 'pro_societe' | 'artisan'
const reponses = vi.fn()
const appels = () => reponses.mock.calls as Array<[string, RequestInit | undefined]>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2031, 4, 15, 10) })
  localStorage.clear()
  localStorage.setItem(CLE, JSON.stringify(DEPENSES))
  etat.locale = 'fr'
  etat.jeton = 'jeton-d-essai'
  Element.prototype.scrollIntoView = () => {}
  reponses.mockReset()
  reponses.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
  vi.stubGlobal('fetch', reponses)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const FICHES = {
  fr: { legal_form: 'SARL', language: 'fr', country: 'FR' },
  pt: { legal_form: 'Sociedade por Quotas (Lda.)', language: 'pt', country: 'PT' },
} as const

async function ouvrir(role: Role, langue: 'fr' | 'pt' = 'fr', navigateTo = vi.fn()) {
  etat.locale = langue
  const artisan = { id: 'fiche-essai', ...FICHES[langue] } as unknown as Artisan
  const services = [{ id: 's2', name: 'Peinture' }] as unknown as Service[]
  render(<ComptabiliteSection bookings={RDV} artisan={artisan} services={services} orgRole={role} navigateTo={navigateTo} />)
  await waitFor(() => expect(appels().some(([url]) => url === '/api/tva/settings')).toBe(true))
  await act(async () => { await Promise.resolve() })
  return navigateTo
}
/** Texte de l'écran, espaces insécables et fines ramenées à une espace. */
const ecrit = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const presser = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }))
const lues = () => JSON.parse(localStorage.getItem(CLE) ?? 'null') as Array<Record<string, unknown>>

describe('chiffres de la période', () => {
  it.each(['artisan', 'pro_societe'] as const)('%s : le mois en cours, puis le trimestre et l’année', async (role) => {
    await ouvrir(role)
    // Mai : 2 400 TTC, 2 000 HT, 120 de dépenses payées, soit 100 hors taxe (la fiche facture la TVA, 29/12/2026).
    expect(ecrit()).toMatch(/taxes? ?TTC2 400,00 €1 intervention|TTC2 400,00 €/)
    expect(ecrit()).toContain('2 000,00 €TVA : 400,00 €')
    expect(ecrit()).toContain('1 900,00 €avant impôts')
    presser('Trimestre')
    expect(ecrit()).toContain('2 500,00 €TVA : 500,00 €')
    expect(ecrit()).toContain('2 350,00 €avant impôts')
    presser('T1 (Jan-Mars)')
    expect(ecrit()).toContain('0,00 €avant impôts')
    presser('Année')
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2030' } })
    expect(ecrit()).toContain('400,00 €TVA : 80,00 €')
    expect(ecrit()).toContain('366,67 €avant impôts')
  })

  it('en portugais : IVA de 23 %', async () => {
    await ouvrir('pro_societe', 'pt')
    expect(ecrit()).toMatch(/1951,22 €IVA: 448,78 €/)
  })

  it.each([
    // Année 2031 : 2 500 HT moins les 180 de dépenses de l'année (150 hors taxe), et plus seulement celles du mois ouvert (29/12/2026).
    ['pro_societe', 'fr', '352,50'],
    ['artisan', 'fr', '530,00'],
    // 2 439,02 HT, moins 180 (146,34 hors taxe) : IRC réduit de l'année.
    ['pro_societe', 'pt', '343,90'],
    ['artisan', 'pt', '365,37'],
  ] as const)('impôt ou cotisations, %s en %s', async (role, langue, attendu) => {
    await ouvrir(role, langue)
    presser(langue === 'pt' ? 'Declaração' : 'Déclaration')
    expect(ecrit()).toContain(`${attendu} €`)
  })
})

describe('dépenses gardées par ce navigateur', () => {
  it.each(['artisan', 'pro_societe'] as const)('%s : une dépense s’ajoute à la suite, une autre se supprime', async (role) => {
    await ouvrir(role)
    presser('Dépenses')
    presser(/Ajouter une charge/)
    const [recherche, description] = screen.getAllByRole('textbox')
    expect(recherche).toBeTruthy()
    fireEvent.change(description, { target: { value: 'Vis' } })
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12.5' } })
    presser(/^(Enregistrer|Ajouter|Sauvegarder)$/)
    expect(lues()).toHaveLength(4)
    expect(lues().slice(0, 3)).toEqual(DEPENSES)
    expect(lues()[3]).toEqual({ id: String(Date.now()), label: 'Vis', amount: 12.5, category: 'materiel', date: '2031-05-15', notes: '' })
    const ligne = screen.getByText('Sacs').closest('tr') as HTMLElement
    fireEvent.click(within(ligne).getByRole('button'))
    expect(lues().map(({ id }) => id)).toEqual(['d2', 'd3', String(Date.now())])
  })

  it('recherche et catégorie filtrent la liste', async () => {
    await ouvrir('artisan')
    presser('Dépenses')
    presser('Trimestre')
    expect(screen.getByText('Gazole')).toBeTruthy()
    const filtres = screen.getAllByRole('combobox')
    fireEvent.change(filtres[filtres.length - 1], { target: { value: 'transport' } })
    expect(screen.queryByText('Sacs')).toBeNull()
    fireEvent.change(filtres[filtres.length - 1], { target: { value: 'all' } })
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'dépôt' } })
    expect(screen.getByText('Sacs')).toBeTruthy()
    expect(screen.queryByText('Gazole')).toBeNull()
  })

  it('une copie illisible ouvre un écran vide', async () => {
    localStorage.setItem(CLE, '{abîmé')
    await ouvrir('artisan')
    expect(ecrit()).toContain('0 dépense(s)')
  })
})

describe('TVA', () => {
  it('le fichier de la TVA : les montants de la période', async () => {
    let contenu: Blob | undefined
    const { createObjectURL, revokeObjectURL } = URL
    URL.createObjectURL = (blob) => { contenu = blob as Blob; return 'blob:essai' }
    URL.revokeObjectURL = () => {}
    const noms: string[] = []
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { noms.push(this.download) })
    try {
      await ouvrir('pro_societe')
      presser('Déclaration')
      presser(/Télécharger CSV/)
      expect(noms).toEqual(['tva-2031-05.csv'])
      const texte = await new Promise((fin) => {
        const lecteur = new FileReader()
        lecteur.onload = () => fin(lecteur.result)
        lecteur.readAsText(contenu as Blob)
      })
      expect(texte).toBe('Période,Montant\nCA TTC Mai 2031,2400.00\nCA HT Mai 2031,2000.00\nTVA collectée,400.00\nTVA déductible,20.00\nSolde TVA,380.00')
    } finally {
      clic.mockRestore()
      Object.assign(URL, { createObjectURL, revokeObjectURL })
    }
  })

  it('« Activer la TVA automatiquement » : lue, puis envoyée', async () => {
    reponses.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => (url === '/api/tva/settings' ? { tva_auto_activate: true } : {}) }))
    await ouvrir('artisan')
    presser('Déclaration')
    const bouton = document.querySelector('button[aria-pressed]') as HTMLButtonElement
    await waitFor(() => expect(bouton.getAttribute('aria-pressed')).toBe('true'))
    fireEvent.click(bouton)
    await waitFor(() => expect(bouton.getAttribute('aria-pressed')).toBe('false'))
    const envoi = appels().find(([, init]) => init?.method === 'PATCH')
    expect(envoi?.[0]).toBe('/api/tva/settings')
    expect(JSON.parse(String(envoi?.[1]?.body))).toEqual({ tva_auto_activate: false })
  })

  it('« Nouvelle facture » mène aux factures', async () => {
    const aller = await ouvrir('artisan')
    presser('Revenus')
    presser(/Nouvelle facture/)
    expect(aller).toHaveBeenCalledWith('factures')
  })
})

describe('Léa', () => {
  const questions = () => appels().filter(([url]) => url === '/api/comptable-ai')
  const demander = (texte: string) => {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: texte } })
    presser(/Envoyer|Enviar/)
  }

  it.each(['artisan', 'pro_societe'] as const)('%s : tout ce que la question emporte', async (role) => {
    reponses.mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => (url === '/api/comptable-ai' ? { response: 'Réponse **une**' } : {}) }))
    await ouvrir(role)
    presser('Assistant IA')
    demander('  Première question ')
    await screen.findByText('une')
    demander('Deuxième')
    await waitFor(() => expect(questions()).toHaveLength(2))
    const [premier, second] = questions().map(([, init]) => JSON.parse(String(init?.body)))
    expect(questions()[0][1]?.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer jeton-d-essai' })
    expect(premier).toEqual({
      message: 'Première question', locale: 'fr', conversationHistory: [],
      financialContext: {
        country: 'FR', locale: 'fr', legalForm: 'SARL', orgRole: role, annualCA: 3000, annualCAHT: 2500, completedCount: 2, tvaCollectee: 500, factureLaTva: true, avgMonthlyCA: 600,
        totalExpenses: 150, expenseCategories: { materiel: 100, transport: 50, autre: 33.33 }, quarterData: [0, 2500, 0, 0],
        allBookings: [
          { ...RDV[0], price_ht: 2000, clientName: 'Alpha Essai', serviceName: 'Pose' },
          { ...RDV[1], price_ht: 500, clientName: 'Client', serviceName: 'Peinture' },
          { ...RDV[2], price_ht: 832.5, clientName: 'Client', serviceName: 'Intervention' },
          { ...RDV[3], price_ht: 400, clientName: 'Client', serviceName: 'Intervention' },
        ],
        // Ce que coûte chaque dépense, et le mot qui le dit.
        allExpenses: [
          { ...DEPENSES[0], amount: 100, notes: 'montant hors taxe · dépôt' }, { ...DEPENSES[1], amount: 50, notes: 'montant hors taxe' },
          { ...DEPENSES[2], amount: 33.33, notes: 'montant hors taxe' },
        ], teamPayroll: [], masseSalariale: 0,
      },
    })
    expect(second.conversationHistory).toEqual([
      { role: 'user', content: 'Première question' }, { role: 'assistant', content: 'Réponse **une**' },
    ])
  })

  it.each([
    [401, {}, /Session expirée\. Reconnectez-vous/],
    [429, {}, /Trop de requêtes/],
    [500, {}, /Erreur serveur \(500\)/],
    [403, { error: 'Votre rôle ne le permet pas' }, /rôle ne le permet pas|Erreur serveur \(403\)/],
  ])('refus %i : la raison dans la conversation', async (status, corps, attendu) => {
    reponses.mockImplementation(async (url: string) => (url === '/api/comptable-ai'
      ? { ok: false, status, json: async () => corps, clone() { return this } } : { ok: true, status: 200, json: async () => ({}) }))
    await ouvrir('pro_societe')
    presser('Assistant IA')
    demander('Bonjour')
    expect(await screen.findByText(attendu)).toBeTruthy()
  })

  it('réseau coupé, session finie, réponse vide', async () => {
    let suite: () => Promise<unknown> = async () => { throw new TypeError('coupé') }
    reponses.mockImplementation(async (url: string) => (url === '/api/comptable-ai' ? suite() : { ok: true, status: 200, json: async () => ({}) }))
    await ouvrir('artisan', 'pt')
    presser('Assistente IA')
    demander('Bom dia')
    expect(await screen.findByText(/Erro de ligação/)).toBeTruthy()
    suite = async () => ({ ok: true, status: 200, json: async () => ({}) })
    demander('Outra vez')
    expect(await screen.findByText(/Não foi possível gerar uma resposta/)).toBeTruthy()
    etat.jeton = null
    demander('Ainda')
    expect(await screen.findByText(/Por favor, reconecte-se/)).toBeTruthy()
    presser(/Nova conversa/)
    expect(screen.queryByText('Bom dia')).toBeNull()
  })

  it('une question fréquente part telle quelle', async () => {
    await ouvrir('pro_societe')
    presser('Assistant IA')
    presser(/Prochaines obligations fiscales/)
    await waitFor(() => expect(questions()).toHaveLength(1))
    expect(JSON.parse(String(questions()[0][1]?.body)).message).toBe('📅 Prochaines obligations fiscales ?')
  })
})
