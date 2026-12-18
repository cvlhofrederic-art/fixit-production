/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx, onglet Compte, que l'appli Vitfix Pro affiche aussi),
 * interrupteur « Validation automatique des RDV », 06/12/2026.
 *
 * Il basculait avant d'écrire `profiles_artisan.auto_accept`, sans lire le résultat : un refus de la base, une ligne
 * filtrée par la RLS ou une coupure du réseau le laissaient basculé sans que rien soit enregistré, et sans un mot (même
 * défaut que le tableau de bord, corrigé par #967). Contrat vérifié ici, sur la page entière (la section Compte, chargée
 * à la demande, est remplacée par un bouton simulé qui reçoit les mêmes props) : l'interrupteur ne bascule qu'une fois la
 * valeur enregistrée sur la fiche chargée, un toucher de plus pendant l'écriture est ignoré, et un échec le laisse en
 * place et se dit dans la langue de l'écran. Les autres motifs (session expirée…) passent par la même écriture
 * (lib/agenda/validation-automatique.ts), couverte aussi par tests/pro-dashboard/validation-automatique-invite.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

const m = vi.hoisted(() => ({
  fiche: { id: 'fiche-artisan', user_id: 'compte-artisan', company_name: 'Atelier Test', auto_accept: false },
  ecritures: [] as Record<string, unknown>[],
  reponseEcriture: vi.fn(),
  toastError: vi.fn(),
  locale: 'fr',
}))

// Client Supabase. Lectures du chargement : la fiche du compte (`select('*').eq('user_id', …).single()`) et ses
// prestations (`select('*').eq(…)` attendu tel quel : liste vide). Écriture `update(valeur).eq(colonne, id)
// .select(colonnes)`, notée à `select` ; sa réponse (`{ data, error, status }`, comme postgrest-js) vient de
// `m.reponseEcriture`.
vi.mock('@/lib/supabase', () => {
  const canal = { on: () => canal }
  const lecture = (table: string) => Object.assign(Promise.resolve({ data: [], error: null }), {
    single: async () => ({ data: table === 'profiles_artisan' ? { ...m.fiche } : null, error: null }),
  })
  const ecriture = (table: string, valeur: unknown) => ({
    eq: (colonne: string, id: unknown) => ({
      select: (colonnes: string) => {
        m.ecritures.push({ table, valeur, filtre: { [colonne]: id }, colonnes })
        return m.reponseEcriture()
      },
    }),
  })
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: m.fiche.user_id }, access_token: 'jeton-de-test' } } }) },
      channel: () => canal,
      removeChannel: () => undefined,
      from: (table: string) => ({
        select: () => ({ eq: () => lecture(table) }),
        update: (valeur: unknown) => ecriture(table, valeur),
      }),
    },
  }
})
vi.mock('sonner', () => ({ toast: { error: m.toastError, success: vi.fn(), warning: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: (cle: string) => cle, locale: m.locale }) }))
vi.mock('@/lib/bookings-fetch', () => ({ fetchAllBookings: async () => ({ data: [] }) }))
vi.mock('@/lib/realtime-reconnect', () => ({ subscribeWithReconnect: () => undefined }))
// Sections chargées à la demande : seule celle qui reçoit l'interrupteur (Compte) est rendue, réduite à lui.
vi.mock('next/dynamic', async () => {
  const { createElement } = await import('react')
  return {
    default: () => function SectionReduite(props: { autoAccept?: boolean; toggleAutoAccept?: () => void }) {
      return props.toggleAutoAccept
        ? createElement('button', { type: 'button', 'aria-pressed': props.autoAccept, onClick: props.toggleAutoAccept }, 'Validation automatique des RDV')
        : null
    },
  }
})

import MobileDashboard from '@/app/(commun)/pro/mobile/page'

const LIGNE_ECRITE = { data: [{ id: m.fiche.id }], error: null, status: 200 }
const AUCUNE_LIGNE = { data: [], error: null, status: 200 }
const REPLI = 'Enregistrement impossible.'
const RESEAU = 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.'

/** Ouvre l'écran (la fiche en base sur `depart`), puis l'onglet Compte ; rend l'interrupteur. */
async function ouvrirCompte(depart = false): Promise<HTMLElement> {
  m.fiche.auto_accept = depart
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByText('mob.nav.account', {}, { timeout: 5000 }))
  return screen.getByRole('button', { name: 'Validation automatique des RDV' })
}

// Les échecs voulus sont journalisés par l'écriture (console.error) : rendus muets le temps du test.
let journalMuet: { mockRestore: () => void } | undefined

beforeEach(() => {
  m.ecritures = []
  m.reponseEcriture.mockReset()
  m.toastError.mockReset()
  m.locale = 'fr'
  // Disponibilités, prestations par jour, notifications : réponses vides.
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
  journalMuet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  journalMuet?.mockRestore()
})

describe('écran mobile : « Validation automatique des RDV » ne bascule qu’une fois enregistrée', () => {
  it('écrit la valeur sur la fiche chargée, puis bascule, sans message', async () => {
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    const interrupteur = await ouvrirCompte(false)
    expect(interrupteur).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(interrupteur)

    await waitFor(() => expect(interrupteur).toHaveAttribute('aria-pressed', 'true'))
    expect(m.ecritures).toEqual([{ table: 'profiles_artisan', valeur: { auto_accept: true }, filtre: { id: 'fiche-artisan' }, colonnes: 'id' }])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('désactive de la même façon une validation déjà active', async () => {
    m.reponseEcriture.mockResolvedValue(LIGNE_ECRITE)
    const interrupteur = await ouvrirCompte(true)
    expect(interrupteur).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(interrupteur)

    await waitFor(() => expect(interrupteur).toHaveAttribute('aria-pressed', 'false'))
    expect(m.ecritures).toEqual([expect.objectContaining({ valeur: { auto_accept: false }, filtre: { id: 'fiche-artisan' } })])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('ne bascule pas avant la réponse de la base', async () => {
    let repondre: (reponse: unknown) => void = () => undefined
    m.reponseEcriture.mockReturnValue(new Promise(resoudre => { repondre = resoudre }))
    const interrupteur = await ouvrirCompte(false)

    fireEvent.click(interrupteur)

    await waitFor(() => expect(m.ecritures).toHaveLength(1))
    expect(interrupteur).toHaveAttribute('aria-pressed', 'false')
    await act(async () => { repondre(LIGNE_ECRITE) })
    await waitFor(() => expect(interrupteur).toHaveAttribute('aria-pressed', 'true'))
  })

  it('ignore un toucher de plus pendant l’écriture, puis repart de la valeur enregistrée', async () => {
    let repondre: (reponse: unknown) => void = () => undefined
    m.reponseEcriture.mockReturnValueOnce(new Promise(resoudre => { repondre = resoudre }))
    const interrupteur = await ouvrirCompte(false)

    fireEvent.click(interrupteur)
    fireEvent.click(interrupteur)

    expect(m.ecritures).toHaveLength(1)
    await act(async () => { repondre(LIGNE_ECRITE) })
    await waitFor(() => expect(interrupteur).toHaveAttribute('aria-pressed', 'true'))
    expect(m.ecritures).toHaveLength(1)

    m.reponseEcriture.mockResolvedValueOnce(LIGNE_ECRITE)
    fireEvent.click(interrupteur)

    await waitFor(() => expect(interrupteur).toHaveAttribute('aria-pressed', 'false'))
    expect(m.ecritures.map(e => e.valeur)).toEqual([{ auto_accept: true }, { auto_accept: false }])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it.each([
    ['refus de la base (403)', () => Promise.resolve({ data: null, error: { message: 'permission denied', code: '42501' }, status: 403 }), REPLI],
    ['ligne filtrée par la RLS, sans erreur', () => Promise.resolve(AUCUNE_LIGNE), REPLI],
    ['réseau coupé (postgrest-js rend le statut 0)', () => Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 }), RESEAU],
    ['exception du client', () => Promise.reject(new Error('panne inattendue')), RESEAU],
  ])('%s : l’interrupteur reste en place et le motif s’affiche', async (_cas, reponse, message) => {
    m.reponseEcriture.mockImplementation(reponse)
    const interrupteur = await ouvrirCompte(false)

    fireEvent.click(interrupteur)

    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1))
    expect(m.toastError).toHaveBeenCalledWith(message)
    expect(interrupteur).toHaveAttribute('aria-pressed', 'false')
  })

  it('écran en portugais : le motif est en portugais', async () => {
    m.locale = 'pt'
    m.reponseEcriture.mockResolvedValue(AUCUNE_LIGNE)
    const interrupteur = await ouvrirCompte(true)

    fireEvent.click(interrupteur)

    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1))
    expect(m.toastError).toHaveBeenCalledWith('Não foi possível guardar.')
    expect(interrupteur).toHaveAttribute('aria-pressed', 'true')
  })
})
