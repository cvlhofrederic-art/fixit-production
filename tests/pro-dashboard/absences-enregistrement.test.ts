/**
 * Agenda du tableau de bord pro (artisan et société BTP) — création et suppression d'une absence
 * (hooks/dashboard/useAbsences.ts), 28/11/2026.
 *
 * Avant : l'appel partait sans jeton, `getAuthUser` ne lit que l'en-tête Authorization, la route répondait 401, et
 * l'écran gardait l'absence dans le navigateur seul, sans rien dire. Elle semblait enregistrée et n'existait pas en
 * base : la prise de rendez-vous publique ne la voyait pas. Contrat vérifié ici :
 *   - l'appel porte la session du compte ;
 *   - un échec se dit, dans la langue de l'écran ; rien n'est ajouté, la fenêtre reste ouverte avec la saisie ;
 *   - un compte invité enregistre sur la fiche de SA société et ne garde pas de copie de son agenda dans son cache ;
 *   - une saisie gardée seulement dans le navigateur (404 en base) se supprime comme avant.
 * Aucune donnée réelle : fiches et absences d'exemple.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const m = vi.hoisted(() => ({
  jeton: 'jeton-de-test' as string | null,
  indisponible: false,
  toastError: vi.fn(),
}))

vi.mock('@/lib/auth/jeton-acces', () => ({ lireJetonAcces: async () => ({ jeton: m.jeton, indisponible: m.indisponible }) }))
vi.mock('sonner', () => ({ toast: { error: m.toastError, success: vi.fn(), warning: vi.fn() } }))

import { useAbsences } from '@/hooks/dashboard/useAbsences'

const COMPTE = 'compte-du-salarie'
const FICHE_ARTISAN = 'fiche-de-l-artisan'
const FICHE_SOCIETE = 'fiche-de-la-societe'
const SAISIE = { start_date: '2026-12-01', end_date: '2026-12-05', reason: 'Vacances', label: '' }
const ENREGISTREE = { id: 'absence-en-base', artisan_id: FICHE_ARTISAN, ...SAISIE, created_at: '2026-11-28T10:00:00Z' }

type Requete = { adresse: string; methode: string; entetes: Record<string, string>; corps: unknown }
let requetes: Requete[] = []
let reponse: () => Response = () => Response.json({ data: ENREGISTREE })

beforeEach(() => {
  m.jeton = 'jeton-de-test'
  m.indisponible = false
  m.toastError.mockReset()
  requetes = []
  reponse = () => Response.json({ data: ENREGISTREE })
  localStorage.clear()
  document.documentElement.lang = 'fr'
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    requetes.push({
      adresse: String(url),
      methode: init?.method ?? 'GET',
      entetes: (init?.headers ?? {}) as Record<string, string>,
      corps: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    })
    return reponse()
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** Agenda monté avec une saisie prête et la fenêtre « Absence » ouverte. */
const monter = async (artisanId: string, isPt: boolean, ficheId?: string) => {
  const rendu = renderHook(() => (ficheId === undefined ? useAbsences(artisanId, isPt) : useAbsences(artisanId, isPt, ficheId)))
  act(() => {
    rendu.result.current.setShowAbsenceModal(true)
    rendu.result.current.setNewAbsence(SAISIE)
  })
  return rendu
}

describe('création d’une absence', () => {
  it('artisan : envoyée avec sa session, sur sa fiche ; ajoutée à l’agenda, fenêtre fermée', async () => {
    const rendu = await monter(FICHE_ARTISAN, false)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(requetes).toHaveLength(1)
    expect(requetes[0]).toMatchObject({ adresse: '/api/artisan-absences', methode: 'POST' })
    expect(requetes[0].entetes.Authorization).toBe('Bearer jeton-de-test')
    expect(requetes[0].corps).toMatchObject({ artisan_id: FICHE_ARTISAN, start_date: '2026-12-01' })
    // Repérée comme enregistrée en base : une fusion ultérieure la laissera à la base (lib/absences-artisan.ts).
    expect(rendu.result.current.absences).toEqual([{ ...ENREGISTREE, enBase: true }])
    expect(rendu.result.current.showAbsenceModal).toBe(false)
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('compte invité : enregistrée sur la fiche de sa société', async () => {
    const rendu = await monter(COMPTE, false, FICHE_SOCIETE)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(requetes[0].corps).toMatchObject({ artisan_id: FICHE_SOCIETE })
    expect(requetes[0].entetes.Authorization).toBe('Bearer jeton-de-test')
  })

  it('refus du serveur (session non reconnue) : le motif s’affiche, rien n’est ajouté ni gardé en local, la saisie reste', async () => {
    reponse = () => Response.json({ error: 'Authentification requise' }, { status: 401 })
    const rendu = await monter(FICHE_ARTISAN, false)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(m.toastError).toHaveBeenCalledWith('Session expirée. Reconnectez-vous.')
    expect(rendu.result.current.absences).toEqual([])
    expect(rendu.result.current.showAbsenceModal).toBe(true)
    expect(rendu.result.current.newAbsence).toMatchObject(SAISIE)
    expect(localStorage.getItem(`fixit_absences_${FICHE_ARTISAN}`)).toBeNull()
  })

  it('compte invité sans le droit : le refus du rôle s’affiche en portugais sur un écran portugais', async () => {
    reponse = () => Response.json({ error: 'refus', code: 'aucun_droit_agenda' }, { status: 403 })
    const rendu = await monter(COMPTE, true, FICHE_SOCIETE)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(m.toastError).toHaveBeenCalledWith('A sua função na empresa não permite alterar a agenda da empresa.')
    expect(rendu.result.current.absences).toEqual([])
  })

  it('serveur injoignable : le motif s’affiche, rien n’est ajouté', async () => {
    reponse = () => { throw new TypeError('Failed to fetch') }
    const rendu = await monter(FICHE_ARTISAN, false)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(m.toastError).toHaveBeenCalledWith('Connexion au serveur impossible. Vérifiez votre réseau et réessayez.')
    expect(rendu.result.current.absences).toEqual([])
    expect(localStorage.getItem(`fixit_absences_${FICHE_ARTISAN}`)).toBeNull()
  })

  it('autre échec du serveur : texte de repli traduit, jamais le texte brut de la route', async () => {
    reponse = () => Response.json({ error: 'Failed to create absence' }, { status: 500 })
    const rendu = await monter(FICHE_ARTISAN, true)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(m.toastError).toHaveBeenCalledWith('A ausência não foi guardada. Tente novamente.')
  })

  it('sans session : rien ne part, « Session expirée »', async () => {
    m.jeton = null
    const rendu = await monter(FICHE_ARTISAN, false)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(requetes).toHaveLength(0)
    expect(m.toastError).toHaveBeenCalledWith('Session expirée. Reconnectez-vous.')
  })

  it('session momentanément illisible (verrou, délai) : rien ne part, pas de « Session expirée »', async () => {
    m.jeton = null
    m.indisponible = true
    const rendu = await monter(FICHE_ARTISAN, false)
    await act(async () => { await rendu.result.current.createAbsence() })

    expect(requetes).toHaveLength(0)
    expect(m.toastError).toHaveBeenCalledWith('Connexion au serveur impossible. Vérifiez votre réseau et réessayez.')
  })
})

describe('suppression d’une absence', () => {
  const AUTRE = { id: 'autre-absence', artisan_id: FICHE_ARTISAN, start_date: '2027-01-10', end_date: '2027-01-12', reason: 'Formation', label: '' }

  const monterAvec = (artisanId: string, ficheId: string) => {
    const rendu = renderHook(() => useAbsences(artisanId, false, ficheId))
    act(() => { rendu.result.current.setAbsences([ENREGISTREE, AUTRE]) })
    return rendu
  }

  it('artisan : envoyée avec sa session ; retirée de l’agenda et du cache', async () => {
    reponse = () => Response.json({ success: true })
    const rendu = monterAvec(FICHE_ARTISAN, FICHE_ARTISAN)
    await act(async () => { await rendu.result.current.deleteAbsence(ENREGISTREE.id) })

    expect(requetes[0]).toMatchObject({ adresse: `/api/artisan-absences?id=${ENREGISTREE.id}`, methode: 'DELETE' })
    expect(requetes[0].entetes.Authorization).toBe('Bearer jeton-de-test')
    expect(rendu.result.current.absences).toEqual([AUTRE])
    expect(JSON.parse(localStorage.getItem(`fixit_absences_${FICHE_ARTISAN}`) ?? '[]')).toEqual([AUTRE])
  })

  it('refus du serveur : l’absence reste affichée, le motif s’affiche', async () => {
    reponse = () => Response.json({ error: 'refus', code: 'aucun_droit_agenda' }, { status: 403 })
    const rendu = monterAvec(COMPTE, FICHE_SOCIETE)
    await act(async () => { await rendu.result.current.deleteAbsence(ENREGISTREE.id) })

    expect(rendu.result.current.absences).toEqual([ENREGISTREE, AUTRE])
    expect(m.toastError).toHaveBeenCalledWith("Votre rôle dans l'entreprise ne permet pas de modifier l'agenda de la société.")
  })

  it('saisie gardée seulement dans le navigateur (404 en base) : retirée de l’agenda et du cache, sans message', async () => {
    reponse = () => Response.json({ error: 'Absence introuvable' }, { status: 404 })
    const rendu = monterAvec(FICHE_ARTISAN, FICHE_ARTISAN)
    await act(async () => { await rendu.result.current.deleteAbsence(ENREGISTREE.id) })

    expect(rendu.result.current.absences).toEqual([AUTRE])
    expect(JSON.parse(localStorage.getItem(`fixit_absences_${FICHE_ARTISAN}`) ?? '[]')).toEqual([AUTRE])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('deux suppressions simultanées : les deux absences sont retirées, de l’écran comme du cache', async () => {
    reponse = () => Response.json({ success: true })
    const rendu = monterAvec(FICHE_ARTISAN, FICHE_ARTISAN)
    const { deleteAbsence } = rendu.result.current
    await act(async () => { await Promise.all([deleteAbsence(ENREGISTREE.id), deleteAbsence(AUTRE.id)]) })

    expect(rendu.result.current.absences).toEqual([])
    expect(JSON.parse(localStorage.getItem(`fixit_absences_${FICHE_ARTISAN}`) ?? 'null')).toEqual([])
  })

  it('compte invité : retirée de l’agenda, aucune copie de l’agenda de la société dans son cache', async () => {
    reponse = () => Response.json({ success: true })
    const rendu = monterAvec(COMPTE, FICHE_SOCIETE)
    await act(async () => { await rendu.result.current.deleteAbsence(ENREGISTREE.id) })

    expect(rendu.result.current.absences).toEqual([AUTRE])
    expect(localStorage.getItem(`fixit_absences_${COMPTE}`)).toBeNull()
  })
})
