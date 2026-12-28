// tests/components/retenues-garantie-ecran.test.tsx
//
// Écran « Retenues de garantie » actuel (components/dashboard/btp/RetenuesGarantieSection.tsx). Écrits le 24/12/2026 sur
// l'ancien code, avant de sortir sa logique dans hooks/dashboard/useRetenues.ts, pour prouver que rien ne change :
// lecture, totaux, libérations proches, envois exacts au serveur, formulaire remis à zéro. La création refusée a déjà
// son essai (btp-ecrans-echec-enregistrement), les textes portugais aussi (i18n-pt-modules-btp-2).
// Les cas « comme aujourd'hui » figent un comportement connu, pas un souhait.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: 'tok' } } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } })),
    },
  },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { RetenuesGarantieSection } from '@/components/dashboard/btp/RetenuesGarantieSection'
import { prefetchBTPTables } from '@/lib/hooks/use-btp-data'
import { LanguageProvider } from '@/lib/i18n/context'
import { dansLeFuseau } from '../helpers/fuseau'

type Ligne = Record<string, unknown>
const CHANTIER = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const retenue = (id: string, plus: Ligne = {}): Ligne => ({
  id, chantier_id: null, chantier: `Obra ${id}`, client: 'Cliente A', montant_marche: 20000, taux_retenue: 5, montant_retenu: 1000,
  date_fin_travaux: '2026-06-30', date_liberation: null, statut: 'active', caution: false, ...plus,
})

/** Lignes en base, lues et écrites par le serveur simulé. */
let base: { chantiers: Ligne[]; retenues: Ligne[] }
let envois: Array<{ table: string; action: string; id?: string; data?: Ligne }>
let lectures: string[]
let refuser: boolean

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })
function ecrire({ action, id, data }: (typeof envois)[number]) {
  if (refuser) return json({ error: 'Refusé.' }, 500)
  const ligne = action === 'update' ? { ...base.retenues.find(r => r.id === id), ...data } : { id: 'neuve', ...data }
  base.retenues = action === 'update' ? base.retenues.map(r => (r.id === id ? ligne : r)) : [ligne, ...base.retenues]
  return json({ row: ligne }, 201)
}

// Un compte par rendu : le hook garde ses lectures en cache par compte.
let comptes = 0
const compte = () => { comptes += 1; return { userId: `fiche-${comptes}`, authUserId: `compte-${comptes}` } }
const monter = (props: { orgRole?: string; userId?: string; authUserId?: string } = {}, langue: 'fr' | 'pt' = 'fr') => render(
  <LanguageProvider initialLocale={langue}><RetenuesGarantieSection orgRole="pro_societe" {...compte()} {...props} /></LanguageProvider>,
)
/** Texte de chaque case, bouton compris, de chaque ligne du tableau. */
const lignes = () => [...document.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent))
/** Nombre d'euros comme l'écran l'écrit. */
const euros = (montant: number, locale = 'fr-FR') => `${montant.toLocaleString(locale)} €`
const envoi = async () => { await waitFor(() => expect(envois).toHaveLength(1)); return envois[0] }

beforeEach(() => {
  base = { chantiers: [{ id: CHANTIER, titre: 'Villa Exemple', client: 'Cliente B', statut: 'En cours' }], retenues: [] }
  envois = []
  lectures = []
  refuser = false
  localStorage.clear()
  vi.mocked(toast.error).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.method === 'POST') {
      const corps = JSON.parse(String(init.body))
      envois.push(corps)
      return ecrire(corps)
    }
    const table = new URL(String(url), 'https://vitfix.io').searchParams.get('table') as keyof typeof base
    lectures.push(table)
    return json({ [table]: base[table] })
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Retenues : lecture', () => {
  it('« Chargement... » et « aucune retenue » d’abord, comme aujourd’hui, puis la liste dans l’ordre du serveur', async () => {
    base.retenues = [
      retenue('b', { montant_marche: 48250.5, montant_retenu: 2412.53, statut: 'mainlevée_demandée' }),
      retenue('a', { date_fin_travaux: null }), retenue('c', { statut: 'libérée' }), retenue('d', { statut: 'autre' }),
    ]
    monter()
    expect(document.body.textContent).toContain('Chargement...')
    expect(document.body.textContent).toContain('Aucune retenue')
    await waitFor(() => expect(lignes()).toHaveLength(4))
    expect(document.body.textContent).not.toContain('Chargement...')
    expect(lignes()).toEqual([
      ['Obra b', 'Cliente A', euros(48250.5), euros(2412.53), '30/06/2026', 'Mainlevée demandée', 'Libérer'],
      ['Obra a', 'Cliente A', euros(20000), euros(1000), '—', 'En cours', 'Demander mainlevée'],
      ['Obra c', 'Cliente A', euros(20000), euros(1000), '30/06/2026', 'Libérée', ''],
      ['Obra d', 'Cliente A', euros(20000), euros(1000), '30/06/2026', 'autre', ''],
    ])
  })

  it('liste préchargée sous l’identifiant du compte : aucune nouvelle lecture', async () => {
    base.retenues = [retenue('a')]
    await prefetchBTPTables(['retenues'], 'compte-precharge')
    monter({ authUserId: 'compte-precharge' })
    expect(lignes()).toHaveLength(1)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(lectures).toEqual(['retenues'])
  })

  it('anciennes retenues gardées dans le navigateur sous l’identifiant de la fiche : reprises quand la base est vide', async () => {
    const ancienne = { id: 'locale', chantier: 'Obra ancienne', client: 'Cliente C', montantMarche: 100, tauxRetenue: 5, montantRetenu: 5, statut: 'active' }
    localStorage.setItem('retenues_fiche-ancienne', JSON.stringify([ancienne]))
    monter({ userId: 'fiche-ancienne' })
    expect(await envoi()).toMatchObject({ table: 'retenues_btp', action: 'import', data: [{ chantier: 'Obra ancienne', montant_retenu: 5 }] })
  })
})

describe('Retenues : les deux cartes', () => {
  dansLeFuseau('Europe/Paris')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24, 10, 0) }) })
  const cartes = () => [...document.querySelectorAll('.v5-kpi, .v22-card')].slice(0, 2)
    .map(carte => [...carte.children].slice(1).map(ligne => ligne.textContent))

  it.each(['pro_societe', 'pro_gestionnaire'])('%s : retenues en cours, et libérations des 90 prochains jours à la place du total libéré', async (orgRole) => {
    base.retenues = [
      retenue('hier', { date_fin_travaux: '2025-12-23' }),
      // Libérable aujourd'hui : à 10 h, la date (minuit UTC) est déjà passée, comme aujourd'hui.
      retenue('jour-meme', { date_fin_travaux: '2025-12-24' }),
      retenue('demain', { date_fin_travaux: '2025-12-25', montant_retenu: 0.1 }),
      retenue('dans-90-jours', { date_fin_travaux: '2026-03-24', montant_retenu: 0.2 }),
      retenue('dans-91-jours', { date_fin_travaux: '2026-03-25' }),
      retenue('sans-date', { date_fin_travaux: null }),
      retenue('demandee', { date_fin_travaux: '2026-01-15', statut: 'mainlevée_demandée' }),
      retenue('liberee', { date_fin_travaux: '2026-01-15', statut: 'libérée' }),
    ]
    monter({ orgRole })
    await waitFor(() => expect(lignes()).toHaveLength(8))
    expect(cartes()).toEqual([
      [euros(4000.3), 'Chantiers concernés: 6'],
      [`${(0.1 + 0.2).toLocaleString('fr-FR')} €`, 'Obra demain, Obra dans-90-jours'],
    ])
  })

  it.each([
    ['fr', 'pro_societe', 'fr-FR', '2 chantier(s)'], ['pt', 'pro_gestionnaire', 'pt-PT', '2 obra(s)'],
  ] as const)('%s, %s : sans libération proche, le total libéré', async (langue, orgRole, locale, nombre) => {
    base.retenues = [
      retenue('a', { statut: 'libérée', montant_retenu: 12500.75 }), retenue('b', { statut: 'libérée' }),
      retenue('c', { statut: 'mainlevée_demandée' }),
    ]
    monter({ orgRole }, langue)
    await waitFor(() => expect(lignes()).toHaveLength(3))
    expect(cartes().map(([montant]) => montant)).toEqual([euros(0, locale), euros(13500.75, locale)])
    expect(cartes()[1][1]).toBe(nombre)
  })
})

describe('Retenues : création', () => {
  /** Client, montant du marché, taux, fin des travaux, caution bancaire. */
  const champs = () => [...document.querySelectorAll<HTMLInputElement>('.v5-fr input')]
  const saisir = (rang: number, value: string) => fireEvent.change(champs()[rang], { target: { value } })
  const chantier = () => document.querySelector('.v5-fr select') as HTMLSelectElement
  const saisie = () => [chantier().value, ...champs().slice(0, 4).map(champ => champ.value), champs()[4].checked]
  const VIDE = ['', '', '0', '5', '', false]
  const enregistrer = () => screen.getByRole('button', { name: 'Enregistrer' })
  const ouvrirLeFormulaire = async () => {
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Nouvelle retenue' }))
    await screen.findByRole('option', { name: /Villa Exemple/ })
  }

  it('champs obligatoires, montant annoncé, envoi exact, puis formulaire fermé et vide', async () => {
    await ouvrirLeFormulaire()
    expect(saisie()).toEqual(VIDE)
    expect(document.querySelector('.v5-al')).toBeNull()
    for (const [rang, valeur] of [[0, 'Cliente D'], [1, '12000'], [3, '2026-12-01']] as const) saisir(rang, valeur)
    expect(enregistrer()).toBeDisabled()
    fireEvent.change(chantier(), { target: { value: CHANTIER } })
    expect(saisie()[1]).toBe('Cliente B')
    expect(enregistrer()).toBeEnabled()
    // Chantier, client, montant positif et fin des travaux : sans l'un d'eux, rien ne part.
    for (const [rang, manque, rempli] of [[0, '', 'Cliente D'], [1, '0', '1'], [1, '-1', '12000'], [3, '', '2026-12-01']] as const) {
      saisir(rang, manque)
      expect(enregistrer()).toBeDisabled()
      saisir(rang, rempli)
      expect(enregistrer()).toBeEnabled()
    }
    saisir(2, '7.5')
    fireEvent.click(champs()[4])
    expect(document.querySelector('.v5-al strong')?.textContent).toBe(euros(900))

    fireEvent.click(enregistrer())
    expect(await envoi()).toEqual({
      table: 'retenues_btp', action: 'insert',
      data: {
        chantier_id: CHANTIER, chantier: 'Villa Exemple', client: 'Cliente D', montant_marche: 12000, taux_retenue: 7.5, montant_retenu: 900,
        date_fin_travaux: '2026-12-01', date_liberation: null, statut: 'active', caution: true,
      },
    })
    await waitFor(() => expect(chantier()).toBeNull())
    expect(lignes()[0].slice(0, 4)).toEqual(['Villa Exemple', 'Cliente D', euros(12000), euros(900)])
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle retenue' }))
    expect(saisie()).toEqual(VIDE)
  })

  it('« Annuler » garde la saisie ; un taux vide est enregistré à 0 %, comme aujourd’hui', async () => {
    await ouvrirLeFormulaire()
    fireEvent.change(chantier(), { target: { value: CHANTIER } })
    saisir(1, '12000')
    saisir(2, '')
    saisir(3, '2026-12-01')
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(chantier()).toBeNull()
    expect(envois).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle retenue' }))
    expect(saisie()).toEqual([CHANTIER, 'Cliente B', '12000', '0', '2026-12-01', false])
    fireEvent.click(enregistrer())
    expect((await envoi()).data).toMatchObject({ taux_retenue: 0, montant_retenu: 0 })
  })
})

describe('Retenues : statut', () => {
  dansLeFuseau('Europe/Paris')
  // 0 h 30 à Paris : la veille en heure universelle.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24, 0, 30) }) })

  it.each([
    ['active', 'Demander mainlevée', { date_liberation: null, statut: 'mainlevée_demandée' }, 'Mainlevée demandée'],
    ['mainlevée_demandée', 'Libérer', { date_liberation: '2026-12-24', statut: 'libérée' }, 'Libérée'],
  ])('%s : « %s » n’envoie que le statut et la date du jour', async (statut, bouton, data, libelle) => {
    base.retenues = [retenue('a', { statut })]
    monter()
    fireEvent.click(await screen.findByRole('button', { name: bouton }))
    expect(await envoi()).toEqual({ table: 'retenues_btp', action: 'update', id: 'a', data })
    await waitFor(() => expect(lignes()[0][5]).toBe(libelle))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('refus du serveur : message, et la ligne garde son statut', async () => {
    base.retenues = [retenue('a')]
    refuser = true
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Demander mainlevée' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(lignes()[0].slice(5)).toEqual(['En cours', 'Demander mainlevée'])
  })
})
