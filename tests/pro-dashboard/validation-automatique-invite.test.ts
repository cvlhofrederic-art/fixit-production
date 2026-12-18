/**
 * Interrupteur « Validation automatique des RDV » de Mon profil (hooks/dashboard/useAvailability.ts), relecture adverse
 * du 26/11/2026.
 *
 * Pour un compte invité dans une société BTP, l'interrupteur écrivait `profiles_artisan.auto_accept` depuis le
 * navigateur, par `artisan.id` — son propre compte, qui n'est la ligne d'aucune fiche : la RLS filtrait sans erreur et
 * l'interrupteur basculait quand même. Contrat vérifié ici : le compte invité passe par le serveur et l'interrupteur ne
 * bascule qu'une fois l'enregistrement fait ; un refus se dit.
 *
 * Titulaire de la fiche (artisan, gérant), 06/12/2026 : il écrit toujours depuis le navigateur, mais l'interrupteur
 * basculait avant l'écriture, dont le résultat n'était pas lu. Un refus de la base, une ligne filtrée par la RLS ou une
 * coupure du réseau le laissaient basculé sans que rien soit enregistré, sans un mot. Même contrat que pour l'invité.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const m = vi.hoisted(() => ({
  ecrituresNavigateur: [] as Record<string, unknown>[],
  reponseNavigateur: vi.fn(),
  authFetch: vi.fn(),
  toastError: vi.fn(),
}))

// Écriture du navigateur `from(table).update(valeur).eq(colonne, id).select(colonnes)`, notée dès `update` ; sa réponse
// (`{ data, error, status }`, comme postgrest-js) vient de `m.reponseNavigateur`.
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-de-test' } } }) },
    from: (table: string) => {
      const ecriture: Record<string, unknown> = { table }
      const requete = {
        update: (valeur: unknown) => { ecriture.valeur = valeur; m.ecrituresNavigateur.push(ecriture); return requete },
        eq: (colonne: string, id: unknown) => { ecriture.filtre = { [colonne]: id }; return requete },
        select: (colonnes: string) => { ecriture.colonnes = colonnes; return m.reponseNavigateur() },
      }
      return requete
    },
  },
}))
vi.mock('@/lib/api-client', () => ({ authFetch: m.authFetch }))
vi.mock('sonner', () => ({ toast: { error: m.toastError, success: vi.fn(), warning: vi.fn() } }))

import { useAvailability } from '@/hooks/dashboard/useAvailability'

const INVITE = { id: 'compte-du-salarie', user_id: 'compte-du-gerant', fiche_societe_id: 'fiche-de-la-societe' }
const TITULAIRE = { id: 'fiche-du-gerant', user_id: 'compte-du-gerant' }
const LIGNE_ECRITE = { data: [{ id: TITULAIRE.id }], error: null, status: 200 }
const REPLI = 'Enregistrement impossible.'
const RESEAU = 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.'

/** Rend le hook, l'interrupteur sur `depart`, et le bascule une fois. */
const basculer = async (artisan: Record<string, unknown> | null, depart = false) => {
  const rendu = renderHook(() => useAvailability(artisan, vi.fn()))
  if (depart) act(() => { rendu.result.current.setAutoAccept(true) })
  await act(async () => { await rendu.result.current.toggleAutoAccept() })
  return rendu
}

beforeEach(() => {
  m.ecrituresNavigateur = []
  m.reponseNavigateur.mockReset()
  m.authFetch.mockReset()
  m.toastError.mockReset()
})

afterEach(() => {
  document.documentElement.lang = ''
})

describe('« Validation automatique » d’un compte invité', () => {
  it('enregistrée par le serveur sur la fiche de la société ; l’interrupteur bascule ensuite', async () => {
    m.authFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) })

    const rendu = await basculer(INVITE)

    expect(m.authFetch).toHaveBeenCalledWith('/api/artisan-settings', 'jeton-de-test', expect.objectContaining({ method: 'POST', body: JSON.stringify({ auto_accept: true }) }))
    expect(rendu.result.current.autoAccept).toBe(true)
    expect(m.ecrituresNavigateur).toEqual([])
  })

  it('refusée par le serveur : l’interrupteur ne bouge pas, le motif s’affiche', async () => {
    m.authFetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'refus', code: 'aucun_droit_fiche' }) })

    const rendu = await basculer(INVITE)

    expect(rendu.result.current.autoAccept).toBe(false)
    expect(m.toastError).toHaveBeenCalledWith("Votre rôle dans l'entreprise ne permet pas de modifier la fiche de la société.")
    expect(m.ecrituresNavigateur).toEqual([])
  })

  it.each([
    ['fr', 'Enregistrement impossible.'],
    ['pt-PT', 'Não foi possível guardar.'],
  ])('serveur injoignable, écran %s : le message de repli, dans la langue de l’écran', async (langue, message) => {
    document.documentElement.lang = langue
    m.authFetch.mockRejectedValue(new TypeError('Failed to fetch'))

    const rendu = await basculer(INVITE)

    expect(rendu.result.current.autoAccept).toBe(false)
    expect(m.toastError).toHaveBeenCalledWith(message)
  })
})

describe('« Validation automatique » du gérant ou d’un artisan', () => {
  it('écrite depuis le navigateur sur sa fiche, sans passer par le serveur ; l’interrupteur bascule ensuite', async () => {
    m.reponseNavigateur.mockResolvedValue(LIGNE_ECRITE)

    const rendu = await basculer(TITULAIRE)

    expect(rendu.result.current.autoAccept).toBe(true)
    expect(m.ecrituresNavigateur).toEqual([{ table: 'profiles_artisan', valeur: { auto_accept: true }, filtre: { id: 'fiche-du-gerant' }, colonnes: 'id' }])
    expect(m.authFetch).not.toHaveBeenCalled()
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('désactivée de même : la valeur écrite est l’inverse de l’état affiché', async () => {
    m.reponseNavigateur.mockResolvedValue(LIGNE_ECRITE)

    const rendu = await basculer(TITULAIRE, true)

    expect(rendu.result.current.autoAccept).toBe(false)
    expect(m.ecrituresNavigateur).toMatchObject([{ valeur: { auto_accept: false } }])
    expect(m.toastError).not.toHaveBeenCalled()
  })

  it('l’interrupteur ne bascule qu’une fois l’écriture faite', async () => {
    let repondre!: (reponse: unknown) => void
    m.reponseNavigateur.mockReturnValue(new Promise((resoudre) => { repondre = resoudre }))
    const rendu = renderHook(() => useAvailability(TITULAIRE, vi.fn()))

    let bascule!: Promise<void>
    act(() => { bascule = rendu.result.current.toggleAutoAccept() })
    await act(async () => { await Promise.resolve() })
    expect(m.ecrituresNavigateur).toHaveLength(1)
    expect(rendu.result.current.autoAccept).toBe(false)

    await act(async () => { repondre(LIGNE_ECRITE); await bascule })
    expect(rendu.result.current.autoAccept).toBe(true)
  })

  it.each([
    ['refusée par la base (son texte n’est pas montré)', false, () => Promise.resolve({ data: null, error: { message: 'new row violates row-level security policy', code: '42501' }, status: 403 }), REPLI],
    ['filtrée par la RLS : ni erreur ni ligne', true, () => Promise.resolve({ data: [], error: null, status: 200 }), REPLI],
    ['réseau coupé (postgrest-js rend status 0 sans lever)', false, () => Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 }), RESEAU],
    ['session expirée (401)', true, () => Promise.resolve({ data: null, error: { message: 'JWT expired', code: 'PGRST303' }, status: 401 }), 'Session expirée. Reconnectez-vous.'],
    ['exception inattendue du client (garde défensive)', false, () => Promise.reject(new Error('verrou de session')), RESEAU],
  ])('%s : l’interrupteur reste où il était, l’échec se dit', async (_cas, depart, repondre, message) => {
    m.reponseNavigateur.mockImplementation(repondre)

    const rendu = await basculer(TITULAIRE, depart)

    expect(m.ecrituresNavigateur).toMatchObject([{ valeur: { auto_accept: !depart } }])
    expect(rendu.result.current.autoAccept).toBe(depart)
    expect(m.toastError).toHaveBeenCalledTimes(1)
    expect(m.toastError).toHaveBeenCalledWith(message)
  })

  it('écran en portugais : l’échec se dit en portugais', async () => {
    document.documentElement.lang = 'pt-PT'
    m.reponseNavigateur.mockResolvedValue({ data: [], error: null, status: 200 })

    const rendu = await basculer(TITULAIRE)

    expect(rendu.result.current.autoAccept).toBe(false)
    expect(m.toastError).toHaveBeenCalledWith('Não foi possível guardar.')
  })

  it('sans fiche chargée : rien à écrire, l’interrupteur ne bouge pas', async () => {
    const rendu = await basculer(null)

    expect(rendu.result.current.autoAccept).toBe(false)
    expect(m.ecrituresNavigateur).toEqual([])
    expect(m.authFetch).not.toHaveBeenCalled()
    expect(m.toastError).not.toHaveBeenCalled()
  })
})
