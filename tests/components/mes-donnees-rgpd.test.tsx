// tests/components/mes-donnees-rgpd.test.tsx
//
// Page « mes données » commune (components/legal/MesDonneesRgpd.tsx) à /fr/confidentialite/mes-donnees/,
// /pt/privacidade/meus-dados/ (variante fr) et /en/privacy/my-data/ (variante en). La variante EN garde les textes, le rôle
// et le mot de confirmation anglais de l'ancienne page EN, dont les huit clés rgpd.* ajoutées à locales/en.json ; la
// variante FR garde les siens, sauf le mot de confirmation de la page PT : ELIMINAR, celui que sa consigne demande
// d'écrire (26/11/2026 ; elle attendait SUPPRIMER, et le bouton restait grisé pour qui suivait la consigne).
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n/context'
import en from '@/locales/en.json'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import MesDonneesRgpd from '@/components/legal/MesDonneesRgpd'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jeton',
            user: {
              id: 'u1',
              email: 'ana@example.com',
              created_at: '2026-01-15T10:00:00Z',
              app_metadata: { role: 'particulier' },
              user_metadata: { full_name: 'Ana' },
            },
          },
        },
      }),
      signOut: async () => ({}),
    },
  },
}))

afterEach(() => {
  cleanup()
})

describe('MesDonneesRgpd', () => {
  it('locales/en.json : les huit clés rgpd.* ajoutées reprennent les textes que la page EN affichait', () => {
    expect(en.rgpd).toMatchObject({
      exportSuccess: 'Your data has been downloaded successfully.',
      exportError: 'Error exporting your data.',
      deleteError: 'Error deleting your account.',
      storedData: 'Stored data',
      accountType: 'Account type',
      dataCategories: 'We also store: your bookings, messages, artisan profile (if applicable), and billing data. Use the export below to get everything.',
      deleteConfirmPrompt: 'Type DELETE to confirm permanent deletion:',
      contactDpo: 'For any questions about your data, contact our DPO:',
    })
  })

  it('chaque clé lue par MesDonneesRgpd existe dans fr.json, pt.json et en.json (sinon la page affiche le repli français)', () => {
    const source = readFileSync(join(process.cwd(), 'components/legal/MesDonneesRgpd.tsx'), 'utf8')
    const cles = [...new Set([...source.matchAll(/[^A-Za-z]t\('([A-Za-z0-9_.]+)'/g)].map((m) => m[1]))]
    expect(cles.length).toBeGreaterThanOrEqual(20)
    const lire = (langue: Record<string, unknown>, cle: string) =>
      cle.split('.').reduce<unknown>((o, p) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[p] : undefined), langue)
    for (const [nom, langue] of Object.entries({ fr, pt, en })) {
      expect(cles.filter((cle) => typeof lire(langue, cle) !== 'string'), nom).toEqual([])
    }
  })

  it('variante EN : textes anglais (clés ajoutées à locales/en.json), rôle et mot de confirmation DELETE', async () => {
    render(
      <LanguageProvider initialLocale="en">
        <MesDonneesRgpd variante="en" />
      </LanguageProvider>,
    )
    expect(await screen.findByText('Stored data')).toBeTruthy()
    expect(screen.getByText('Account type')).toBeTruthy()
    expect(screen.getByText('Individual')).toBeTruthy()
    expect(screen.getByText('For any questions about your data, contact our DPO:')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }))
    expect(screen.getByText('Type DELETE to confirm permanent deletion:')).toBeTruthy()
    expect(screen.getByPlaceholderText('DELETE')).toBeTruthy()
    expect(screen.getByLabelText('Type DELETE to confirm')).toBeTruthy()
  })

  it('variante FR, page FR : textes, rôle et mot de confirmation SUPPRIMER', async () => {
    render(
      <LanguageProvider initialLocale="fr">
        <MesDonneesRgpd />
      </LanguageProvider>,
    )
    expect(await screen.findByText('Données stockées')).toBeTruthy()
    expect(screen.getByText('Particulier')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer mon compte' }))
    expect(screen.getByText('Tapez SUPPRIMER pour confirmer la suppression définitive :')).toBeTruthy()
    expect(screen.getByPlaceholderText('SUPPRIMER')).toBeTruthy()
    expect(screen.getByLabelText('Tapez SUPPRIMER pour confirmer')).toBeTruthy()
  })

  it('page PT (variante fr, langue pt) : la consigne dit ELIMINAR, et seul ELIMINAR active la confirmation', async () => {
    render(
      <LanguageProvider initialLocale="pt">
        <MesDonneesRgpd />
      </LanguageProvider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar a minha conta' }))
    expect(screen.getByText(pt.rgpd.deleteConfirmPrompt)).toBeTruthy()
    expect(pt.rgpd.deleteConfirmPrompt).toContain('ELIMINAR')
    const champ = screen.getByLabelText('Escreva ELIMINAR para confirmar')
    expect(screen.getByPlaceholderText('ELIMINAR')).toBe(champ)
    const confirmer = screen.getByRole('button', { name: 'Confirmar eliminação' })
    fireEvent.change(champ, { target: { value: 'SUPPRIMER' } })
    expect(confirmer).toBeDisabled()
    fireEvent.change(champ, { target: { value: 'ELIMINAR' } })
    expect(confirmer).toBeEnabled()
  })
})
