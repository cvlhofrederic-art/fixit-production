/**
 * Horaires du tableau de bord pro (artisan et société BTP) — créneaux, heures et prestations par jour
 * (hooks/dashboard/useAvailability.ts), 28/11/2026.
 *
 * Un compte invité dans une société BTP écrivait sur `artisan.id`, son propre compte, qui n'est la ligne d'aucune
 * fiche : POST /api/availability répondait 403, /api/availability-services 500, et rien ne se disait. Contrat vérifié
 * ici : il écrit sur la fiche de SA société (idFicheDocuments), son cache reste rangé sous son compte, un refus se dit
 * et l'écran revient à ce qui est en base. L'artisan et le gérant écrivent sur leur fiche, comme avant.
 * Aucune donnée réelle : fiches et créneaux d'exemple.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const m = vi.hoisted(() => ({ toastError: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }) } },
}))
vi.mock('sonner', () => ({ toast: { error: m.toastError, success: vi.fn(), warning: vi.fn() } }))

import { useAvailability } from '@/hooks/dashboard/useAvailability'

const COMPTE = 'compte-du-salarie'
const FICHE_SOCIETE = 'fiche-de-la-societe'
const INVITE = { id: COMPTE, user_id: 'compte-du-gerant', fiche_societe_id: FICHE_SOCIETE }
const ARTISAN = { id: 'fiche-de-l-artisan', user_id: 'compte-de-l-artisan' }
const CRENEAU = { id: 'creneau-mardi', artisan_id: FICHE_SOCIETE, day_of_week: 2, slot_type: 'rdv', is_available: true, start_time: '08:00', end_time: '17:30' }

type Requete = { adresse: string; methode: string; corps: Record<string, unknown> | undefined }
let requetes: Requete[] = []
let ecriture: () => Response = () => Response.json({ data: { id: 'creneau-nouveau' } })

const ecrituresVers = (chemin: string) => requetes.filter((r) => r.adresse === chemin && r.methode !== 'GET')

beforeEach(() => {
  m.toastError.mockReset()
  requetes = []
  ecriture = () => Response.json({ data: { id: 'creneau-nouveau' } })
  localStorage.clear()
  document.documentElement.lang = 'fr'
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const methode = init?.method ?? 'GET'
    requetes.push({ adresse: String(url), methode, corps: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
    if (methode === 'GET') return Response.json({ data: [CRENEAU] })
    return ecriture()
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

const monter = (artisan: Record<string, unknown>) => renderHook(() => useAvailability(artisan, vi.fn()))

describe('horaires d’un compte invité : la fiche de sa société', () => {
  it('basculer un jour : enregistré sur la fiche de la société, relu sur elle', async () => {
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.toggleDayAvailability(1) })

    expect(ecrituresVers('/api/availability')[0].corps).toMatchObject({ artisan_id: FICHE_SOCIETE, day_of_week: 1 })
    expect(requetes.some((r) => r.methode === 'GET' && r.adresse === `/api/availability?artisan_id=${FICHE_SOCIETE}`)).toBe(true)
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('changer une heure d’un jour sans créneau : créneau créé sur la fiche de la société', async () => {
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.updateAvailabilityTime(3, 'start_time', '09:00') })

    expect(ecrituresVers('/api/availability')[0]).toMatchObject({ methode: 'POST', corps: { artisan_id: FICHE_SOCIETE, day_of_week: 3, start_time: '09:00' } })
  })

  it('prestations par jour : enregistrées sur la fiche de la société, cache rangé sous son compte', async () => {
    const rendu = monter(INVITE)
    ecriture = () => Response.json({ success: true, bio: '' })
    await act(async () => { await rendu.result.current.toggleDayService(1, 'prestation-1') })

    expect(ecrituresVers('/api/availability-services')[0].corps).toMatchObject({ artisan_id: FICHE_SOCIETE, dayServices: { '1': ['prestation-1'] } })
    expect(localStorage.getItem(`fixit_availability_services_${COMPTE}`)).toBe(JSON.stringify({ '1': ['prestation-1'] }))
    expect(localStorage.getItem(`fixit_availability_services_${FICHE_SOCIETE}`)).toBeNull()

    await act(async () => { await rendu.result.current.saveAllDayServices() })
    expect(ecrituresVers('/api/availability-services')[1].corps).toMatchObject({ artisan_id: FICHE_SOCIETE })
  })
})

describe('horaires : un refus se dit et l’écran revient à ce qui est en base', () => {
  it('basculer un jour sans le droit : refus du rôle affiché, créneaux inchangés', async () => {
    ecriture = () => Response.json({ error: 'refus', code: 'aucun_droit_horaires' }, { status: 403 })
    const rendu = monter(INVITE)
    act(() => { rendu.result.current.setAvailability([CRENEAU]) })
    await act(async () => { await rendu.result.current.toggleDayAvailability(2) })

    expect(m.toastError).toHaveBeenCalledWith("Votre rôle dans l'entreprise ne permet pas de modifier les horaires de la société.")
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    expect(rendu.result.current.savingAvail).toBe(false)
  })

  it('heure d’un créneau existant refusée : l’heure affichée revient à celle de la base (portugais)', async () => {
    document.documentElement.lang = 'pt-PT'
    ecriture = () => Response.json({ error: 'refus', code: 'aucun_droit_horaires' }, { status: 403 })
    const rendu = monter(INVITE)
    act(() => { rendu.result.current.setAvailability([CRENEAU]) })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '10:00') })

    expect(rendu.result.current.availability[0].start_time).toBe('08:00')
    expect(m.toastError).toHaveBeenCalledWith('A sua função na empresa não permite alterar os horários da empresa.')
  })

  it('prestations par jour en échec : retour à l’état d’avant, dans l’écran et dans le cache ; repli traduit', async () => {
    ecriture = () => Response.json({ error: 'Failed to fetch artisan data' }, { status: 500 })
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.toggleDayService(1, 'prestation-1') })

    expect(rendu.result.current.dayServices).toEqual({})
    expect(localStorage.getItem(`fixit_availability_services_${COMPTE}`)).toBe('{}')
    expect(m.toastError).toHaveBeenCalledWith("Les horaires n'ont pas été enregistrés. Réessayez.")
  })

  it('« Sauvegarder » en échec : rend faux et le dit', async () => {
    ecriture = () => Response.json({ error: 'refus', code: 'aucun_droit_horaires' }, { status: 403 })
    const rendu = monter(INVITE)
    let resultat: boolean | undefined
    await act(async () => { resultat = await rendu.result.current.saveAllDayServices() })

    expect(resultat).toBe(false)
    expect(m.toastError).toHaveBeenCalledTimes(1)
  })
})

// Ouverture de l'agenda : les créneaux par défaut qui manquent ne sont créés que si la page le demande. Elle ne le
// demande pas pour un compte invité (la société deviendrait « disponible » en semaine dans la recherche publique).
describe('ouverture de l’agenda : créneaux par défaut', () => {
  it('demandés (artisan, gérant) : les créneaux manquants sont créés', async () => {
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    // Une semaine de deux plages moins le créneau déjà en base.
    expect(ecrituresVers('/api/availability')).toHaveLength(13)
  })

  it('non demandés (compte invité) : rien n’est écrit, les créneaux en base sont affichés', async () => {
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    expect(ecrituresVers('/api/availability')).toHaveLength(0)
    expect(rendu.result.current.availability).toEqual([CRENEAU])
  })
})

describe('horaires de l’artisan : sa fiche, comme avant', () => {
  it('basculer, changer une heure, prestations par jour : tout part sur `artisan.id`', async () => {
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.toggleDayAvailability(1) })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(4, 'end_time', '18:00') })
    ecriture = () => Response.json({ success: true })
    await act(async () => { await rendu.result.current.toggleDayService(1, 'prestation-1') })
    await act(async () => { await rendu.result.current.saveAllDayServices() })

    const ecrites = requetes.filter((r) => r.methode !== 'GET')
    expect(ecrites).toHaveLength(4)
    for (const r of ecrites) expect(r.corps?.artisan_id).toBe(ARTISAN.id)
    expect(localStorage.getItem(`fixit_availability_services_${ARTISAN.id}`)).not.toBeNull()
    expect(m.toastError).not.toHaveBeenCalled()
  })
})
