/**
 * Tableau de bord pro (artisan et société BTP `pro_societe`) : réglages « Mon profil » d'un professionnel sans
 * téléphone (hooks/dashboard/useSettings.ts, partagé par tous les rôles du tableau de bord).
 *
 * Défaut corrigé le 15/11/2026 : initSettingsForm préremplissait le champ téléphone avec un vrai numéro quand
 * profiles_artisan.phone était vide, et saveSettings l'envoyait à POST /api/artisan-settings dès le premier
 * enregistrement de n'importe quel réglage (réponse automatique, bio…) : le numéro finissait sur les devis, les
 * factures et la fiche publique du professionnel. Contrat vérifié ici :
 * - profil sans téléphone (null, absent ou vide) → champ vide, et l'enregistrement n'envoie aucun numéro ;
 * - profil avec téléphone → son numéro est repris dans le champ, et l'enregistrement n'y touche pas.
 * Seuls les champs changés partent, pour l'artisan aussi depuis le 23/12/2026 (reglages-societe-champs-modifies.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  authFetch: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: mocks.getSession } } }))
vi.mock('@/lib/api-client', () => ({ authFetch: mocks.authFetch }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }))

import { useSettings } from '@/hooks/dashboard/useSettings'

type Profil = Record<string, unknown>

const t = (cle: string) => cle

/** Monte le hook, initialise le formulaire avec `profil`, change la présentation, enregistre, puis rend le corps envoyé. */
async function initialiserPuisEnregistrer(profil: Profil) {
  const setArtisan = vi.fn()
  const { result } = renderHook(() => useSettings(profil, setArtisan, false, t))
  act(() => { result.current.initSettingsForm(profil, 'contact@example.com') })
  const champTelephone = result.current.settingsForm.phone
  act(() => { result.current.setSettingsForm({ ...result.current.settingsForm, bio: 'Plomberie' }) })
  await act(async () => { await result.current.saveSettings() })

  const appelsReglages = mocks.authFetch.mock.calls.filter(([url]) => url === '/api/artisan-settings')
  expect(appelsReglages).toHaveLength(1)
  const [, jeton, options] = appelsReglages[0] as [string, string, { method: string; body: string }]
  expect(jeton).toBe('jeton-de-test')
  expect(options.method).toBe('POST')
  return { champTelephone, corps: JSON.parse(options.body) as Record<string, unknown>, setArtisan }
}

beforeEach(() => {
  mocks.getSession.mockReset()
  mocks.authFetch.mockReset()
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: 'jeton-de-test' } } })
  mocks.authFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
})

describe('useSettings : téléphone d’un professionnel sans numéro', () => {
  const profilBase: Profil = {
    id: 'profil-de-test',
    company_name: 'Entreprise Exemple',
    email: 'contact@example.com',
    bio: 'Plomberie et chauffage',
    auto_reply_message: 'Je vous rappelle dans la journée.',
  }

  it.each([
    ['null', { ...profilBase, phone: null }],
    ['absent', { ...profilBase }],
    ['vide', { ...profilBase, phone: '' }],
    ['renseigné', { ...profilBase, phone: '01 02 03 04 05' }],
  ])('téléphone %s : le champ montre celui du profil, et l’enregistrement n’en envoie aucun', async (_cas, profil) => {
    const { champTelephone, corps, setArtisan } = await initialiserPuisEnregistrer(profil)

    expect(champTelephone).toBe((profil as Profil).phone ?? '')
    expect(corps).toEqual({ bio: 'Plomberie' })
    expect(setArtisan).toHaveBeenCalledWith({ ...profil, bio: 'Plomberie' })
  })
})
