// tests/components/clients-section-btp-adresse.test.tsx
//
// Base clients d'une société BTP (`orgRole === 'pro_societe'`) : enregistrement d'une fiche (lib/base-clients.ts,
// `composerFicheSociete`). La fenêtre BTP ne montre que les champs détaillés de l'adresse (rue, étage, appartement, code
// postal, ville, pays) ; une fiche qui n'en a pas (client créé par un rendez-vous, ancienne fiche) garde son adresse
// sur une ligne, qui ne s'y voit pas.
// Défaut constaté le 09/12/2026 : au pays autre que la France, le pays seul était pris pour une adresse, et l'adresse
// sur une ligne devenait « Portugal » à l'enregistrement. Règle : le pays seul n'est pas une adresse ; l'adresse n'est
// recomposée que si rue, étage, appartement, code postal ou ville sont remplis. Seule exception : une fiche enregistrée
// avec des champs détaillés, tous vidés, perd l'adresse qui en avait été composée.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import type { Artisan } from '@/lib/types'

vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'fr' }),
  useLocale: () => 'fr',
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import ClientsSection from '@/components/dashboard/ClientsSection'

const ARTISAN = { id: 'art-btp-braga' } as unknown as Artisan
const CLE_CLIENTS_MANUELS = `fixit_manual_clients_${ARTISAN.id}`
const ADRESSE_SUR_UNE_LIGNE = 'Rua das Flores 12, 4700-123 Braga'
/** Fiche sans champs détaillés : l'adresse tient sur une ligne. */
const FICHE = { id: 'cli-braga', name: 'Construções Silva, Lda', type: 'societe', mainAddress: ADRESSE_SUR_UNE_LIGNE }

/** Monte la base clients BTP sur ces fiches saisies à la main, jusqu'à la fin du chargement. */
async function monter(fiches: Record<string, unknown>[]) {
  localStorage.setItem(CLE_CLIENTS_MANUELS, JSON.stringify(fiches))
  render(<ClientsSection artisan={ARTISAN} bookings={[]} services={[]} onNewRdv={vi.fn()} onNewDevis={vi.fn()} orgRole="pro_societe" />)
  await waitFor(() => expect(screen.queryByText('proDash.clients.chargement')).toBeNull())
}

const fenetre = (titre: string) => screen.getByText(titre).closest('.v5-modal') as HTMLElement

/** Ouvre la fenêtre « Modifier » de la seule fiche de la base. */
async function ouvrirFiche(fiche: Record<string, unknown>) {
  await monter([fiche])
  fireEvent.click(screen.getByRole('button', { name: 'proDash.motifs.modifier' }))
  return fenetre('proDash.clients.modifierClient')
}

/** Saisit dans le champ de la fenêtre reconnu à son texte d'exemple. */
const saisir = (f: HTMLElement, exemple: string, valeur: string) =>
  fireEvent.change(within(f).getByPlaceholderText(exemple), { target: { value: valeur } })

/** Enregistre par le bouton de la fenêtre, qui se referme, et rend la première fiche de la base. */
function enregistrer(f: HTMLElement, bouton = 'proDash.motifs.modifier') {
  fireEvent.click(within(f).getByRole('button', { name: bouton }))
  expect(f).not.toBeInTheDocument()
  return JSON.parse(localStorage.getItem(CLE_CLIENTS_MANUELS) || '[]')[0]
}

beforeEach(() => {
  localStorage.clear()
  // Aucun client côté serveur : la liste ne montre que les fiches saisies à la main.
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ clients: [] }) })))
})

describe('base clients BTP : le pays seul ne remplace plus l’adresse sur une ligne', () => {
  it('fiche au Portugal sans champs détaillés : l’adresse reste après l’enregistrement', async () => {
    const f = await ouvrirFiche({ ...FICHE, country: 'Portugal' })
    expect(enregistrer(f)).toMatchObject({ mainAddress: ADRESSE_SUR_UNE_LIGNE, country: 'Portugal' })
  })

  it('ancienne fiche sans pays, « Portugal » choisi dans la fenêtre : l’adresse reste', async () => {
    const f = await ouvrirFiche(FICHE)
    fireEvent.change(within(f).getByDisplayValue('France'), { target: { value: 'Portugal' } })
    expect(enregistrer(f)).toMatchObject({ mainAddress: ADRESSE_SUR_UNE_LIGNE, country: 'Portugal' })
  })

  it('fiche neuve avec le pays seul : aucune adresse, le pays reste dans son champ', async () => {
    await monter([])
    fireEvent.click(screen.getByRole('button', { name: 'proDash.clients.nouveau' }))
    const f = fenetre('proDash.clients.nouveauClient')
    saisir(f, 'Dupont', 'Silva')
    fireEvent.change(within(f).getByDisplayValue('France'), { target: { value: 'Portugal' } })
    expect(enregistrer(f, 'proDash.clients.creerClient')).toMatchObject({ mainAddress: '', country: 'Portugal' })
  })

  it('champs détaillés remplis : l’adresse est recomposée, pays compris', async () => {
    const f = await ouvrirFiche({ ...FICHE, country: 'Portugal' })
    saisir(f, '14 rue Colbert', 'Rua de Santa Margarida 5')
    saisir(f, 'Code postal', '4710-306')
    saisir(f, 'Ville', 'Braga')
    expect(enregistrer(f).mainAddress).toBe('Rua de Santa Margarida 5, 4710-306 Braga, Portugal')
  })

  it('fiche détaillée dont tous les champs détaillés sont vidés : l’adresse composée est vidée aussi', async () => {
    const f = await ouvrirFiche({
      ...FICHE, street: 'Rua de Santa Margarida 5', postalCode: '4710-306', city: 'Braga', country: 'Portugal',
      mainAddress: 'Rua de Santa Margarida 5, 4710-306 Braga, Portugal',
    })
    for (const exemple of ['14 rue Colbert', 'Code postal', 'Ville']) saisir(f, exemple, '')
    expect(enregistrer(f).mainAddress).toBe('')
  })

  it.each([
    ['street', '14 rue Colbert'], ['floor', 'Étage (ex: 3)'], ['apartmentNumber', 'N° appartement (ex: 12)'], ['postalCode', 'Code postal'], ['city', 'Ville'],
  ])('un seul champ détaillé (%s) suffit : vidé, il emporte l’adresse composée', async (champ, exemple) => {
    const f = await ouvrirFiche({ ...FICHE, [champ]: '5' })
    saisir(f, exemple, '')
    expect(enregistrer(f).mainAddress).toBe('')
  })
})
