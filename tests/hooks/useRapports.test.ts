/**
 * useRapports : ce qu'il rend de plus que ce que l'écran actuel montre (tests/components/rapports-*.test.tsx) et dont
 * l'écran du design final a besoin : l'état de la lecture, le résultat de chaque action, la fenêtre laissée ouverte.
 * Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Booking, Service } from '@/lib/types'
import {
  FICHE, ID_NOUVEAU, UUID_A, laisserRepondre, preparerRapports, ranger, ranges, rapportRange, session, simulerRoutes, terminerRapports,
  type Routes,
} from '../helpers/ecran-rapports-simule'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

vi.mock('@/lib/supabase', async () => (await import('../helpers/ecran-rapports-simule')).supabaseRapports())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions('pt'))
vi.mock('@/lib/rapport-pdf', () => ({ generateRapportPDF: vi.fn() }))

import { toast } from 'sonner'
import { generateRapportPDF } from '@/lib/rapport-pdf'
import { useRapports, type RapportsDuCompte } from '@/hooks/dashboard/useRapports'

const SOCIETE = 'pro_societe'
const bookings = [{ id: 'b1', status: 'confirmed', notes: 'Client: Mme Exemple | Tel: 0611111111' }] as Booking[]
const services = [{ id: 's1', name: 'Plomberie' }] as Service[]

/** Le hook d'un compte, une fois ses lectures finies. */
async function ouvrir(orgRole = SOCIETE, routes: Partial<Routes> = {}) {
  const appels = simulerRoutes(routes)
  const { result: hook } = renderHook(() => useRapports({ artisan: FICHE, bookings, services, orgRole }))
  await laisserRepondre()
  return { hook, ecritures: () => appels.filter(([appel]) => appel.startsWith('POST')).map(([, corps]) => corps as Record<string, unknown>) }
}

/** Lance une action de l'écran et rend son résultat, une fois tout arrivé. */
async function faire<T>(hook: { current: RapportsDuCompte }, action: (rapports: RapportsDuCompte) => Promise<T>): Promise<T> {
  const resultat = action(hook.current)
  await laisserRepondre()
  return resultat
}

/** Fenêtre d'un rapport neuf, prête à être enregistrée. */
function saisirNouveau(hook: { current: RapportsDuCompte }) {
  act(() => hook.current.ouvrirNouveau())
  act(() => hook.current.saisir({ clientName: 'Mme Exemple', motif: 'Fuite' }))
}

beforeEach(preparerRapports)
afterEach(terminerRapports)

it.each([
  ['rendus', 'faite', { rapports: { rapports: [] } }],
  ['trop nombreux', 'incomplète', { rapports: { rapports: [], plafondsAtteints: { rapports: 500 } } }],
  ['refusés', 'en échec', { rapports: 'refus' }],
  ['demandés réseau coupé', 'en échec', { rapports: 'coupure' }],
  ['demandés sans être connecté', 'en échec', {}],
] as const)('rapports %s : lecture %s', async (cas, attendue, routes) => {
  session.connecte = !cas.includes('connecté')
  simulerRoutes(routes)
  const { result: hook } = renderHook(() => useRapports({ artisan: FICHE, bookings, services, orgRole: SOCIETE }))
  expect(hook.current.lecture).toBe('en cours')
  await laisserRepondre()
  expect(hook.current.lecture).toBe(attendue)
})

describe('enregistrer', () => {
  it('société : le rapport rendu porte l’identifiant de la base ; fenêtre laissée ouverte, un second enregistrement le modifie', async () => {
    const { hook, ecritures } = await ouvrir(SOCIETE, { ecriture: { row: { id: UUID_A } } })
    saisirNouveau(hook)
    expect(hook.current.formulaireComplet).toBe(true)
    const premier = await faire(hook, (r) => r.enregistrer())
    expect(premier).toMatchObject({ reussi: true, rapport: { id: UUID_A, clientName: 'Mme Exemple', travaux: [] } })
    expect(hook.current).toMatchObject({ formulaireOuvert: true, idModifie: UUID_A })

    // « Télécharger » depuis la fenêtre : le rapport qui vient d'être enregistré.
    expect(await faire(hook, (r) => r.telechargerPdf(premier.rapport))).toBe(true)
    expect(generateRapportPDF).toHaveBeenCalledWith(premier.rapport, [], 'pt-PT', SOCIETE, undefined)

    act(() => hook.current.saisir({ motif: 'Fuite réparée' }))
    expect(await faire(hook, (r) => r.enregistrer())).toMatchObject({ reussi: true, rapport: { id: UUID_A } })
    expect(ecritures().map((e) => [e.action, e.id])).toEqual([['insert', undefined], ['update', UUID_A]])
    expect(ranges().map((r) => [r.id, r.motif])).toEqual([[UUID_A, 'Fuite réparée']])
    act(() => hook.current.fermerFormulaire())
    expect(hook.current.formulaireOuvert).toBe(false)
  })

  it('société, second enregistrement avant la réponse du premier : une seule création, et l’identifiant de la base', async () => {
    const { hook, ecritures } = await ouvrir(SOCIETE, { ecriture: { row: { id: UUID_A } } })
    saisirNouveau(hook)
    act(() => { void hook.current.enregistrer() })
    expect(hook.current.idModifie).toBe(ID_NOUVEAU)
    expect(await faire(hook, (r) => r.enregistrer())).toMatchObject({ reussi: true, rapport: { id: UUID_A } })
    expect(ecritures().map((e) => [e.action, e.id])).toEqual([['insert', undefined], ['update', UUID_A]])
    expect(ranges().map((r) => r.id)).toEqual([UUID_A])
  })

  it.each(['refus', 'coupure'] as const)('société, %s : gardé sur l’appareil, mais pas réussi', async (ecriture) => {
    vi.mocked(toast.error).mockClear()
    const { hook } = await ouvrir(SOCIETE, { ecriture })
    saisirNouveau(hook)
    expect(await faire(hook, (r) => r.enregistrer())).toMatchObject({ reussi: false, rapport: { id: ID_NOUVEAU } })
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(ranges()).toHaveLength(1)
  })

  it('artisan : réussi dès que le navigateur l’a gardé ; stockage plein, non', async () => {
    const { hook } = await ouvrir('artisan')
    saisirNouveau(hook)
    expect(await faire(hook, (r) => r.enregistrer())).toMatchObject({ reussi: true, rapport: { id: ID_NOUVEAU } })
    remplirLeStockage()
    act(() => hook.current.saisir({ observations: 'Trop long pour ce qui reste' }))
    expect(await faire(hook, (r) => r.enregistrer())).toMatchObject({ reussi: false })
  })
})

it('enregistrer avec des corrections : elles sont gardées, la fenêtre n’en montre rien', async () => {
  const { hook, ecritures } = await ouvrir(SOCIETE, { ecriture: { row: { id: UUID_A } } })
  saisirNouveau(hook)
  act(() => hook.current.saisir({ travaux: ['- Dépose'] }))
  await faire(hook, (r) => r.enregistrer({ travaux: ['Dépose'] }))
  expect(ranges()[0]).toMatchObject({ travaux: ['Dépose'], motif: 'Fuite' })
  expect(ecritures()[0]).toMatchObject({ data: { contenu: { travaux: ['Dépose'] } } })
  expect(hook.current.formulaire.travaux).toEqual(['- Dépose'])
})

it('stockage plein : l’écran qui le demande est prévenu, une fois par écriture', async () => {
  const surStockagePlein = vi.fn()
  simulerRoutes({ rapports: { rapports: [] }, ecriture: {} })
  const { result: hook } = renderHook(() => useRapports({ artisan: FICHE, bookings, services, orgRole: SOCIETE, surStockagePlein }))
  await laisserRepondre()
  saisirNouveau(hook)
  remplirLeStockage()
  await faire(hook, (r) => r.enregistrer())
  expect(surStockagePlein).toHaveBeenCalledTimes(1)
})

it.each([
  ['actuel', {}, /^Rapport gardé sur cet appareil/, [ID_NOUVEAU, 'rap_1']],
  ['du design final', { echecsTraduits: true, relireAvantEcriture: true }, /^Relatório guardado neste dispositivo/, [ID_NOUVEAU, 'rap_1', 'rapport_9']],
] as const)('écran %s : la langue d’un échec, et le sort d’un rapport que l’assistant a rangé entre-temps', async (_ecran, options, message, gardes) => {
  ranger(rapportRange({ id: 'rap_1' }))
  simulerRoutes({ rapports: { rapports: [] }, ecriture: 'refus' })
  const { result: hook } = renderHook(() => useRapports({ artisan: FICHE, bookings, services, orgRole: SOCIETE, ...options }))
  await laisserRepondre()
  ranger(...ranges(), rapportRange({ id: 'rapport_9' }))
  saisirNouveau(hook)
  await faire(hook, (r) => r.enregistrer())
  expect(vi.mocked(toast.error).mock.lastCall?.[0]).toMatch(message)
  expect(ranges().map((r) => r.id)).toEqual(gardes)
})

it.each([
  ['rendues, même vides', { photos: { data: [] } }, true],
  ['coupées', { photos: 'coupure' }, false],
] as const)('photos %s : lues %s', async (_cas, routes, lues) => {
  const { hook } = await ouvrir(SOCIETE, routes)
  expect(hook.current.photosLues).toBe(false)
  act(() => hook.current.ouvrirNouveau())
  await laisserRepondre()
  expect(hook.current).toMatchObject({ photosLues: lues, photosEnLecture: false })
})

describe('un rapport de la liste', () => {
  it.each([
    ['en base, accepté', UUID_A, {}, true, ['update', 'delete']],
    ['en base, refusé', UUID_A, 'refus', false, ['update', 'delete']],
    ['sur l’appareil seulement', 'rap_1', 'refus', true, []],
  ] as const)('%s : marqué envoyé, puis supprimé', async (_cas, id, ecriture, reussi, actions) => {
    ranger(rapportRange({ id }))
    const { hook, ecritures } = await ouvrir(SOCIETE, { ecriture })
    expect(await faire(hook, (r) => r.marquerEnvoye(id))).toBe(reussi)
    expect(hook.current.rapports[0]).toMatchObject({ sentStatus: 'envoye' })
    expect(await faire(hook, (r) => r.supprimer(id))).toBe(reussi)
    expect(hook.current.rapports).toHaveLength(reussi ? 0 : 1)
    expect(ecritures().map((e) => e.action)).toEqual(actions)
  })

  it('PDF impossible, ou rapport sorti de la liste : l’action le dit', async () => {
    ranger(rapportRange({ id: 'rap_1' }))
    const { hook } = await ouvrir()
    vi.mocked(generateRapportPDF).mockRejectedValueOnce(new Error('mémoire pleine'))
    expect(await faire(hook, (r) => r.telechargerPdf(r.rapports[0]))).toBe(false)
    expect(hook.current.pdfEnCours).toBeNull()
    expect(await faire(hook, (r) => r.marquerEnvoye('rap_absent'))).toBe(false)
  })
})

it('imports : vrai si une intervention ou une mission a rempli la saisie', async () => {
  localStorage.setItem('canal_artisan_fiche-exemple', JSON.stringify([{ id: 'm1', titre: 'Ordre', immeuble: 'Résidence Exemple' }]))
  const { hook } = await ouvrir()
  act(() => hook.current.ouvrirNouveau())
  for (const [id, importe] of [['b1', true], ['absente', false], ['', false]] as const) {
    expect(await faire(hook, (r) => r.importerIntervention(id))).toBe(importe)
  }
  expect(hook.current.formulaire).toMatchObject({ clientName: '', clientPhone: '' })
  const importees = ['m1', 'absente', ''].map((id) => { let lu = false; act(() => { lu = hook.current.importerMission(id) }); return lu })
  expect(importees).toEqual([true, false, false])
  expect(hook.current.formulaire).toMatchObject({ clientName: '', clientAddress: 'Résidence Exemple' })
})
