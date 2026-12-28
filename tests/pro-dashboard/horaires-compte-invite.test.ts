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

const m = vi.hoisted(() => ({ toastError: vi.fn(), session: vi.fn() }))

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: m.session } },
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
let ecriture: (corps: Record<string, unknown>) => Response | Promise<Response> = () => Response.json({ data: { id: 'creneau-nouveau' } })
let lecture: () => Response | Promise<Response> = () => Response.json({ data: [CRENEAU] })
let prestations: () => Response | Promise<Response> = () => Response.json({ data: {} })
const panne = () => Response.json({ error: 'panne' }, { status: 500 })
const NON_LUS = "Les horaires n'ont pas pu être chargés. Rechargez la page."
const NON_ENREGISTRES = "Les horaires n'ont pas été enregistrés. Réessayez."
const RESEAU = 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.'
const attendre = (ms: number) => new Promise((suite) => setTimeout(suite, ms))

/** Lecture qui ne répond qu'à la demande, pour agir pendant qu'elle est en route. */
function lectureEnAttente() {
  let repondre: (donnees: unknown) => void = () => {}
  const reponse = new Promise<Response>((resoudre) => { repondre = (data) => resoudre(Response.json({ data })) })
  return { reponse, repondre }
}

/** Table des créneaux : ce qui s'y écrit est ce qui s'y relit ensuite, comme derrière la vraie route. */
function enBase(creneaux: Array<Record<string, unknown>> = []) {
  lecture = () => Response.json({ data: creneaux })
  ecriture = ({ availability_id, field, value, si_absent, ...creneau }) => {
    let ligne = creneaux.find((c) => c.id === availability_id || (c.day_of_week === creneau.day_of_week && c.slot_type === creneau.slot_type))
    if (ligne && si_absent) return Response.json({ data: ligne })
    if (!ligne) creneaux.push(ligne = { id: `${creneau.slot_type}-${creneau.day_of_week}` })
    Object.assign(ligne, field ? { [String(field)]: value } : creneau)
    return Response.json({ data: ligne })
  }
  return creneaux
}
/** Prestations par jour : de même. */
function reglageEnBase(reglage: Record<string, string[]> = {}) {
  const base = { reglage }
  prestations = () => Response.json({ data: base.reglage })
  ecriture = ({ dayServices }) => {
    base.reglage = dayServices as Record<string, string[]>
    return Response.json({ success: true })
  }
  return base
}
const joursOuverts = (creneaux: Array<Record<string, unknown>>) => creneaux.filter((c) => c.is_available).map((c) => c.day_of_week).sort()
const parId = (creneaux: Array<Record<string, unknown>>) => creneaux.toSorted((a, b) => String(a.id).localeCompare(String(b.id)))

const ecrituresVers = (chemin: string) => requetes.filter((r) => r.adresse === chemin && r.methode !== 'GET')

beforeEach(() => {
  m.toastError.mockReset()
  m.session.mockResolvedValue({ data: { session: { access_token: 'jeton-de-test' } } })
  requetes = []
  ecriture = () => Response.json({ data: { id: 'creneau-nouveau' } })
  lecture = () => Response.json({ data: [CRENEAU] })
  prestations = () => Response.json({ data: {} })
  localStorage.clear()
  document.documentElement.lang = 'fr'
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // Attentes cent fois plus courtes : la fin d'une frappe (500 ms), une requête sans réponse (15 s).
  const minuterie = globalThis.setTimeout
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((suite: () => void, ms = 0) => minuterie(suite, ms / 100)) as typeof setTimeout)
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const methode = init?.method ?? 'GET'
    const corps = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    requetes.push({ adresse: String(url), methode, corps })
    if (methode !== 'GET') return ecriture(corps)
    if (String(url).startsWith('/api/artisan-absences')) return Response.json({ data: [] })
    return String(url).startsWith('/api/availability-services') ? prestations() : lecture()
  })
})

afterEach(() => {
  vi.useRealTimers()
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
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    await act(async () => { await rendu.result.current.toggleDayAvailability(2) })

    expect(m.toastError).toHaveBeenCalledWith("Votre rôle dans l'entreprise ne permet pas de modifier les horaires de la société.")
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    expect(rendu.result.current.savingAvail).toBe(false)
  })

  it('heure d’un créneau existant refusée : l’heure affichée revient à celle de la base (portugais)', async () => {
    document.documentElement.lang = 'pt-PT'
    ecriture = () => Response.json({ error: 'refus', code: 'aucun_droit_horaires' }, { status: 403 })
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '10:00') })

    expect(rendu.result.current.availability[0].start_time).toBe('08:00')
    expect(m.toastError).toHaveBeenCalledWith('A sua função na empresa não permite alterar os horários da empresa.')
  })

  it('session expirée : rien ne part, le motif est dit', async () => {
    m.session.mockResolvedValue({ data: { session: null } })
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.toggleDayAvailability(2) })
    expect(requetes).toHaveLength(0)
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith('Session expirée. Reconnectez-vous.')
  })

  it('réponse sans le créneau : l’heure n’est pas donnée pour enregistrée', async () => {
    ecriture = () => new Response('')
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.updateAvailabilityTime(3, 'start_time', '09:00') })
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    expect(m.toastError).toHaveBeenCalledTimes(1)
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
    const reponses = [() => Response.json({ data: [CRENEAU] }), panne].values()
    lecture = () => reponses.next().value!()
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    // Une semaine de deux plages moins le créneau déjà en base.
    expect(ecrituresVers('/api/availability')).toHaveLength(13)
    expect(ecrituresVers('/api/availability').map((e) => e.corps)).toContainEqual(
      { artisan_id: ARTISAN.id, day_of_week: 2, slot_type: 'visite', is_available: false, start_time: '14:00', end_time: '17:30', si_absent: true })
    // La relecture d'après création a échoué : l'écran garde la semaine lue.
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    // À la première ouverture, le cache du navigateur gardait la liste vide : page rechargée, les créneaux repartaient.
    const [, options] = vi.mocked(fetch).mock.calls.find(([adresse]) => adresse === `/api/availability?artisan_id=${ARTISAN.id}`) ?? []
    expect(options).toEqual({ cache: 'no-store' })
  })

  // Relevé du 23/12/2026 : une lecture en échec passait pour « aucun horaire », et les quatorze créneaux par défaut
  // s'écrivaient par-dessus ceux du pro.
  it.each([
    ['trop de requêtes', 'fr', () => Response.json({ error: 'Too many requests' }, { status: 429 }), NON_LUS],
    ['réseau coupé', 'pt-PT', () => { throw new TypeError('Failed to fetch') }, 'Não foi possível carregar os horários. Atualize a página.'],
  ])('lecture en échec (%s) : rien n’est écrit, l’échec est dit, la prochaine ouverture relit', async (_cas, langue, echec, message) => {
    document.documentElement.lang = langue
    lecture = echec
    prestations = echec
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(ecrituresVers('/api/availability')).toHaveLength(0)
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(message)

    lecture = () => Response.json({ data: [CRENEAU] })
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    expect(ecrituresVers('/api/availability')).toHaveLength(13)
  })

  it('horaires écrits par Fixy pendant la création des créneaux par défaut : gardés', async () => {
    const creneaux = enBase()
    const deFixy = { id: 'lundi-de-fixy', day_of_week: 1, slot_type: 'rdv', is_available: true, start_time: '09:00', end_time: '18:00' }
    const ecrire = ecriture
    ecriture = (corps) => {
      if (creneaux.length === 0) creneaux.push({ ...deFixy })
      return ecrire(corps)
    }
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(creneaux).toHaveLength(14)
    expect(creneaux[0]).toEqual(deFixy)
    expect(rendu.result.current.availability).toEqual(creneaux)
  })

  // Relevé du 23/12/2026 : le lundi refusé restait affiché ouvert, sans créneau en base ; les clients ne pouvaient pas le
  // réserver, et rien ne le recréait avant le rechargement de la page.
  it.each([
    ['base en panne', panne],
    ['trop de requêtes', () => Response.json({ error: 'Too many requests' }, { status: 429 })],
    ['réseau coupé', () => { throw new TypeError('Failed to fetch') }],
    ['compte non vérifié', () => Response.json({ error: 'Authentification requise' }, { status: 401 })],
  ])('créneau du lundi non créé (%s) : la semaine est complétée à la prochaine ouverture', async (_cas, echec) => {
    const creneaux = enBase()
    const ecrire = ecriture
    ecriture = (corps) => (corps.day_of_week === 1 && corps.slot_type === 'rdv' ? echec() : ecrire(corps))
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(joursOuverts(creneaux)).toEqual([2, 3, 4, 5])

    ecriture = ecrire
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(joursOuverts(creneaux)).toEqual([1, 2, 3, 4, 5])
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
  })

  it('créneau du lundi non créé, puis « Sauvegarder » : la semaine est complétée avant « Sauvegardé »', async () => {
    const creneaux = enBase()
    const [lire, ecrire] = [lecture, ecriture]
    ecriture = (corps) => (corps.day_of_week === 1 && corps.slot_type === 'rdv' ? panne() : ecrire(corps))
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })

    ecriture = (corps) => (corps.dayServices ? Response.json({ success: true }) : ecrire(corps))
    lecture = panne
    const conclusions: boolean[] = []
    await act(async () => { conclusions.push(await rendu.result.current.saveAllDayServices()) })
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_ENREGISTRES)
    lecture = lire
    await act(async () => { conclusions.push(await rendu.result.current.saveAllDayServices()) })
    expect(conclusions).toEqual([false, true])
    expect(joursOuverts(creneaux)).toEqual([1, 2, 3, 4, 5])
  })

  it('créneaux créés, puis semaine illisible : la prochaine ouverture la montre', async () => {
    const creneaux = enBase()
    const lire = lecture
    let lectures = 0
    lecture = () => (++lectures === 2 ? panne() : lire())
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(creneaux).toHaveLength(14)

    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
  })

  it('créneaux refusés au compte (403) : ils ne repartent pas à chaque ouverture', async () => {
    ecriture = () => Response.json({ error: 'refus' }, { status: 403 })
    const rendu = monter(ARTISAN)
    for (let ouverture = 0; ouverture < 2; ouverture++) {
      await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    }
    expect(ecrituresVers('/api/availability')).toHaveLength(13)
  })

  it('session illisible au moment de créer les créneaux : la semaine lue s’affiche, le changement suivant la complète', async () => {
    const creneaux = enBase([{ ...CRENEAU }])
    m.session.mockRejectedValue(new Error('verrou de session'))
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(rendu.result.current.availability).toEqual([CRENEAU])

    m.session.mockResolvedValue({ data: { session: { access_token: 'jeton-de-test' } } })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'end_time', '16:00') })
    expect(creneaux).toHaveLength(14)
    expect(creneaux).toContainEqual({ ...CRENEAU, end_time: '16:00' })
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
  })

  it('non demandés (compte invité) : rien n’est écrit, les créneaux en base sont affichés', async () => {
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    expect(ecrituresVers('/api/availability')).toHaveLength(0)
    expect(rendu.result.current.availability).toEqual([CRENEAU])
  })
})

// Relevé du 23/12/2026 : ce que l'écran n'a pas lu en base s'affiche par défaut. Écrit tel quel, il remplaçait les
// horaires et le réglage par jour du pro.
describe('écrire sans avoir lu : relu d’abord, et rien ne part si la lecture échoue', () => {
  it('changer une heure : seule cette heure est écrite sur le créneau déjà en base', async () => {
    const rendu = monter(INVITE)
    lecture = panne
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00') })
    expect(ecrituresVers('/api/availability')).toHaveLength(0)
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_ENREGISTRES)

    lecture = () => Response.json({ data: [CRENEAU] })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00') })
    expect(ecrituresVers('/api/availability')).toEqual([
      { adresse: '/api/availability', methode: 'PUT', corps: { availability_id: CRENEAU.id, field: 'start_time', value: '09:00' } },
    ])
    expect(rendu.result.current.availability).toEqual([{ ...CRENEAU, start_time: '09:00' }])
  })

  it('cocher une prestation ou « Sauvegarder » : le réglage de la base est gardé', async () => {
    prestations = panne
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_LUS)
    let sauvegarde: boolean | undefined
    await act(async () => { await rendu.result.current.toggleDayService(3, 'peinture') })
    await act(async () => { sauvegarde = await rendu.result.current.saveAllDayServices() })
    expect(sauvegarde).toBe(false)
    expect(ecrituresVers('/api/availability-services')).toHaveLength(0)
    expect(m.toastError.mock.calls).toEqual([[NON_LUS], [NON_ENREGISTRES], [NON_ENREGISTRES]])

    // « Peinture » s'affichait décochée le mardi : la cocher ne la retire pas, même si la base l'avait déjà.
    reglageEnBase({ '1': ['peinture'], '2': ['carrelage', 'peinture'] })
    await act(async () => { await rendu.result.current.toggleDayService(2, 'peinture') })
    await act(async () => { await rendu.result.current.toggleDayService(3, 'peinture') })
    await act(async () => { await rendu.result.current.toggleDayService(1, 'peinture') })
    expect(ecrituresVers('/api/availability-services').map((e) => e.corps?.dayServices)).toEqual([
      { '1': ['peinture'], '2': ['carrelage', 'peinture'] },
      { '1': ['peinture'], '2': ['carrelage', 'peinture'], '3': ['peinture'] },
      { '1': [], '2': ['carrelage', 'peinture'], '3': ['peinture'] },
    ])
  })

  // Relevé du 23/12/2026 : le réglage s'écrit d'un bloc. Lu une seule fois par page, il effaçait sans un mot ce qu'un
  // autre appareil, un autre compte de la société ou Fixy y avait mis depuis.
  it('réglage changé ailleurs depuis l’ouverture : la case suivante et « Sauvegarder » le gardent', async () => {
    const base = reglageEnBase({ '2': ['toiture'] })
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    base.reglage = { '2': ['toiture'], '3': ['peinture'] }
    await act(async () => { await rendu.result.current.toggleDayService(4, 'carrelage') })
    expect(base.reglage).toEqual({ '2': ['toiture'], '3': ['peinture'], '4': ['carrelage'] })

    base.reglage = { '5': ['toiture'] }
    await act(async () => { await rendu.result.current.saveAllDayServices() })
    expect(base.reglage).toEqual({ '5': ['toiture'] })
    expect(rendu.result.current.dayServices).toEqual({ '5': ['toiture'] })
  })

  it('relecture en échec juste avant d’écrire : rien ne part, c’est dit, la case revient', async () => {
    reglageEnBase({ '2': ['toiture'] })
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    prestations = panne
    await act(async () => { await rendu.result.current.toggleDayService(4, 'carrelage') })
    expect(ecrituresVers('/api/availability-services')).toHaveLength(0)
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_ENREGISTRES)
    expect(rendu.result.current.dayServices).toEqual({ '2': ['toiture'] })
  })

  it('« Sauvegarder » après une lecture en échec : le réglage de la base est relu, et renvoyé tel quel', async () => {
    prestations = panne
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    prestations = () => Response.json({ data: { '2': ['carrelage'] } })
    await act(async () => { await rendu.result.current.saveAllDayServices() })
    expect(ecrituresVers('/api/availability-services').map((e) => e.corps?.dayServices)).toEqual([{ '2': ['carrelage'] }])
  })

  it.each(['horaires', 'prestations'])('%s illisibles à l’ouverture : relus à la suivante', async (illisible) => {
    const lues = { horaires: lecture, prestations: () => Response.json({ data: { '2': ['carrelage'] } }) }
    lecture = illisible === 'horaires' ? panne : lues.horaires
    prestations = illisible === 'prestations' ? panne : lues.prestations
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    lecture = lues.horaires
    prestations = lues.prestations
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    expect(rendu.result.current.dayServices).toEqual({ '2': ['carrelage'] })
  })

  it('prestation cochée pendant le chargement : la réponse tardive ne la décoche pas', async () => {
    const { reponse, repondre } = lectureEnAttente()
    prestations = () => reponse
    const rendu = monter(ARTISAN)
    const chargement = rendu.result.current.loadCalendarData(ARTISAN.id, false)
    prestations = () => Response.json({ data: {} })
    await act(async () => { await rendu.result.current.toggleDayService(3, 'peinture') })
    await act(async () => { repondre({}); await chargement })
    expect(rendu.result.current.dayServices).toEqual({ '3': ['peinture'] })
  })

  it.each([
    ['ensemble', false],
    ['l’une après l’autre', true],
  ])('deux prestations cochées avant la fin de la lecture, réponses %s : les deux sont enregistrées', async (_cas, uneParUne) => {
    const lectures = [lectureEnAttente(), lectureEnAttente()]
    const suivante = lectures.values()
    prestations = () => suivante.next().value!.reponse
    const rendu = monter(ARTISAN)
    const clics = ['peinture', 'carrelage'].map((lot) => rendu.result.current.toggleDayService(1, lot))
    await act(async () => {
      for (const [rang, { repondre }] of lectures.entries()) {
        repondre({ '2': ['toiture'] })
        if (uneParUne) await clics[rang]
      }
      await Promise.all(clics)
    })
    const attendu = { '1': ['peinture', 'carrelage'], '2': ['toiture'] }
    expect(ecrituresVers('/api/availability-services').at(-1)?.corps?.dayServices).toEqual(attendu)
    expect(rendu.result.current.dayServices).toEqual(attendu)
  })

  it('deux prestations cochées coup sur coup : montrées aussitôt, enregistrées en une fois', async () => {
    const rendu = monter(ARTISAN)
    let envois: Array<Promise<void>> = []
    act(() => { envois = ['peinture', 'carrelage'].map((lot) => rendu.result.current.toggleDayService(1, lot)) })
    expect(rendu.result.current.dayServices).toEqual({ '1': ['peinture', 'carrelage'] })
    await act(async () => { await Promise.all(envois) })
    expect(ecrituresVers('/api/availability-services').map((e) => e.corps?.dayServices)).toEqual([{ '1': ['peinture', 'carrelage'] }])
  })

  it.each([
    ['lente', false],
    ['refusée', true],
  ])('prestation cochée pendant l’écriture %s d’une autre : la base et l’écran disent la même chose', async (_cas, refusee) => {
    const base = reglageEnBase()
    const ecrire = ecriture
    const rendu = monter(ARTISAN)
    let seconde: Promise<void> | undefined
    ecriture = async (corps) => {
      if (!seconde) {
        seconde = rendu.result.current.toggleDayService(1, 'carrelage')
        await attendre(1_000)
        if (refusee) return panne()
      }
      return ecrire(corps)
    }
    await act(async () => {
      await rendu.result.current.toggleDayService(1, 'peinture')
      await seconde
    })
    expect(base.reglage).toEqual({ '1': refusee ? ['carrelage'] : ['peinture', 'carrelage'] })
    expect(rendu.result.current.dayServices).toEqual(base.reglage)
    expect(localStorage.getItem(`fixit_availability_services_${ARTISAN.id}`)).toBe(JSON.stringify(base.reglage))
  })

  it('Fixy a changé le réglage en base : le clic suivant en repart, pas de l’ancien', async () => {
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    prestations = () => Response.json({ data: { '4': ['peinture'] } })
    lecture = () => Response.json({ data: [] })
    await act(async () => { await rendu.result.current.rafraichirHoraires(ARTISAN.id) })
    expect(rendu.result.current.availability).toEqual([])
    expect(rendu.result.current.dayServices).toEqual({ '4': ['peinture'] })
    await act(async () => { await rendu.result.current.toggleDayService(1, 'carrelage') })
    expect(ecrituresVers('/api/availability-services')[0].corps?.dayServices).toEqual({ '1': ['carrelage'], '4': ['peinture'] })
  })
})

// Relevé du 23/12/2026 : après une action de Fixy, la page lisait les horaires à part, et les posait une fois tout le
// reste arrivé (réservations, fiche) : l'heure changée entre-temps par le pro revenait à celle d'avant.
describe('Fixy vient d’agir : la semaine relue par le même chemin que l’agenda', () => {
  it('deux actions de suite : la seconde lecture attend la première, et c’est elle qui reste', async () => {
    const rendu = monter(ARTISAN)
    const [premiere, seconde] = [lectureEnAttente(), lectureEnAttente()]
    const reponses = [premiere.reponse, seconde.reponse]
    lecture = () => reponses.shift() ?? panne()
    await act(async () => {
      const relues = [rendu.result.current.rafraichirHoraires(ARTISAN.id), rendu.result.current.rafraichirHoraires(ARTISAN.id)]
      await attendre(100)
      premiere.repondre([CRENEAU])
      await attendre(100)
      seconde.repondre([{ ...CRENEAU, start_time: '10:00' }])
      await Promise.all(relues)
    })
    expect(rendu.result.current.availability).toEqual([{ ...CRENEAU, start_time: '10:00' }])
  })

  it('agenda ouvert pour la première fois pendant cette lecture : sa semaine par défaut est créée', async () => {
    const creneaux = enBase()
    const rendu = monter(ARTISAN)
    await act(async () => {
      await Promise.all([rendu.result.current.rafraichirHoraires(ARTISAN.id), rendu.result.current.loadCalendarData(ARTISAN.id)])
    })
    expect(creneaux).toHaveLength(14)
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
  })

  it('agenda jamais ouvert : aucun créneau n’est créé', async () => {
    const creneaux = enBase()
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.rafraichirHoraires(ARTISAN.id) })
    expect(creneaux).toEqual([])
  })

  it('case cochée puis Fixy relit, et une autre case : aucune ne se perd', async () => {
    const base = reglageEnBase({ '2': ['toiture'] })
    const lire = prestations
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    // Chaque lecture rend le réglage de son départ ; celle de Fixy, plus lente, arrive après l'enregistrement.
    prestations = async () => { const datee = lire(); await attendre(1_000); return datee }
    await act(async () => {
      const relues = rendu.result.current.rafraichirHoraires(ARTISAN.id)
      await attendre(200)
      prestations = lire
      await Promise.all([relues, rendu.result.current.toggleDayService(1, 'peinture'), rendu.result.current.toggleDayService(4, 'carrelage')])
    })
    expect(base.reglage).toEqual({ '1': ['peinture'], '2': ['toiture'], '4': ['carrelage'] })
    expect(rendu.result.current.dayServices).toEqual(base.reglage)
  })

  it('prestations illisibles à ce moment-là, « Sauvegarder » cliqué pendant leur lecture : enregistré, et rendu vrai', async () => {
    const lire = prestations
    const rendu = monter(ARTISAN)
    prestations = async () => { await attendre(1_000); return panne() }
    let sauvegarde: boolean | undefined
    await act(async () => {
      const relues = rendu.result.current.rafraichirHoraires(ARTISAN.id)
      await attendre(200)
      prestations = lire
      sauvegarde = await rendu.result.current.saveAllDayServices()
      await relues
    })
    expect(sauvegarde).toBe(true)
    expect(ecrituresVers('/api/availability-services')).toHaveLength(1)
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_LUS)
  })

  it('« Sauvegarder » refusé juste avant la relecture des prestations, recliqué pendant elle : enregistré, et rendu vrai', async () => {
    const lire = prestations
    const { reponse, repondre } = lectureEnAttente()
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    const conclusions: boolean[] = []
    await act(async () => {
      let relues: Promise<void> | undefined
      ecriture = async () => {
        relues = rendu.result.current.rafraichirHoraires(ARTISAN.id)
        prestations = () => reponse
        await attendre(1_000)
        return panne()
      }
      conclusions.push(await rendu.result.current.saveAllDayServices())
      await attendre(1_000)
      ecriture = () => Response.json({ success: true })
      prestations = lire
      const recliquee = rendu.result.current.saveAllDayServices()
      repondre({})
      conclusions.push(await recliquee)
      await relues
    })
    expect(conclusions).toEqual([false, true])
    expect(ecrituresVers('/api/availability-services')).toHaveLength(2)
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_ENREGISTRES)
  })

  it.each(['serveur', 'prestations'])('%s en panne : dit une fois, la semaine reste ; l’ouverture suivante relit', async (enPanne) => {
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    const DIMANCHE = { ...CRENEAU, day_of_week: 0 }
    if (enPanne === 'serveur') lecture = panne
    prestations = panne
    await act(async () => { await rendu.result.current.rafraichirHoraires(ARTISAN.id) })
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_LUS)
    expect(rendu.result.current.availability).toEqual([CRENEAU])

    lecture = () => Response.json({ data: [DIMANCHE] })
    prestations = () => Response.json({ data: {} })
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    expect(rendu.result.current.availability).toEqual([DIMANCHE])
  })
})

// Relevé du 23/12/2026 : parti avant la fin du chargement, un changement se faisait écraser par la semaine par défaut,
// ou la laissait à l'écran sans qu'elle soit créée (un client ne pouvait réserver que le jour cliqué).
describe('horaires changés avant la fin du chargement : la semaine d’abord, le changement ensuite', () => {
  const SAMEDI = { ...CRENEAU, id: 'creneau-samedi', day_of_week: 6 }

  it('heure enregistrée pendant une relecture lente de la semaine : elle reste à l’écran', async () => {
    const creneaux = enBase([{ ...CRENEAU }, { ...CRENEAU, id: 'creneau-mardi-soir', start_time: '18:00', end_time: '20:00' }])
    const [lire, ecrire] = [lecture, ecriture]
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })

    ecriture = async (corps) => { await attendre(1_000); return ecrire(corps) }
    lecture = async () => { const datee = lire(); await attendre(5_000); return datee }
    await act(async () => {
      const heure = rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00')
      await attendre(700) // frappe finie, l'heure est en route
      await Promise.all([heure, rendu.result.current.rafraichirHoraires(FICHE_SOCIETE)])
    })
    expect(creneaux).toContainEqual(expect.objectContaining({ id: CRENEAU.id, start_time: '09:00' }))
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
  })

  it('jour basculé, relecture en échec : l’état enregistré est affiché, la prochaine ouverture relit', async () => {
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    lecture = panne
    ecriture = () => Response.json({ data: SAMEDI })
    await act(async () => { await rendu.result.current.toggleDayAvailability(6) })
    expect(rendu.result.current.availability).toEqual([CRENEAU, SAMEDI])

    lecture = () => Response.json({ data: [SAMEDI] })
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    expect(rendu.result.current.availability).toEqual([SAMEDI])
  })

  it('première ouverture, samedi ouvert pendant la lecture : la semaine par défaut est créée autour', async () => {
    const creneaux = enBase()
    const rendu = monter(ARTISAN)
    await act(async () => {
      await Promise.all([rendu.result.current.loadCalendarData(ARTISAN.id), rendu.result.current.toggleDayAvailability(6)])
    })
    expect(creneaux).toHaveLength(14)
    expect(joursOuverts(creneaux)).toEqual([1, 2, 3, 4, 5, 6])
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('première ouverture, heure changée pendant la création des créneaux : la même en base et à l’écran', async () => {
    const creneaux = enBase()
    // Chaque lecture rend ce que la base contenait quand elle est partie.
    lecture = async () => {
      const reponse = Response.json({ data: creneaux })
      await new Promise((suite) => setTimeout(suite, 10))
      return reponse
    }
    const rendu = monter(ARTISAN)
    const ecrire = ecriture
    let changement: Promise<void> | undefined
    ecriture = (corps) => {
      changement ??= rendu.result.current.updateAvailabilityTime(1, 'start_time', '07:00')
      return ecrire(corps)
    }
    await act(async () => {
      await rendu.result.current.loadCalendarData(ARTISAN.id)
      await changement
    })
    expect(creneaux).toHaveLength(14)
    expect(creneaux).toContainEqual(expect.objectContaining({ day_of_week: 1, slot_type: 'rdv', start_time: '07:00', end_time: '17:30' }))
    expect(rendu.result.current.availability).toEqual(creneaux)
  })

  it('première lecture en échec : rien n’est écrit tant qu’elle échoue, puis la semaine est créée avant les changements', async () => {
    const creneaux = enBase()
    const lire = lecture
    lecture = panne
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    await act(async () => { await rendu.result.current.toggleDayAvailability(6) })
    expect(creneaux).toEqual([])
    expect(rendu.result.current.savingAvail).toBe(false)
    expect(m.toastError.mock.calls).toEqual([[NON_LUS], [NON_ENREGISTRES]])

    lecture = lire
    await act(async () => {
      await Promise.all([rendu.result.current.toggleDayAvailability(6), rendu.result.current.toggleDayAvailability(0)])
    })
    expect(creneaux).toHaveLength(14)
    expect(joursOuverts(creneaux)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
  })

  it('agenda rouvert pendant que la semaine se crée : elle ne se crée qu’une fois', async () => {
    const creneaux = enBase()
    const lireLaBase = lecture
    lecture = panne
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    const { reponse, repondre } = lectureEnAttente()
    let ouverture: Promise<unknown> | undefined
    // Pendant la lecture demandée par le clic, l'agenda est rouvert ; s'il lit la base lui aussi, elle est encore vide.
    lecture = async () => {
      await null
      lecture = () => reponse
      ouverture = rendu.result.current.loadCalendarData(ARTISAN.id)
      lecture = lireLaBase
      return lireLaBase()
    }
    await act(async () => {
      await rendu.result.current.toggleDayAvailability(6)
      repondre([])
      await ouverture
    })
    // Les quatorze créneaux par défaut, puis le samedi.
    expect(ecrituresVers('/api/availability')).toHaveLength(15)
    expect(joursOuverts(creneaux)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('compte invité, jour réglé ailleurs depuis l’ouverture : relu, seule l’heure change', async () => {
    const creneaux = enBase()
    const lireLaBase = lecture
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    creneaux.push({ ...CRENEAU, is_available: false, end_time: '12:00' })
    lecture = panne
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00') })
    expect(ecrituresVers('/api/availability')).toHaveLength(0)
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_ENREGISTRES)

    lecture = lireLaBase
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00') })
    expect(creneaux).toEqual([{ ...CRENEAU, is_available: false, start_time: '09:00', end_time: '12:00' }])
    expect(rendu.result.current.availability).toEqual(creneaux)
  })

  it('compte invité, heure d’un jour sans créneau changée juste après celle d’un autre : les deux restent affichées', async () => {
    enBase([{ ...CRENEAU }])
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    const { reponse, repondre } = lectureEnAttente()
    lecture = () => reponse
    const { updateAvailabilityTime } = rendu.result.current
    await act(async () => {
      const autreJour = updateAvailabilityTime(4, 'start_time', '07:00')
      await updateAvailabilityTime(2, 'start_time', '09:00')
      repondre([CRENEAU])
      await autreJour
    })
    expect(rendu.result.current.availability.map((c) => [c.day_of_week, c.start_time])).toEqual([[2, '09:00'], [4, '07:00']])
  })

  it.each([
    ['d’un autre jour', 6, [2, 6]],
    ['du même jour', 2, []],
  ])('heure changée pendant la relecture qui suit la bascule %s : elle reste affichée', async (_cas, bascule, ouverts) => {
    const creneaux = enBase([{ ...CRENEAU }])
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    let changement: Promise<void> | undefined
    lecture = async () => {
      const reponse = Response.json({ data: creneaux })
      changement ??= rendu.result.current.updateAvailabilityTime(2, 'start_time', '07:00')
      await attendre(2_000)
      return reponse
    }
    await act(async () => {
      await rendu.result.current.toggleDayAvailability(bascule)
      await changement
    })
    expect(creneaux[0]).toMatchObject({ day_of_week: 2, start_time: '07:00' })
    expect(joursOuverts(creneaux)).toEqual(ouverts)
    expect(rendu.result.current.availability).toEqual(creneaux)
  })

  it('jour basculé pendant la lecture, et refusé : la semaine de la base s’affiche', async () => {
    ecriture = () => Response.json({ error: 'refus', code: 'aucun_droit_horaires' }, { status: 403 })
    const rendu = monter(INVITE)
    await act(async () => {
      await Promise.all([rendu.result.current.loadCalendarData(FICHE_SOCIETE, false), rendu.result.current.toggleDayAvailability(3)])
    })
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    expect(m.toastError).toHaveBeenCalledTimes(1)
  })

  it('heure tapée chiffre par chiffre pendant la lecture : seule la dernière part, l’autre borne aussi', async () => {
    const creneaux = enBase([{ ...CRENEAU }])
    const rendu = monter(INVITE)
    await act(async () => {
      await Promise.all([
        rendu.result.current.loadCalendarData(FICHE_SOCIETE, false),
        rendu.result.current.updateAvailabilityTime(2, 'start_time', '00:00'),
        rendu.result.current.updateAvailabilityTime(2, 'start_time', '07:00'),
        rendu.result.current.updateAvailabilityTime(2, 'end_time', '16:00'),
      ])
    })
    expect(ecrituresVers('/api/availability').map((e) => e.corps?.value)).toEqual(['07:00', '16:00'])
    expect(creneaux).toEqual([{ ...CRENEAU, start_time: '07:00', end_time: '16:00' }])
    expect(rendu.result.current.availability).toEqual(creneaux)
  })
})

// Relevé du 23/12/2026, dans un vrai navigateur : « 14 » tapé au clavier s'enregistrait 04:00. Chaque chiffre est un
// changement ; montrée seulement après une attente, l'heure laissait l'ancienne revenir entre deux touches.
describe('heure changée : montrée tout de suite, enregistrée une fois la frappe finie', () => {
  it.each([
    ['semaine chargée', true],
    ['premier chargement en cours', false],
  ])('%s : chaque chiffre reste à l’écran, seule la dernière heure part', async (_cas, chargee) => {
    vi.mocked(setTimeout).mockRestore()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const creneaux = enBase([{ ...CRENEAU }])
    const lireLaBase = lecture
    lecture = async () => {
      const reponse = lireLaBase()
      lecture = lireLaBase
      await attendre(900)
      return reponse
    }
    const rendu = monter(INVITE)
    void rendu.result.current.loadCalendarData(FICHE_SOCIETE, false)
    if (chargee) await act(() => vi.advanceTimersByTimeAsync(900))
    for (const heure of ['01:00', '14:00']) {
      await act(async () => {
        void rendu.result.current.updateAvailabilityTime(2, 'start_time', heure)
        await vi.advanceTimersByTimeAsync(300)
      })
      expect(rendu.result.current.availability).toEqual([expect.objectContaining({ day_of_week: 2, is_available: true, start_time: heure, end_time: '17:30' })])
    }
    await act(() => vi.advanceTimersByTimeAsync(2_000))
    expect(ecrituresVers('/api/availability').map((e) => e.corps?.value)).toEqual(['14:00'])
    expect(creneaux).toEqual([{ ...CRENEAU, start_time: '14:00' }])
    expect(rendu.result.current.availability).toEqual(creneaux)
  })

  it('heure effacée : rien ne part, celle de la base reste', async () => {
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '') })
    expect(ecrituresVers('/api/availability')).toHaveLength(0)
    expect(rendu.result.current.availability).toEqual([CRENEAU])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('second changement pendant que le premier s’enregistre lentement : il arrive après lui', async () => {
    const creneaux = enBase([{ ...CRENEAU }])
    const rendu = monter(INVITE)
    const ecrire = ecriture
    let second: Promise<void> | undefined
    ecriture = async (corps) => {
      if (!second) {
        second = rendu.result.current.updateAvailabilityTime(2, 'start_time', '10:00')
        await attendre(2_000)
      }
      return ecrire(corps)
    }
    await act(async () => {
      await rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00')
      await second
    })
    expect(creneaux).toEqual([{ ...CRENEAU, start_time: '10:00' }])
    expect(rendu.result.current.availability).toEqual(creneaux)
  })

  it('deux changements refusés de suite : l’heure de la base revient, pas la saisie précédente', async () => {
    ecriture = async () => {
      await attendre(2_000)
      return panne()
    }
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    const changements: Array<Promise<void>> = []
    for (const heure of ['09:00', '10:00']) {
      await act(async () => {
        changements.push(rendu.result.current.updateAvailabilityTime(2, 'start_time', heure))
        await attendre(1_000)
      })
    }
    await act(async () => { await Promise.all(changements) })
    expect(ecrituresVers('/api/availability').map((e) => e.corps?.value)).toEqual(['09:00', '10:00'])
    expect(rendu.result.current.availability).toEqual([CRENEAU])
  })

  it('compte invité, jour sans créneau : début, fin et visites changés de suite, tout est en base', async () => {
    const creneaux = enBase()
    const rendu = monter(INVITE)
    const { updateAvailabilityTime } = rendu.result.current
    await act(async () => {
      await Promise.all([
        updateAvailabilityTime(4, 'start_time', '07:00'),
        updateAvailabilityTime(4, 'end_time', '19:00'),
        updateAvailabilityTime(4, 'start_time', '15:00', 'visite'),
      ])
    })
    expect(parId(creneaux)).toEqual([
      expect.objectContaining({ day_of_week: 4, slot_type: 'rdv', is_available: true, start_time: '07:00', end_time: '19:00' }),
      expect.objectContaining({ day_of_week: 4, slot_type: 'visite', is_available: false, start_time: '15:00', end_time: '17:30' }),
    ])
    expect(parId(rendu.result.current.availability)).toEqual(parId(creneaux))
  })

  it.each([
    ['enregistrée', true],
    ['refusée', false],
  ])('« Sauvegarder » pendant que la fin s’enregistre, après une heure de début %s : attend avant de conclure', async (_cas, acceptee) => {
    const creneaux = enBase([{ ...CRENEAU }])
    const ecrire = ecriture
    ecriture = async (corps) => {
      if ('dayServices' in corps) return Response.json({ success: true })
      if (corps.field === 'start_time') return acceptee ? ecrire(corps) : panne()
      await attendre(3_000)
      return ecrire(corps)
    }
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    const conclusions: Array<boolean | undefined> = []
    await act(async () => {
      const debut = rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00')
      void rendu.result.current.updateAvailabilityTime(2, 'end_time', '16:00')
      await debut
      conclusions.push(await rendu.result.current.saveAllDayServices())
    })
    expect(creneaux).toEqual([{ ...CRENEAU, start_time: acceptee ? '09:00' : '08:00', end_time: '16:00' }])
    expect(rendu.result.current.savingAvail).toBe(false)
    // Le refus est dit et l'heure revenue : le clic suivant n'a plus rien à attendre.
    await act(async () => { conclusions.push(await rendu.result.current.saveAllDayServices()) })
    expect(conclusions).toEqual([acceptee, true])
  })
})

describe('requête sans réponse : l’échec est dit, le changement suivant passe', () => {
  it.each([
    ['session', () => { m.session.mockReturnValue(new Promise(() => {})) }, RESEAU],
    ['lecture', () => { lecture = () => new Promise(() => {}) }, NON_ENREGISTRES],
    ['écriture', () => { ecriture = () => new Promise(() => {}) }, RESEAU],
    // La connexion se fige après les en-têtes : la réponse est là, son contenu n'arrive jamais.
    ['contenu de la lecture', () => { lecture = () => new Response(new ReadableStream()) }, NON_ENREGISTRES],
    ['contenu de la réponse', () => { ecriture = () => new Response(new ReadableStream()) }, RESEAU],
  ])('%s', async (_cas, bloquer, message) => {
    bloquer()
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.toggleDayAvailability(6) })
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(message)
    expect(rendu.result.current.savingAvail).toBe(false)

    m.session.mockResolvedValue({ data: { session: { access_token: 'jeton-de-test' } } })
    const creneaux = enBase([{ ...CRENEAU }])
    await act(async () => { await rendu.result.current.toggleDayAvailability(6) })
    expect(joursOuverts(creneaux)).toEqual([2, 6])
  })

  // Relevé du 23/12/2026 : la base peut avoir pris un changement dont la réponse arrive après le délai. L'écran revenait
  // à l'ancien et n'en bougeait plus avant le rechargement de la page.
  it.each<[string, (h: ReturnType<typeof useAvailability>) => Promise<void>]>([
    ['heure changée', (h) => h.updateAvailabilityTime(2, 'start_time', '09:00')],
    ['jour fermé', (h) => h.toggleDayAvailability(2)],
  ])('%s, enregistrée mais dite trop tard : la prochaine ouverture montre la base', async (_cas, changer) => {
    const creneaux = enBase([{ ...CRENEAU }])
    const ecrire = ecriture
    ecriture = async (corps) => {
      const reponse = ecrire(corps)
      await attendre(18_000)
      return reponse
    }
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    await act(async () => { await changer(rendu.result.current) })
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(RESEAU)
    expect(creneaux).not.toEqual([CRENEAU])

    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    expect(rendu.result.current.availability).toEqual(creneaux)
  })

  it('prestation cochée, enregistrée mais dite trop tard : la prochaine ouverture la montre cochée', async () => {
    const base = reglageEnBase()
    const ecrire = ecriture
    ecriture = async (corps) => {
      const reponse = ecrire(corps)
      await attendre(18_000)
      return reponse
    }
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    await act(async () => { await rendu.result.current.toggleDayService(1, 'peinture') })
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(RESEAU)
    expect(base.reglage).toEqual({ '1': ['peinture'] })

    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    expect(rendu.result.current.dayServices).toEqual({ '1': ['peinture'] })
  })

  it('réponse coupée après l’enregistrement : l’heure reste affichée, sans message', async () => {
    const creneaux = enBase([{ ...CRENEAU }])
    const ecrire = ecriture
    ecriture = (corps) => {
      void ecrire(corps)
      return new Response('{"data":{"id"')
    }
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'start_time', '09:00') })
    expect(creneaux).toEqual([{ ...CRENEAU, start_time: '09:00' }])
    expect(rendu.result.current.availability).toEqual(creneaux)
    expect(m.toastError).not.toHaveBeenCalled()
  })
})

describe('horaires de l’artisan : sa fiche, comme avant', () => {
  it('basculer, changer une heure, prestations par jour : tout part sur `artisan.id`', async () => {
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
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
