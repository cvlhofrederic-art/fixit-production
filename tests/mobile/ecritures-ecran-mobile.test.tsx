/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx, que l'appli Vitfix Pro affiche aussi) : trois écritures qui ne
 * lisaient pas leur résultat, corrigées le 07/12/2026 (components/pro-mobile/enregistrements.ts).
 *
 * - Réglages de l'onglet Compte (`saveSettings`) : le nom de l'entreprise en tête de l'onglet changeait même quand
 *   l'écriture avait échoué, sans un mot.
 * - Statut d'un rendez-vous (`updateBookingStatus`) : « confirmé » affiché et rappel de la veille programmé même quand la
 *   mise à jour avait échoué ; la notification d'une demande se fermait aussi. La preuve d'intervention écrivait
 *   « terminé » une seconde fois sans lire le résultat, et un échec n'arrêtait ni le rapport ni l'envoi au syndic ;
 *   un stockage plein (photos) la bloquait sans un mot, et la fin d'une écriture fermait la preuve d'un autre
 *   rendez-vous ouverte entre-temps.
 * - Jours travaillés (`toggleDayAvailability`) : la réponse du POST /api/availability n'était pas lue, une relecture en
 *   échec vidait les jours affichés, et un jour fermé (`is_available` faux : la route bascule le champ sans retirer la
 *   ligne) restait affiché ouvert. Le toucher envoie maintenant l'état voulu : un second toucher ou un nouvel essai ne
 *   rebascule pas le jour, et une relecture ancienne n'écrase pas une plus récente.
 *
 * Contrat vérifié ici, sur la page entière et la vraie section Compte : l'écran ne change qu'une fois l'écriture faite ;
 * un échec le laisse tel qu'en base et se dit dans la langue de l'écran, jamais par le texte brut du serveur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { COLONNES_PROFILES_ARTISAN_PRODUCTION } from '../helpers/colonnes-profiles-artisan'

/** Réponse de `fetch`, réduite à ce que l'écran lit. */
type Reponse = { ok: boolean; status: number; json: () => Promise<unknown> }
type ChargeNotif = { new: Record<string, unknown> }

const m = vi.hoisted(() => ({
  fiche: {
    id: 'fiche-artisan', user_id: 'compte-artisan', company_name: 'Atelier Test', phone: '0612345678',
    auto_reply_message: 'Merci pour votre demande !', auto_block_duration_minutes: 240, zone_radius_km: 30, auto_accept: false,
  },
  rdv: [] as Record<string, unknown>[],
  jours: [] as Record<string, unknown>[],
  ecritures: [] as Record<string, unknown>[],
  reponseEcriture: vi.fn(),
  posts: [] as { autorisation: unknown; corps: unknown }[],
  reponsePost: vi.fn(),
  reponseRelecture: vi.fn(),
  lectures: [] as unknown[],
  session: true,
  surNotif: undefined as undefined | ((charge: { new: Record<string, unknown> }) => void),
  toastError: vi.fn(),
  programmerRappel: vi.fn(),
  annulerRappel: vi.fn(),
  locale: 'fr',
}))

// Client Supabase. Lectures du chargement : la fiche du compte (`select('*').eq('user_id', …).single()`) et ses
// prestations (`select('*').eq(…)` attendu tel quel : liste vide). Écriture `update(valeur).eq(colonne, id)
// .select(colonnes)`, notée dès `eq` : une écriture non lue (sans `.select`) y figure donc sans colonnes, et réussit.
// La réponse d'une écriture lue (`{ data, error, status }`, comme postgrest-js) vient de `m.reponseEcriture`. Le canal
// temps réel garde le rappel des notifications, pour en simuler une.
vi.mock('@/lib/supabase', () => {
  const canal = {
    on: (_evenement: unknown, _filtre: unknown, rappel?: (charge: { new: Record<string, unknown> }) => void) => {
      if (rappel) m.surNotif = rappel
      return canal
    },
  }
  return {
    supabase: {
      auth: {
        getSession: async () => ({
          data: { session: m.session ? { user: { id: m.fiche.user_id }, access_token: 'jeton-de-test' } : null },
        }),
      },
      channel: () => canal,
      removeChannel: () => undefined,
      from: (table: string) => ({
        select: () => ({
          eq: () => Object.assign(Promise.resolve({ data: [], error: null }), {
            single: async () => ({ data: table === 'profiles_artisan' ? { ...m.fiche } : null, error: null }),
          }),
        }),
        update: (valeur: unknown) => ({
          eq: (colonne: string, id: unknown) => {
            const ecriture: Record<string, unknown> = { table, valeur, filtre: { [colonne]: id } }
            m.ecritures.push(ecriture)
            return Object.assign(Promise.resolve({ data: null, error: null, status: 204 }), {
              select: (colonnes: string) => {
                ecriture.colonnes = colonnes
                return m.reponseEcriture()
              },
            })
          },
        }),
      }),
    },
  }
})
vi.mock('sonner', () => ({ toast: { error: m.toastError, success: vi.fn(), warning: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (cle: string) => cle, locale: m.locale }) }))
vi.mock('@/lib/bookings-fetch', () => ({ fetchAllBookings: async () => ({ data: m.rdv.map(rdv => ({ ...rdv })) }) }))
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: () => undefined }))
// Rappels locaux de l'appli (importés à la demande par la page).
vi.mock('@/lib/notifications', () => ({
  scheduleInterventionReminder: m.programmerRappel,
  cancelInterventionReminder: m.annulerRappel,
}))
// Sections chargées à la demande : la section Compte est la vraie (formulaire, jours travaillés) ; les autres ne sont
// pas rendues (les rendez-vous se manipulent dans l'onglet Interventions, qui est dans la page).
vi.mock('next/dynamic', async () => {
  const { createElement } = await import('react')
  const { default: SectionCompte } = await import('@/components/pro-mobile/pages/MobileSettingsSection')
  return {
    default: () => function Section(props: Record<string, unknown>) {
      return props.saveSettings ? createElement(SectionCompte, props as unknown as Parameters<typeof SectionCompte>[0]) : null
    },
  }
})

import MobileDashboard from '@/app/(commun)/pro/mobile/page'

const LIGNE_ECRITE = { data: [{ id: 'ligne-ecrite' }], error: null, status: 200 }
const AUCUNE_LIGNE = { data: [], error: null, status: 200 }
const RESEAU = 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.'
const SESSION = 'Session expirée. Reconnectez-vous.'
const DEBIT = 'Trop de demandes en peu de temps. Patientez une minute, puis réessayez.'
const REPLI_REGLAGES = "Les réglages n'ont pas été enregistrés. Réessayez."
const REPLI_RDV = "Le rendez-vous n'a pas été mis à jour. Réessayez."
const REPLI_JOURS = "Les jours travaillés n'ont pas été enregistrés. Réessayez."

const RDV = {
  id: 'rdv-1', status: 'pending', booking_date: '2026-12-08', booking_time: '10:00:00', address: '1 rue du Test',
  notes: 'Client: Jean Test', services: { name: 'Fuite' },
}

function reponse(statut: number, corps: unknown): Reponse {
  return { ok: statut >= 200 && statut < 300, status: statut, json: async () => corps }
}

/** Ligne de la plage RDV directe d'un jour (0 = dimanche), comme la route la rend. */
function jour(jourSemaine: number, ouvert: boolean): Record<string, unknown> {
  return {
    id: `jour-${jourSemaine}`, artisan_id: 'fiche-artisan', day_of_week: jourSemaine, start_time: '08:00',
    end_time: '17:00', is_available: ouvert, slot_type: 'rdv',
  }
}

/** Échecs d'une mise à jour Supabase et motif attendu (`repli` : texte de l'écriture). */
function echecsDeLaBase(repli: string): Array<[string, () => Promise<unknown>, string]> {
  return [
    ['refus de la base (403)', () => Promise.resolve({ data: null, error: { message: 'permission denied for table', code: '42501' }, status: 403 }), repli],
    ['ligne filtrée par la RLS, sans erreur', () => Promise.resolve(AUCUNE_LIGNE), repli],
    ['session expirée (401)', () => Promise.resolve({ data: null, error: { message: 'JWT expired', code: 'PGRST301' }, status: 401 }), SESSION],
    ['réseau coupé (postgrest-js rend le statut 0)', () => Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 }), RESEAU],
    ['exception du client', () => Promise.reject(new Error('panne inattendue')), RESEAU],
  ]
}

/** Laisse passer les suites asynchrones (import du module des rappels, relecture) avant de constater leur absence. */
async function laisserFiler(): Promise<void> {
  await act(async () => { await new Promise(resoudre => setTimeout(resoudre, 50)) })
}

/** Ouvre l'écran, puis l'onglet Compte. */
async function ouvrirCompte(): Promise<void> {
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByText('mob.nav.account', {}, { timeout: 5000 }))
  await screen.findByRole('button', { name: 'mob.save' })
}

// Les échecs voulus sont journalisés par les écritures (console.error) : rendus muets le temps du test.
let journalMuet: { mockRestore: () => void } | undefined

beforeEach(() => {
  m.rdv = [{ ...RDV, services: { ...RDV.services } }]
  m.jours = []
  m.ecritures = []
  m.posts = []
  m.lectures = []
  m.session = true
  m.surNotif = undefined
  m.locale = 'fr'
  m.reponseEcriture.mockReset()
  m.reponsePost.mockReset()
  m.reponseRelecture.mockReset()
  m.toastError.mockReset()
  m.programmerRappel.mockReset().mockResolvedValue(undefined)
  m.annulerRappel.mockReset().mockResolvedValue(undefined)
  // Jours travaillés : lecture du chargement (m.jours), écriture POST (m.reponsePost), relecture après une écriture
  // (m.reponseRelecture). Chaque lecture note son mode de cache (m.lectures). Le reste : réponses vides.
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('/api/availability?')) {
      m.lectures.push(init?.cache)
      return m.posts.length === 0 ? reponse(200, { data: m.jours.map(j => ({ ...j })) }) : m.reponseRelecture()
    }
    if (url.endsWith('/api/availability') && init?.method === 'POST') {
      m.posts.push({ autorisation: (init.headers as Record<string, string>).Authorization, corps: JSON.parse(String(init.body)) })
      return m.reponsePost()
    }
    return reponse(200, { data: [] })
  }))
  journalMuet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  journalMuet?.mockRestore()
})

describe('écran mobile, onglet Compte : les réglages ne s’affichent qu’une fois enregistrés', () => {
  /** Change le nom de l'entreprise dans le formulaire, puis enregistre. */
  function renommerPuisEnregistrer(nom: string): void {
    fireEvent.change(screen.getByDisplayValue('Atelier Test'), { target: { value: nom } })
    fireEvent.click(screen.getByRole('button', { name: 'mob.save' }))
  }

  it('écrit les réglages sur la fiche chargée, puis les affiche, sans message', async () => {
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    await ouvrirCompte()
    expect(screen.getByText('Atelier Test')).toBeInTheDocument()

    renommerPuisEnregistrer('Atelier Neuf')

    expect(await screen.findByText('Atelier Neuf')).toBeInTheDocument()
    expect(m.ecritures).toEqual([{
      table: 'profiles_artisan',
      valeur: {
        company_name: 'Atelier Neuf', phone: '0612345678', auto_reply_message: 'Merci pour votre demande !',
        auto_block_duration_minutes: 240, zone_radius_km: 30,
      },
      filtre: { id: 'fiche-artisan' },
      colonnes: 'id',
    }])
    // Colonnes relevées en production (le schéma de prod diffère des migrations) : une colonne absente ferait tout échouer.
    expect(Object.keys(m.ecritures[0].valeur as object).filter(c => !COLONNES_PROFILES_ARTISAN_PRODUCTION.includes(c))).toEqual([])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('n’affiche rien de nouveau avant la réponse de la base', async () => {
    let repondre: (reponseEcriture: unknown) => void = () => undefined
    m.reponseEcriture.mockReturnValue(new Promise(resoudre => { repondre = resoudre }))
    await ouvrirCompte()

    renommerPuisEnregistrer('Atelier Neuf')

    await waitFor(() => expect(m.ecritures).toHaveLength(1))
    expect(screen.getByText('Atelier Test')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mob.saving' })).toBeDisabled()
    await act(async () => { repondre(LIGNE_ECRITE) })
    expect(await screen.findByText('Atelier Neuf')).toBeInTheDocument()
  })

  it.each(echecsDeLaBase(REPLI_REGLAGES))('%s : la fiche affichée reste celle de la base, la saisie reste, le motif s’affiche', async (_cas, ecriture, message) => {
    m.reponseEcriture.mockImplementation(ecriture)
    await ouvrirCompte()

    renommerPuisEnregistrer('Atelier Neuf')

    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1))
    expect(m.toastError).toHaveBeenCalledWith(message)
    expect(screen.getByText('Atelier Test')).toBeInTheDocument()
    expect(screen.queryByText('Atelier Neuf')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue('Atelier Neuf')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mob.save' })).toBeEnabled()
  })

  it('écran en portugais : le motif est en portugais', async () => {
    m.locale = 'pt'
    m.reponseEcriture.mockResolvedValue(AUCUNE_LIGNE)
    await ouvrirCompte()

    renommerPuisEnregistrer('Atelier Neuf')

    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1))
    expect(m.toastError).toHaveBeenCalledWith('As definições não foram guardadas. Tente novamente.')
    expect(screen.getByText('Atelier Test')).toBeInTheDocument()
  })
})

describe('écran mobile : le statut d’un rendez-vous ne change qu’une fois enregistré', () => {
  /** Ouvre l'écran, puis l'onglet Interventions, et déplie la carte du rendez-vous. */
  async function ouvrirRendezVous(): Promise<void> {
    render(<MobileDashboard />)
    fireEvent.click(await screen.findByText('mob.nav.rdv', {}, { timeout: 5000 }))
    fireEvent.click(screen.getByText('Jean Test'))
  }

  it('confirmé : écrit le statut sur le rendez-vous, l’affiche, puis programme le rappel de la veille', async () => {
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    await ouvrirRendezVous()
    expect(screen.getByText('mob.pending')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '✓ mob.confirm' }))

    expect(await screen.findByText('mob.confirmed')).toBeInTheDocument()
    expect(m.ecritures).toEqual([{
      table: 'bookings', valeur: { status: 'confirmed', confirmed_at: expect.any(String) }, filtre: { id: 'rdv-1' }, colonnes: 'id',
    }])
    await waitFor(() => expect(m.programmerRappel).toHaveBeenCalledWith({
      id: 'rdv-1', booking_date: '2026-12-08', booking_time: '10:00:00', address: '1 rue du Test', serviceName: 'Fuite',
    }))
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('n’affiche pas « confirmé » avant la réponse de la base', async () => {
    let repondre: (reponseEcriture: unknown) => void = () => undefined
    m.reponseEcriture.mockReturnValue(new Promise(resoudre => { repondre = resoudre }))
    await ouvrirRendezVous()

    fireEvent.click(screen.getByRole('button', { name: '✓ mob.confirm' }))

    await waitFor(() => expect(m.ecritures).toHaveLength(1))
    expect(screen.getByText('mob.pending')).toBeInTheDocument()
    await act(async () => { repondre(LIGNE_ECRITE) })
    expect(await screen.findByText('mob.confirmed')).toBeInTheDocument()
  })

  it.each(echecsDeLaBase(REPLI_RDV))('%s : le rendez-vous reste en attente, sans rappel, et le motif s’affiche', async (_cas, ecriture, message) => {
    m.reponseEcriture.mockImplementation(ecriture)
    await ouvrirRendezVous()

    fireEvent.click(screen.getByRole('button', { name: '✓ mob.confirm' }))

    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1))
    expect(m.toastError).toHaveBeenCalledWith(message)
    await laisserFiler()
    expect(screen.getByText('mob.pending')).toBeInTheDocument()
    expect(screen.queryByText('mob.confirmed')).not.toBeInTheDocument()
    expect(m.programmerRappel).not.toHaveBeenCalled()
  })

  it('refusé : écrit l’annulation, l’affiche, puis annule le rappel', async () => {
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    await ouvrirRendezVous()

    fireEvent.click(screen.getByRole('button', { name: '✕ mob.refuse' }))

    expect(await screen.findByText('mob.cancelled')).toBeInTheDocument()
    expect(m.ecritures).toEqual([expect.objectContaining({ table: 'bookings', valeur: { status: 'cancelled', cancelled_at: expect.any(String) } })])
    await waitFor(() => expect(m.annulerRappel).toHaveBeenCalledWith('rdv-1'))
  })

  it('refus en échec : le rendez-vous reste en attente et son rappel n’est pas annulé', async () => {
    m.reponseEcriture.mockResolvedValue(AUCUNE_LIGNE)
    await ouvrirRendezVous()

    fireEvent.click(screen.getByRole('button', { name: '✕ mob.refuse' }))

    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith(REPLI_RDV))
    await laisserFiler()
    expect(screen.getByText('mob.pending')).toBeInTheDocument()
    expect(m.annulerRappel).not.toHaveBeenCalled()
  })

  it('écran en portugais : le motif est en portugais', async () => {
    m.locale = 'pt'
    m.reponseEcriture.mockResolvedValue(AUCUNE_LIGNE)
    await ouvrirRendezVous()

    fireEvent.click(screen.getByRole('button', { name: '✓ mob.confirm' }))

    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith('A marcação não foi atualizada. Tente novamente.'))
    expect(screen.getByText('mob.pending')).toBeInTheDocument()
  })

  describe('notification d’une nouvelle demande', () => {
    /** Ouvre l'écran et fait arriver la notification temps réel d'une demande de rendez-vous. */
    async function recevoirDemande(): Promise<void> {
      render(<MobileDashboard />)
      await screen.findByText('mob.nav.home', {}, { timeout: 5000 })
      await waitFor(() => expect(m.surNotif).toBeDefined())
      const charge: ChargeNotif = {
        new: {
          id: 'notif-1', title: 'Nouvelle demande', body: 'Jean Test, demain à 10 h', type: 'new_booking',
          created_at: '2026-12-07T09:00:00Z', data_json: { booking_id: 'rdv-1' },
        },
      }
      act(() => m.surNotif?.(charge))
      await screen.findByText('Nouvelle demande')
    }

    it('confirmée : la notification se ferme une fois le statut enregistré', async () => {
      m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
      await recevoirDemande()

      fireEvent.click(screen.getByRole('button', { name: 'mob.confirm' }))

      await waitFor(() => expect(screen.queryByText('Nouvelle demande')).not.toBeInTheDocument())
      expect(m.ecritures).toEqual([expect.objectContaining({ table: 'bookings', valeur: expect.objectContaining({ status: 'confirmed' }), filtre: { id: 'rdv-1' } })])
      expect(m.toastError).not.toHaveBeenCalled()
    })

    it.each([
      ['confirmation', 'mob.confirm'],
      ['refus', 'mob.refuse'],
    ])('%s en échec : la notification reste ouverte et le motif s’affiche', async (_cas, bouton) => {
      m.reponseEcriture.mockResolvedValue(AUCUNE_LIGNE)
      await recevoirDemande()

      fireEvent.click(screen.getByRole('button', { name: bouton }))

      await waitFor(() => expect(m.toastError).toHaveBeenCalledWith(REPLI_RDV))
      expect(screen.getByText('Nouvelle demande')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: bouton })).toBeEnabled())
    })
  })
})

describe('écran mobile, onglet Compte : les jours travaillés suivent la base', () => {
  const LUNDI = 'proDash.days.monShort'
  const MERCREDI = 'proDash.days.wedShort'
  const OUVERT = 'bg-[#FFC107]'
  const bouton = (nom: string): HTMLElement => screen.getByRole('button', { name: nom })

  /** Ouvre l'onglet Compte sur lundi ouvert, mardi fermé (ligne présente), mercredi ouvert, jeudi sans ligne. */
  async function ouvrirJours(): Promise<void> {
    m.jours = [jour(1, true), jour(2, false), jour(3, true)]
    await ouvrirCompte()
  }

  it('affiche ouverts les seuls jours marqués disponibles en base', async () => {
    await ouvrirJours()

    expect(bouton(LUNDI)).toHaveClass(OUVERT)
    expect(bouton('proDash.days.tueShort')).not.toHaveClass(OUVERT)
    expect(bouton(MERCREDI)).toHaveClass(OUVERT)
    expect(bouton('proDash.days.thuShort')).not.toHaveClass(OUVERT)
  })

  it('ferme un jour : écrit l’état voulu avec la session, relit sans cache, puis l’affiche fermé', async () => {
    m.reponsePost.mockResolvedValue(reponse(200, { data: jour(1, false), action: 'set' }))
    m.reponseRelecture.mockResolvedValue(reponse(200, { data: [jour(1, false), jour(2, false), jour(3, true)] }))
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))

    await waitFor(() => expect(bouton(LUNDI)).not.toHaveClass(OUVERT))
    expect(m.posts).toEqual([{
      autorisation: 'Bearer jeton-de-test',
      corps: { artisan_id: 'fiche-artisan', day_of_week: 1, slot_type: 'rdv', is_available: false },
    }])
    expect(bouton(MERCREDI)).toHaveClass(OUVERT)
    expect(m.toastError).not.toHaveBeenCalled()
    // Chargement et relecture sans cache : la route répond max-age=10, et chaque toucher se calcule sur l'affichage.
    await waitFor(() => expect(m.lectures).toEqual(['no-store', 'no-store']))
  })

  it.each([
    ['un jour fermé (ligne présente)', 'proDash.days.tueShort', 2, 'set'],
    ['un jour sans ligne (la route le crée)', 'proDash.days.thuShort', 4, 'created'],
  ])('ouvre %s : demande un jour ouvert, puis l’affiche ouvert', async (_cas, nom, jourSemaine, action) => {
    m.reponsePost.mockResolvedValue(reponse(200, { data: jour(jourSemaine, true), action }))
    m.reponseRelecture.mockResolvedValue(reponse(200, { data: [jour(1, true), jour(2, false), jour(3, true), jour(jourSemaine, true)] }))
    await ouvrirJours()

    fireEvent.click(bouton(nom))

    await waitFor(() => expect(bouton(nom)).toHaveClass(OUVERT))
    expect(m.posts.map(p => p.corps)).toEqual([{ artisan_id: 'fiche-artisan', day_of_week: jourSemaine, slot_type: 'rdv', is_available: true }])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('un second toucher sur le même jour pendant l’écriture n’envoie rien ; un autre jour s’écrit', async () => {
    let repondreLundi: (reponsePost: Reponse) => void = () => undefined
    m.reponsePost
      .mockReturnValueOnce(new Promise<Reponse>(resoudre => { repondreLundi = resoudre }))
      .mockResolvedValueOnce(reponse(200, { data: jour(3, false), action: 'set' }))
    m.reponseRelecture
      .mockResolvedValueOnce(reponse(200, { data: [jour(1, true), jour(2, false), jour(3, false)] }))
      .mockResolvedValueOnce(reponse(200, { data: [jour(1, false), jour(2, false), jour(3, false)] }))
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))
    await waitFor(() => expect(m.posts).toHaveLength(1))
    fireEvent.click(bouton(LUNDI))
    fireEvent.click(bouton(MERCREDI))

    await waitFor(() => expect(bouton(MERCREDI)).not.toHaveClass(OUVERT))
    expect(bouton(LUNDI)).toHaveClass(OUVERT)
    await act(async () => { repondreLundi(reponse(200, { data: jour(1, false), action: 'set' })) })
    await waitFor(() => expect(bouton(LUNDI)).not.toHaveClass(OUVERT))
    await laisserFiler()
    expect(m.posts.map(p => p.corps)).toEqual([
      { artisan_id: 'fiche-artisan', day_of_week: 1, slot_type: 'rdv', is_available: false },
      { artisan_id: 'fiche-artisan', day_of_week: 3, slot_type: 'rdv', is_available: false },
    ])
  })

  it('réponse perdue : le nouvel essai redemande le même état au lieu de rebasculer le jour', async () => {
    m.reponsePost
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(reponse(200, { data: jour(1, false), action: 'set' }))
    m.reponseRelecture.mockResolvedValue(reponse(200, { data: [jour(1, false), jour(2, false), jour(3, true)] }))
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith(RESEAU))
    expect(bouton(LUNDI)).toHaveClass(OUVERT)
    fireEvent.click(bouton(LUNDI))

    await waitFor(() => expect(bouton(LUNDI)).not.toHaveClass(OUVERT))
    expect(m.posts.map(p => (p.corps as { is_available?: boolean }).is_available)).toEqual([false, false])
  })

  it('deux relectures croisées : la plus ancienne, arrivée en dernier, n’écrase pas la plus récente', async () => {
    // Base simulée : chaque POST écrit l'état demandé ; chaque relecture lit la base à son départ et répond quand le
    // test le décide.
    const base = new Map<number, boolean>([[1, true], [2, false], [3, true]])
    const relectures: Array<() => void> = []
    m.reponsePost.mockImplementation(async () => {
      const { day_of_week: jourSemaine, is_available: ouvert } = m.posts[m.posts.length - 1].corps as { day_of_week: number; is_available: boolean }
      base.set(jourSemaine, ouvert)
      return reponse(200, { data: jour(jourSemaine, ouvert), action: 'set' })
    })
    m.reponseRelecture.mockImplementation(() => {
      const instantane = [...base].map(([jourSemaine, ouvert]) => jour(jourSemaine, ouvert))
      return new Promise<Reponse>(resoudre => { relectures.push(() => resoudre(reponse(200, { data: instantane }))) })
    })
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))
    await waitFor(() => expect(relectures).toHaveLength(1))
    await waitFor(() => expect(bouton(LUNDI)).not.toHaveClass(OUVERT))
    fireEvent.click(bouton(LUNDI))
    await waitFor(() => expect(relectures).toHaveLength(2))
    await act(async () => { relectures[1]() })
    await act(async () => { relectures[0]() })
    await laisserFiler()

    expect(m.posts.map(p => (p.corps as { is_available: boolean }).is_available)).toEqual([false, true])
    expect(base.get(1)).toBe(true)
    expect(bouton(LUNDI)).toHaveClass(OUVERT)
  })

  it('deux jours écrits en même temps, relectures en échec : les deux écritures restent affichées', async () => {
    let repondreLundi: (reponsePost: Reponse) => void = () => undefined
    m.reponsePost
      .mockReturnValueOnce(new Promise<Reponse>(resoudre => { repondreLundi = resoudre }))
      .mockResolvedValueOnce(reponse(200, { data: jour(3, false), action: 'set' }))
    m.reponseRelecture.mockResolvedValue(reponse(500, { error: 'Failed to fetch availability' }))
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))
    await waitFor(() => expect(m.posts).toHaveLength(1))
    fireEvent.click(bouton(MERCREDI))
    await waitFor(() => expect(bouton(MERCREDI)).not.toHaveClass(OUVERT))
    await act(async () => { repondreLundi(reponse(200, { data: jour(1, false), action: 'set' })) })
    await waitFor(() => expect(bouton(LUNDI)).not.toHaveClass(OUVERT))
    await laisserFiler()

    expect(bouton(MERCREDI)).not.toHaveClass(OUVERT)
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('ne bascule pas avant la réponse du serveur', async () => {
    let repondre: (reponsePost: Reponse) => void = () => undefined
    m.reponsePost.mockReturnValue(new Promise<Reponse>(resoudre => { repondre = resoudre }))
    m.reponseRelecture.mockResolvedValue(reponse(200, { data: [jour(1, false), jour(2, false), jour(3, true)] }))
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))

    await waitFor(() => expect(m.posts).toHaveLength(1))
    expect(bouton(LUNDI)).toHaveClass(OUVERT)
    await act(async () => { repondre(reponse(200, { data: jour(1, false), action: 'set' })) })
    await waitFor(() => expect(bouton(LUNDI)).not.toHaveClass(OUVERT))
  })

  it.each([
    ['refus du serveur (403), texte brut en français', () => Promise.resolve(reponse(403, { error: "Accès refusé : vous n'êtes pas le propriétaire de ce profil" })), REPLI_JOURS],
    ['session refusée par la route (401)', () => Promise.resolve(reponse(401, { error: 'Authentification requise' })), SESSION],
    ['limite de débit (429)', () => Promise.resolve(reponse(429, { error: 'Too many requests' })), DEBIT],
    ['panne de la route (500)', () => Promise.resolve(reponse(500, { error: 'Failed to update availability' })), REPLI_JOURS],
    ['réponse illisible (502)', () => Promise.resolve({ ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token <') } }), REPLI_JOURS],
    ['réseau coupé', () => Promise.reject(new TypeError('Failed to fetch')), RESEAU],
  ])('%s : les jours restent ceux de la base et le motif s’affiche', async (_cas, post, message) => {
    m.reponsePost.mockImplementation(post)
    // Une relecture après l'échec (rien n'a été écrit) n'a pas lieu d'être : si elle avait lieu, elle viderait l'écran.
    m.reponseRelecture.mockResolvedValue(reponse(200, { data: [] }))
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))

    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1))
    expect(m.toastError).toHaveBeenCalledWith(message)
    await laisserFiler()
    expect(bouton(LUNDI)).toHaveClass(OUVERT)
    expect(bouton(MERCREDI)).toHaveClass(OUVERT)
  })

  it('sans session lisible : rien n’est envoyé, « session expirée » s’affiche', async () => {
    await ouvrirJours()
    m.session = false

    fireEvent.click(bouton(LUNDI))

    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith(SESSION))
    expect(m.posts).toEqual([])
    expect(bouton(LUNDI)).toHaveClass(OUVERT)
  })

  it.each([
    ['panne de la relecture (500)', () => Promise.resolve(reponse(500, { error: 'Failed to fetch availability' }))],
    ['limite de débit de la relecture (429)', () => Promise.resolve(reponse(429, { error: 'Too many requests' }))],
    ['réseau coupé pendant la relecture', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('écriture faite, %s : le jour écrit s’affiche et les autres restent', async (_cas, relecture) => {
    m.reponsePost.mockResolvedValue(reponse(200, { data: jour(1, false), action: 'set' }))
    m.reponseRelecture.mockImplementation(relecture)
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))

    await waitFor(() => expect(bouton(LUNDI)).not.toHaveClass(OUVERT))
    expect(bouton(MERCREDI)).toHaveClass(OUVERT)
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('écran en portugais : le motif est en portugais', async () => {
    m.locale = 'pt'
    m.reponsePost.mockResolvedValue(reponse(500, { error: 'Failed to update availability' }))
    await ouvrirJours()

    fireEvent.click(bouton(LUNDI))

    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith('Os dias de trabalho não foram guardados. Tente novamente.'))
    expect(bouton(LUNDI)).toHaveClass(OUVERT)
  })
})

describe('preuve d’intervention : « terminé » s’écrit une fois, et rien ne part sans lui', () => {
  const VALIDER = '✅ mob.pow.validateFinish'
  const PREUVE = 'Proof of Work'
  const PREUVE_NON_ARCHIVEE = "La preuve d'intervention n'a pas pu être archivée sur cet appareil."
  /** Preuve d'un passage antérieur sur le même rendez-vous, déjà gardée sur l'appareil. */
  const PREUVE_ANTERIEURE = {
    bookingId: 'rdv-1', step: 'signature', beforePhotos: [], duringPhotos: [], afterPhotos: [], description: '',
    startedAt: '2026-12-01T08:00:00.000Z', completedAt: '2026-12-01T09:00:00.000Z',
  }
  const photos = (): File[] => [1, 2, 3].map(n => new File([`photo ${n}`], `photo-${n}.jpg`, { type: 'image/jpeg' }))
  const preuvesGardees = (): Array<Record<string, unknown>> => JSON.parse(localStorage.getItem('fixit_proofs') || '[]')
  /** Envois qui suivent la fin de l'intervention : texte du rapport (IA) et rapport au syndic du rendez-vous. */
  const envoisApresPreuve = (): string[] => vi.mocked(fetch).mock.calls
    .map(([url]) => String(url))
    .filter(url => url.endsWith('/api/rapport-ia') || url.endsWith('/api/syndic/mission-report'))
  let largeurEcran: PropertyDescriptor | undefined

  beforeEach(() => {
    m.rdv = [{ ...RDV, status: 'confirmed', services: { ...RDV.services }, syndic_id: 'syndic-1' }]
    localStorage.removeItem('fixit_proofs')
    // La preuve ne s'ouvre que sur un écran de téléphone, et ne passe une étape qu'avec la position GPS.
    largeurEcran = Object.getOwnPropertyDescriptor(window, 'innerWidth')
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true })
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (succes: PositionCallback) => succes({ coords: { latitude: 43.3, longitude: 5.4 } } as GeolocationPosition) },
    })
  })

  afterEach(() => {
    if (largeurEcran) Object.defineProperty(window, 'innerWidth', largeurEcran)
    else Reflect.deleteProperty(window, 'innerWidth')
    Reflect.deleteProperty(navigator, 'geolocation')
    localStorage.removeItem('fixit_proofs')
  })

  /** Ouvre la preuve du rendez-vous confirmé, la mène jusqu'à la signature du client, puis la valide. */
  async function deroulerPreuve(): Promise<void> {
    render(<MobileDashboard />)
    fireEvent.click(await screen.findByText('mob.nav.rdv', {}, { timeout: 5000 }))
    fireEvent.click(screen.getByText('Jean Test'))
    fireEvent.click(screen.getByRole('button', { name: '📸 mob.startIntervention' }))
    const preuve = (await screen.findByText(PREUVE)).closest('.fixed') as HTMLElement
    const entreePhotos = (): HTMLInputElement => preuve.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(entreePhotos(), { target: { files: photos() } })
    await screen.findByText('mob.pow.min3Photos (3/3)')
    fireEvent.click(screen.getByRole('button', { name: 'mob.pow.next →' }))
    fireEvent.click(await screen.findByRole('button', { name: 'mob.pow.next →' }))
    await screen.findByText('mob.pow.min3Photos (0/3)')
    fireEvent.change(entreePhotos(), { target: { files: photos() } })
    await screen.findByText('mob.pow.min3Photos (3/3)')
    fireEvent.click(screen.getByRole('button', { name: 'mob.pow.clientSignature →' }))
    const signature = await waitFor(() => {
      const zone = preuve.querySelector('svg.cursor-crosshair')
      if (!zone) throw new Error('zone de signature absente')
      return zone
    })
    for (let trait = 0; trait < 3; trait++) {
      fireEvent.mouseDown(signature, { clientX: 10 + trait, clientY: 10 })
      fireEvent.mouseUp(signature)
    }
    fireEvent.click(screen.getByRole('button', { name: VALIDER }))
  }

  it('enregistré : une seule écriture, lue ; la preuve se ferme, le rapport et l’envoi au syndic partent', async () => {
    localStorage.setItem('fixit_proofs', JSON.stringify([PREUVE_ANTERIEURE]))
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    await deroulerPreuve()

    await waitFor(() => expect(screen.queryByText(PREUVE)).not.toBeInTheDocument())
    expect(m.ecritures).toEqual([{
      table: 'bookings', valeur: { status: 'completed', completed_at: expect.any(String) }, filtre: { id: 'rdv-1' }, colonnes: 'id',
    }])
    expect(screen.getByText('mob.completed')).toBeInTheDocument()
    await waitFor(() => expect(envoisApresPreuve()).toEqual(['/api/rapport-ia', '/api/syndic/mission-report']))
    // La preuve du passage s'ajoute à celle d'un passage antérieur, gardée telle quelle.
    expect(preuvesGardees()).toEqual([PREUVE_ANTERIEURE, expect.objectContaining({ bookingId: 'rdv-1', step: 'signature' })])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('non enregistré : la preuve reste ouverte, rien ne part ; le nouvel essai l’enregistre sans doubler la preuve', async () => {
    m.reponseEcriture.mockResolvedValueOnce(AUCUNE_LIGNE).mockResolvedValue(LIGNE_ECRITE)
    await deroulerPreuve()

    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith(REPLI_RDV))
    await laisserFiler()
    expect(screen.getByText(PREUVE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: VALIDER })).toBeEnabled()
    expect(screen.getByText('mob.confirmed')).toBeInTheDocument()
    expect(envoisApresPreuve()).toEqual([])
    // Photos et signature restent gardées sur l'appareil malgré l'échec.
    expect(preuvesGardees()).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: VALIDER }))

    await waitFor(() => expect(screen.queryByText(PREUVE)).not.toBeInTheDocument())
    expect(m.ecritures).toEqual([
      expect.objectContaining({ table: 'bookings', valeur: expect.objectContaining({ status: 'completed' }), colonnes: 'id' }),
      expect.objectContaining({ table: 'bookings', valeur: expect.objectContaining({ status: 'completed' }), colonnes: 'id' }),
    ])
    await waitFor(() => expect(envoisApresPreuve()).toEqual(['/api/rapport-ia', '/api/syndic/mission-report']))
    expect(preuvesGardees()).toHaveLength(1)
    expect(m.toastError).toHaveBeenCalledTimes(1)
  })

  it('pendant l’écriture du statut : la preuve est déjà archivée, « Valider » reste bloqué', async () => {
    let repondre: (reponseEcriture: unknown) => void = () => undefined
    m.reponseEcriture.mockReturnValueOnce(new Promise(resoudre => { repondre = resoudre }))
    await deroulerPreuve()

    await waitFor(() => expect(m.ecritures).toHaveLength(1))
    expect(preuvesGardees()).toHaveLength(1)
    expect(screen.queryByRole('button', { name: VALIDER })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'mob.pow.saving' })).toBeDisabled()
    await act(async () => { repondre(LIGNE_ECRITE) })
    await waitFor(() => expect(screen.queryByText(PREUVE)).not.toBeInTheDocument())
    expect(m.ecritures).toHaveLength(1)
  })

  it('✕ pendant l’écriture, puis la preuve d’un autre rendez-vous : la fin de la première ne la ferme pas', async () => {
    m.rdv = [
      { ...RDV, status: 'confirmed', services: { ...RDV.services }, syndic_id: 'syndic-1' },
      { ...RDV, id: 'rdv-2', status: 'confirmed', notes: 'Client: Marie Test', services: { name: 'Prise' } },
    ]
    let repondre: (reponseEcriture: unknown) => void = () => undefined
    m.reponseEcriture.mockReturnValueOnce(new Promise(resoudre => { repondre = resoudre }))
    await deroulerPreuve()
    await waitFor(() => expect(m.ecritures).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(screen.queryByText(PREUVE)).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Marie Test'))
    const demarrer = screen.getAllByRole('button', { name: '📸 mob.startIntervention' })
    fireEvent.click(demarrer[demarrer.length - 1])
    expect((await screen.findByText(PREUVE)).closest('.fixed')).toHaveTextContent('Prise')
    await act(async () => { repondre(LIGNE_ECRITE) })
    await laisserFiler()

    expect(screen.getAllByText('mob.completed')).toHaveLength(1)
    expect(screen.getByText(PREUVE).closest('.fixed')).toHaveTextContent('Prise')
  })

  it.each([
    ['fr', PREUVE_NON_ARCHIVEE],
    ['pt', 'A prova de intervenção não pôde ser arquivada neste dispositivo.'],
  ])('stockage plein (%s) : le motif s’affiche, « terminé » s’écrit quand même et la suite part', async (langue, message) => {
    m.locale = langue
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    const ecrireVraiment = Storage.prototype.setItem
    const stockagePlein = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, cle: string, valeur: string) {
      if (cle === 'fixit_proofs') throw new DOMException('Quota dépassé', 'QuotaExceededError')
      return ecrireVraiment.call(this, cle, valeur)
    })
    const rejets: unknown[] = []
    const surRejet = (raison: unknown): void => { rejets.push(raison) }
    process.on('unhandledRejection', surRejet)
    try {
      await deroulerPreuve()

      await waitFor(() => expect(screen.queryByText(PREUVE)).not.toBeInTheDocument())
      expect(m.toastError).toHaveBeenCalledTimes(1)
      expect(m.toastError).toHaveBeenCalledWith(message)
      expect(m.ecritures).toEqual([expect.objectContaining({ table: 'bookings', valeur: expect.objectContaining({ status: 'completed' }), colonnes: 'id' })])
      await waitFor(() => expect(envoisApresPreuve()).toEqual(['/api/rapport-ia', '/api/syndic/mission-report']))
      expect(rejets).toEqual([])
    } finally {
      process.off('unhandledRejection', surRejet)
      stockagePlein.mockRestore()
    }
  })

  it('liste des preuves illisible : laissée telle quelle, le motif s’affiche, et « terminé » s’écrit', async () => {
    localStorage.setItem('fixit_proofs', '{"pas":"une liste"}')
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    await deroulerPreuve()

    await waitFor(() => expect(screen.queryByText(PREUVE)).not.toBeInTheDocument())
    expect(m.toastError).toHaveBeenCalledWith(PREUVE_NON_ARCHIVEE)
    expect(localStorage.getItem('fixit_proofs')).toBe('{"pas":"une liste"}')
    expect(m.ecritures).toEqual([expect.objectContaining({ table: 'bookings', valeur: expect.objectContaining({ status: 'completed' }), colonnes: 'id' })])
  })
})
