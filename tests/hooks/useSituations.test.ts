// tests/hooks/useSituations.test.ts
//
// Situations de travaux (hooks/dashboard/useSituations.ts) : ce que le design final lui demande en plus de l'écran actuel.
// Ce sont des montants facturés : un poste ajouté ne doit jamais effacer celui qu'un collègue vient d'ajouter.
// L'écran actuel a ses essais (tests/components/situations-travaux-ecran.test.tsx).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: vi.fn() } } }))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }))

import { useSituations } from '@/hooks/dashboard/useSituations'

const poste = (nom: string) => ({ poste: nom, quantite: 2, unite: 'u', prixUnit: 10, avancement: 50 })
const ligne = (id: string, plus: Record<string, unknown> = {}) => ({
  id, chantier_id: 'o1', chantier: 'Obra Exemple', client: 'Cliente A', numero: 1, date: '2026-11-02', montant_marche: 1000, statut: 'envoyée', travaux: [poste('Premier')], ...plus,
})
const SAISIE = { chantier_id: 'o1', chantier: 'Obra Exemple', client: 'Cliente A', montantMarche: 1000 }

/** Table du serveur simulé ; `panne` fait échouer les lectures, `refus` les écritures. */
let table: Record<string, unknown>[]
let panne: boolean
let refus: boolean
let coupee: boolean
const envois = vi.fn<(envoi: { id?: string; data: Record<string, unknown> }) => void>()
const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
/** Les postes voyagent en JSON dans l'envoi. */
const lus = (valeur: unknown) => (typeof valeur === 'string' ? JSON.parse(valeur) : valeur) as unknown[]
const postesEnvoyes = () => lus(envois.mock.lastCall?.[0].data.travaux)

function ecrire(envoi: { id?: string; data: Record<string, unknown> }): Response {
  envois(envoi)
  if (refus) return reponse({ error: 'Refusé.' }, 400)
  if (!envoi.id) {
    const row = { id: 'nouvelle', ...envoi.data }
    table = [row, ...table]
    return reponse({ row }, 201)
  }
  table = table.map((l) => (l.id === envoi.id ? { ...l, ...envoi.data } : l))
  return reponse({ row: table.find((l) => l.id === envoi.id), success: true })
}

beforeEach(() => {
  table = [ligne('s1'), ligne('s2', { chantier_id: 'o2', chantier: 'Outra obra', travaux: [] })]
  panne = false
  refus = false
  coupee = false
  envois.mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    if (init?.method === 'POST') return ecrire(JSON.parse(String(init.body)))
    return panne ? reponse({ error: 'Indisponible.' }, 503) : reponse({ situations: table, ...(coupee && { plafondsAtteints: { situations: table.length } }) })
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

// Un compte par essai : les lectures sont gardées en cache par compte.
let rang = 0
async function ouvrir(relireAvantEcriture = true) {
  rang += 1
  const { result } = renderHook(() => useSituations({ userId: `fiche-${rang}`, authUserId: `compte-${rang}`, relireAvantEcriture }))
  expect([result.current.enLecture, result.current.lue]).toEqual([true, false])
  await waitFor(() => expect(result.current.enLecture).toBe(false))
  return result
}

describe('ajouter un poste', () => {
  it('garde celui qu’un collègue vient d’enregistrer, et le détail ouvert montre les deux', async () => {
    const ecran = await ouvrir()
    act(() => ecran.current.ouvrir(ecran.current.situations[0]))
    table = [ligne('s1', { travaux: [poste('Premier'), poste('Du collègue')] }), table[1]]
    expect(await act(() => ecran.current.ajouterPoste('s1', poste('Le mien')))).toBe('ajouté')
    expect(postesEnvoyes()).toEqual([poste('Premier'), poste('Du collègue'), poste('Le mien')])
    expect(ecran.current.ouverte?.travaux.map((p) => p.poste)).toEqual(['Premier', 'Du collègue', 'Le mien'])
  })

  it('liste illisible à ce moment-là : rien ne part, et le dire', async () => {
    const ecran = await ouvrir()
    panne = true
    expect(await act(() => ecran.current.ajouterPoste('s1', poste('Le mien')))).toBe('non relu')
    expect(envois).not.toHaveBeenCalled()
  })

  it('situation qui n’est plus dans la liste : rien ne part, et son détail se ferme', async () => {
    const ecran = await ouvrir()
    act(() => ecran.current.ouvrir(ecran.current.situations[0]))
    table = [table[1]]
    expect(await act(() => ecran.current.ajouterPoste('s1', poste('Le mien')))).toBe('disparue')
    expect(envois).not.toHaveBeenCalled()
    expect(ecran.current.ouverte).toBeNull()
  })

  it('refusé par le serveur : le détail ne change pas', async () => {
    const ecran = await ouvrir()
    act(() => ecran.current.ouvrir(ecran.current.situations[0]))
    refus = true
    expect(await act(() => ecran.current.ajouterPoste('s1', poste('Le mien')))).toBe('refusé')
    expect(ecran.current.ouverte?.travaux).toHaveLength(1)
  })

  it.each([null, 'illisible', { poste: 'seul' }])('ancienne fiche sans liste de postes (%j) : le poste devient le premier', async (travaux) => {
    table = [ligne('s1', { travaux })]
    const ecran = await ouvrir()
    expect(await act(() => ecran.current.ajouterPoste('s1', poste('Le mien')))).toBe('ajouté')
    expect(postesEnvoyes()).toEqual([poste('Le mien')])
  })

  it('l’écran actuel n’a pas l’option : il écrit sur la liste qu’il a, sans la relire', async () => {
    const ecran = await ouvrir(false)
    panne = true
    expect(await act(() => ecran.current.ajouterPoste('s1', poste('Le mien')))).toBe('ajouté')
    expect(postesEnvoyes()).toEqual([poste('Premier'), poste('Le mien')])
  })
})

describe('créer une situation', () => {
  it('prend le numéro qui suit la liste relue, et s’ouvre', async () => {
    const ecran = await ouvrir()
    table = [ligne('s3', { numero: 2 }), ...table]
    const creee = await act(() => ecran.current.creer(SAISIE))
    expect(envois.mock.lastCall?.[0].data).toMatchObject({ chantier_id: 'o1', chantier: 'Obra Exemple', client: 'Cliente A', montant_marche: 1000, numero: 3, statut: 'brouillon' })
    expect(postesEnvoyes()).toEqual([])
    expect([creee?.numero, ecran.current.ouverte?.id]).toEqual([3, 'nouvelle'])
  })

  it('liste illisible : aucun numéro ne se devine, rien ne part', async () => {
    const ecran = await ouvrir()
    panne = true
    expect(await act(() => ecran.current.creer(SAISIE))).toBeNull()
    expect(envois).not.toHaveBeenCalled()
  })
})

describe('changer d’étape', () => {
  it('n’envoie que l’étape ; le détail la montre une fois enregistrée, jamais après un refus', async () => {
    const ecran = await ouvrir()
    act(() => ecran.current.ouvrir(ecran.current.situations[0]))
    refus = true
    expect(await act(() => ecran.current.changerEtape('s1', 'payée'))).toBe(false)
    expect(ecran.current.ouverte?.statut).toBe('envoyée')
    refus = false
    expect(await act(() => ecran.current.changerEtape('s1', 'payée'))).toBe(true)
    expect(envois.mock.lastCall?.[0]).toMatchObject({ id: 's1', data: { statut: 'payée' } })
    expect(envois.mock.lastCall?.[0].data).not.toHaveProperty('travaux')
    expect(ecran.current.ouverte?.statut).toBe('payée')
  })
})

describe('liste lue, coupée ou non lue', () => {
  it('lecture ratée : liste inconnue', async () => {
    panne = true
    const ecran = await ouvrir()
    expect([ecran.current.lue, ecran.current.situations]).toEqual([false, []])
  })

  it('le serveur n’a rendu que les plus récentes', async () => {
    coupee = true
    const ecran = await ouvrir()
    expect([ecran.current.lue, ecran.current.coupee]).toEqual([true, true])
  })
})
