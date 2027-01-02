/**
 * « Mon profil » : hooks/dashboard/useSettings.ts, commun à la société BTP (`pro_societe`) et à l'artisan.
 *
 * Défaut corrigé (constat inscription-profil-5 de l'audit du 11/11/2026) : le formulaire, chargé une seule fois à
 * l'ouverture du tableau de bord, renvoyait à chaque « Enregistrer » ses 18 champs. Il réécrivait ainsi :
 * - l'e-mail des devis et factures par l'e-mail de connexion, que le champ affichait à chaque session à la place de
 *   celui de la fiche ;
 * - l'assureur, le numéro de contrat et la couverture enregistrés entre-temps (dépôt d'une attestation dans
 *   Conformité), par les valeurs vides du chargement.
 * Contrat vérifié ici : pour une société BTP, française ou inscrite au Portugal (fiche en portugais, mêmes règles depuis
 * le 22/11/2026), le champ e-mail montre celui de la fiche, et seuls les champs que la société a changés depuis le
 * chargement (ou depuis son dernier enregistrement) partent vers POST /api/artisan-settings. L'artisan suit la même règle
 * depuis le 23/12/2026 : ses 18 champs remettaient la présentation, le nom ou le rayon que Fixy venait de changer.
 * Pour tous les comptes, le champ e-mail part de celui de la fiche depuis #713 (celui de connexion seulement si la fiche
 * n'en a pas : tests/pro-dashboard/reglages-email-profil.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  authFetch: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: mocks.getSession } } }))
vi.mock('@/lib/api-client', () => ({ authFetch: mocks.authFetch }))
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, warning: vi.fn(), error: mocks.toastError } }))

import { useSettings } from '@/hooks/dashboard/useSettings'

type Profil = Record<string, unknown>

const FICHE_SOCIETE: Profil = {
  id: 'fiche-de-test',
  language: 'fr',
  company_name: 'Bâtiment Exemple',
  email: 'contact@example.com',
  phone: '01 02 03 04 05',
  bio: 'Gros œuvre et rénovation',
  rcs_number: 'RCS Exempleville 000 000 000',
  insurance_name: '',
  insurance_number: '',
}

const t = (cle: string) => cle

function monter(profil: Profil) {
  const setArtisan = vi.fn()
  const rendu = renderHook(() => useSettings(profil, setArtisan, false, t))
  act(() => { rendu.result.current.initSettingsForm(profil, 'connexion@example.com') })
  return { ...rendu, setArtisan }
}

function modifier(rendu: ReturnType<typeof monter>, champs: Record<string, unknown>) {
  act(() => { rendu.result.current.setSettingsForm({ ...rendu.result.current.settingsForm, ...champs }) })
}

async function enregistrer(rendu: ReturnType<typeof monter>) {
  await act(async () => { await rendu.result.current.saveSettings() })
}

/** Corps JSON des appels à /api/artisan-settings, dans l'ordre. */
function corpsEnvoyes(): Array<Record<string, unknown>> {
  return mocks.authFetch.mock.calls
    .filter(([url]) => url === '/api/artisan-settings')
    .map(([, , options]) => JSON.parse((options as { body: string }).body) as Record<string, unknown>)
}

beforeEach(() => {
  mocks.getSession.mockReset().mockResolvedValue({ data: { session: { access_token: 'jeton-de-test' } } })
  mocks.authFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

describe('Mon profil, société BTP ou artisan : seuls les champs changés sont enregistrés', () => {
  it('le champ e-mail montre celui de la fiche (devis et factures), pas celui de connexion', () => {
    const rendu = monter(FICHE_SOCIETE)
    expect(rendu.result.current.settingsForm.email).toBe('contact@example.com')
  })

  it('un enregistrement fait pour autre chose ne renvoie ni l’e-mail, ni le téléphone, ni l’assurance', async () => {
    const rendu = monter(FICHE_SOCIETE)
    modifier(rendu, { tva_intra: 'FR00 000000000' })
    await enregistrer(rendu)

    expect(corpsEnvoyes()).toEqual([{ tva_intra: 'FR00 000000000' }])
    // L'état du tableau de bord ne reçoit que ce qui a été enregistré
    expect(rendu.setArtisan).toHaveBeenCalledWith({ ...FICHE_SOCIETE, tva_intra: 'FR00 000000000' })
  })

  it('assurance enregistrée par un dépôt d’attestation pendant la session : « Enregistrer » ne l’efface pas', async () => {
    const rendu = monter(FICHE_SOCIETE)
    // Le dépôt écrit assureur et contrat dans la fiche (côté serveur) ; le formulaire, lui, garde ses champs vides.
    modifier(rendu, { bio: 'Gros œuvre, rénovation et extensions' })
    await enregistrer(rendu)

    const [corps] = corpsEnvoyes()
    expect(corps).toEqual({ bio: 'Gros œuvre, rénovation et extensions' })
    expect(Object.keys(corps).filter((cle) => cle.startsWith('insurance_'))).toEqual([])
  })

  it('présentation, nom et rayon changés par Fixy pendant la session : « Enregistrer » ne les remet pas', async () => {
    const rendu = monter({ ...FICHE_SOCIETE, zone_radius_km: 20 })
    // Fixy écrit dans la fiche (côté serveur) ; le formulaire, lui, garde les valeurs du chargement.
    modifier(rendu, { phone: '09 08 07 06 05' })
    await enregistrer(rendu)

    expect(corpsEnvoyes()).toEqual([{ phone: '09 08 07 06 05' }])
  })

  // Relevé du 23/12/2026 : le formulaire en restait au chargement. Il montrait encore la présentation d'avant, et la
  // remettre après Fixy n'envoyait rien (« Profil mis à jour »).
  it('fiche relue après Fixy : ses changements s’affichent, la saisie en cours reste', async () => {
    const rendu = monter({ ...FICHE_SOCIETE, email: null, zone_radius_km: 20 })
    modifier(rendu, { phone: '09 08 07 06 05' })
    act(() => { rendu.result.current.initSettingsForm({ ...FICHE_SOCIETE, email: null, zone_radius_km: 50, bio: 'Peinture' }, '') })
    expect(rendu.result.current.settingsForm).toMatchObject({
      bio: 'Peinture', zone_radius_km: 50, phone: '09 08 07 06 05', email: 'connexion@example.com',
    })

    modifier(rendu, { bio: 'Gros œuvre et rénovation' })
    await enregistrer(rendu)
    expect(corpsEnvoyes()).toEqual([{ bio: 'Gros œuvre et rénovation', phone: '09 08 07 06 05', email: 'connexion@example.com' }])
  })

  it('un champ enregistré n’est pas renvoyé au clic suivant ; sans changement, aucun envoi et le profil est dit à jour', async () => {
    const rendu = monter(FICHE_SOCIETE)
    modifier(rendu, { insurance_name: 'Assureur Exemple' })
    await enregistrer(rendu)
    await enregistrer(rendu)

    expect(corpsEnvoyes()).toEqual([{ insurance_name: 'Assureur Exemple' }])
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(2)
  })

  it('fiche sans e-mail : l’e-mail de connexion affiché est enregistré au premier clic, comme avant', async () => {
    const rendu = monter({ ...FICHE_SOCIETE, email: null })
    expect(rendu.result.current.settingsForm.email).toBe('connexion@example.com')
    modifier(rendu, { ape_code: '4399C' })
    await enregistrer(rendu)

    expect(corpsEnvoyes()).toEqual([{ email: 'connexion@example.com', ape_code: '4399C' }])
  })

  // Une fiche dont la langue n'est pas posée est celle d'une société française : seul le portugais en sort
  it.each([
    ['nulle', { ...FICHE_SOCIETE, language: null }],
    ['absente', Object.fromEntries(Object.entries(FICHE_SOCIETE).filter(([cle]) => cle !== 'language'))],
  ])('fiche sans langue posée (langue %s) : e-mail de la fiche, et seuls les champs changés partent', async (_cas, fiche) => {
    const rendu = monter(fiche)
    expect(rendu.result.current.settingsForm.email).toBe('contact@example.com')
    modifier(rendu, { tva_intra: 'FR00 000000000' })
    await enregistrer(rendu)

    expect(corpsEnvoyes()).toEqual([{ tva_intra: 'FR00 000000000' }])
  })
})

// Compte invité dans une société BTP (26/11/2026) : `artisan.id` est son compte, `fiche_societe_id` la fiche de la
// société, que /api/artisan-settings modifie désormais pour lui (lib/btp/fiche-societe.ts).
describe('Mon profil d’un compte invité : la fiche de la société n’est jamais écrasée', () => {
  const INVITE: Profil = { ...FICHE_SOCIETE, id: 'compte-du-salarie', user_id: 'compte-du-gerant', fiche_societe_id: 'fiche-de-test' }

  it.each([
    ['compte invité', INVITE],
    ['artisan', FICHE_SOCIETE],
  ])('formulaire jamais chargé depuis la fiche (%s) : rien n’est envoyé (les 18 champs vides l’auraient effacée)', async (_cas, fiche) => {
    const setArtisan = vi.fn()
    const rendu = renderHook(() => useSettings(fiche, setArtisan, false, t))
    await act(async () => { await rendu.result.current.saveSettings() })

    expect(corpsEnvoyes()).toEqual([])
    expect(mocks.toastError.mock.calls).toEqual([['proDash.alerts.cantSave']])
    expect(setArtisan).not.toHaveBeenCalled()
  })

  it('chargé depuis la fiche, sans adresse de connexion : seul le champ changé part, jamais l’e-mail du salarié', async () => {
    const setArtisan = vi.fn()
    const rendu = renderHook(() => useSettings({ ...INVITE, email: null }, setArtisan, false, t))
    act(() => { rendu.result.current.initSettingsForm({ ...INVITE, email: null }, '') })
    act(() => { rendu.result.current.setSettingsForm({ ...rendu.result.current.settingsForm, phone: '09 08 07 06 05' }) })
    await act(async () => { await rendu.result.current.saveSettings() })

    expect(corpsEnvoyes()).toEqual([{ phone: '09 08 07 06 05' }])
  })
})

describe('Mon profil d’une société inscrite au Portugal (fiche en portugais) : mêmes règles que la société française', () => {
  const FICHE_PT: Profil = { ...FICHE_SOCIETE, language: 'pt', company_name: 'Construções Exemplo, Lda', email: 'geral@example.com' }

  it('le champ e-mail montre celui de la fiche, pas celui de connexion', () => {
    expect(monter(FICHE_PT).result.current.settingsForm.email).toBe('geral@example.com')
  })

  // Deux clics sur « Enregistrer ». Avant : les 18 champs partaient à chaque clic, l'e-mail et l'assurance du
  // chargement compris.
  it.each<[string, Profil, Profil, Profil]>([
    ['un champ changé part seul, et une seule fois', FICHE_PT, { tva_intra: 'PT000000000' }, { tva_intra: 'PT000000000' }],
    ['fiche sans e-mail : celui de connexion part avec le champ changé, au premier clic seulement',
      { ...FICHE_PT, email: null }, { ape_code: '00000' }, { email: 'connexion@example.com', ape_code: '00000' }],
  ])('%s', async (_cas, fiche, changement, envoi) => {
    const rendu = monter(fiche)
    modifier(rendu, changement)
    await enregistrer(rendu)
    await enregistrer(rendu)

    expect(corpsEnvoyes()).toEqual([envoi])
    expect(rendu.setArtisan).toHaveBeenCalledWith({ ...fiche, ...envoi })
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(2)
  })
})
