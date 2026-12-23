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
let ecriture: (corps: Record<string, unknown>) => Response = () => Response.json({ data: { id: 'creneau-nouveau' } })
let lecture: () => Response | Promise<Response> = () => Response.json({ data: [CRENEAU] })
let prestations: () => Response | Promise<Response> = () => Response.json({ data: {} })
const panne = () => Response.json({ error: 'panne' }, { status: 500 })
const NON_LUS = "Les horaires n'ont pas pu être chargés. Rechargez la page."

/** Lecture qui ne répond qu'à la demande, pour agir pendant qu'elle est en route. */
function lectureEnAttente() {
  let repondre: (donnees: unknown) => void = () => {}
  const reponse = new Promise<Response>((resoudre) => { repondre = (data) => resoudre(Response.json({ data })) })
  return { reponse, repondre }
}

/** Table des créneaux : ce qui s'y écrit est ce qui s'y relit ensuite, comme derrière la vraie route. */
function enBase(creneaux: Array<Record<string, unknown>> = []) {
  lecture = () => Response.json({ data: creneaux })
  ecriture = ({ availability_id, field, value, ...creneau }) => {
    let ligne = creneaux.find((c) => c.id === availability_id || (c.day_of_week === creneau.day_of_week && c.slot_type === creneau.slot_type))
    if (!ligne) creneaux.push(ligne = { id: `${creneau.slot_type}-${creneau.day_of_week}` })
    Object.assign(ligne, field ? { [String(field)]: value } : creneau)
    return Response.json({ data: ligne })
  }
  return creneaux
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
    const reponses = [() => Response.json({ data: [CRENEAU] }), panne].values()
    lecture = () => reponses.next().value!()
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    // Une semaine de deux plages moins le créneau déjà en base.
    expect(ecrituresVers('/api/availability')).toHaveLength(13)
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

  it('session illisible au moment de créer les créneaux : la semaine lue s’affiche, les changements suivants passent', async () => {
    m.session.mockRejectedValue(new Error('verrou de session'))
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id) })
    expect(rendu.result.current.availability).toEqual([CRENEAU])

    m.session.mockResolvedValue({ data: { session: { access_token: 'jeton-de-test' } } })
    await act(async () => { await rendu.result.current.updateAvailabilityTime(2, 'end_time', '16:00') })
    expect(rendu.result.current.availability).toEqual([{ ...CRENEAU, end_time: '16:00' }])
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
    expect(m.toastError).toHaveBeenCalledExactlyOnceWith(NON_LUS)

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
    expect(m.toastError.mock.calls).toEqual([[NON_LUS], [NON_LUS], [NON_LUS]])

    // « Peinture » s'affichait décochée le mardi : la cocher ne la retire pas, même si la base l'avait déjà.
    prestations = () => Response.json({ data: { '1': ['peinture'], '2': ['carrelage', 'peinture'] } })
    await act(async () => { await rendu.result.current.toggleDayService(2, 'peinture') })
    await act(async () => { await rendu.result.current.toggleDayService(3, 'peinture') })
    await act(async () => { await rendu.result.current.toggleDayService(1, 'peinture') })
    expect(ecrituresVers('/api/availability-services').map((e) => e.corps?.dayServices)).toEqual([
      { '1': ['peinture'], '2': ['carrelage', 'peinture'] },
      { '1': ['peinture'], '2': ['carrelage', 'peinture'], '3': ['peinture'] },
      { '1': [], '2': ['carrelage', 'peinture'], '3': ['peinture'] },
    ])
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

  it('Fixy a changé le réglage en base : le clic suivant en repart, pas de l’ancien', async () => {
    const rendu = monter(ARTISAN)
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    prestations = () => Response.json({ data: { '4': ['peinture'] } })
    lecture = () => Response.json({ data: [] })
    act(() => { rendu.result.current.horairesARelire() })
    await act(async () => { await rendu.result.current.toggleDayService(1, 'carrelage') })
    expect(ecrituresVers('/api/availability-services')[0].corps?.dayServices).toEqual({ '1': ['carrelage'], '4': ['peinture'] })
    await act(async () => { await rendu.result.current.loadCalendarData(ARTISAN.id, false) })
    expect(rendu.result.current.availability).toEqual([])
  })
})

// Relevé du 23/12/2026 : parti avant la fin du chargement, un changement se faisait écraser par la semaine par défaut,
// ou la laissait à l'écran sans qu'elle soit créée (un client ne pouvait réserver que le jour cliqué).
describe('horaires changés avant la fin du chargement : la semaine d’abord, le changement ensuite', () => {
  const SAMEDI = { ...CRENEAU, id: 'creneau-samedi', day_of_week: 6 }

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
    expect(m.toastError.mock.calls).toEqual([[NON_LUS], [NON_LUS]])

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
    // Créés une seconde fois, les créneaux par défaut refermaient le samedi que le pro venait d'ouvrir.
    expect(joursOuverts(creneaux)).toEqual([1, 2, 3, 4, 5, 6])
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

  it('heure changée pendant la relecture qui suit la bascule d’un autre jour : elle reste affichée', async () => {
    const creneaux = enBase([{ ...CRENEAU }])
    const rendu = monter(INVITE)
    await act(async () => { await rendu.result.current.loadCalendarData(FICHE_SOCIETE, false) })
    let changement: Promise<void> | undefined
    lecture = async () => {
      const reponse = Response.json({ data: creneaux })
      changement ??= rendu.result.current.updateAvailabilityTime(2, 'start_time', '07:00')
      await new Promise((suite) => setTimeout(suite, 10))
      return reponse
    }
    await act(async () => {
      await rendu.result.current.toggleDayAvailability(6)
      await changement
    })
    expect(creneaux).toEqual([{ ...CRENEAU, start_time: '07:00' }, expect.objectContaining({ day_of_week: 6, is_available: true })])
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
