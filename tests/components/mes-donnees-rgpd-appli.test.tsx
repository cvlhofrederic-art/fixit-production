// tests/components/mes-donnees-rgpd-appli.test.tsx
//
// Page « mes données » (components/legal/MesDonneesRgpd.tsx) ouverte dans l'appli Vitfix Pro par le lien « Supprimer mon
// compte » des réglages. L'appli n'enregistre pas un fichier produit dans la page (Capacitor n'a aucun gestionnaire de
// téléchargement) : l'export y annonçait pourtant « Vos données ont été téléchargées avec succès » (26/12/2026). Elle
// renvoie maintenant vers vitfix.io ; sur le site, l'export ne change pas.
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageProvider } from '@/lib/i18n/context'
import { translateUrl } from '@/lib/i18n/url-translator'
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
              id: 'u1', email: 'ana@exemple.test', created_at: '2026-01-15T10:00:00Z',
              app_metadata: { role: 'pro_societe' }, user_metadata: { full_name: 'Ana' },
            },
          },
        },
      }),
    },
  },
}))

type FenetreTest = Window & { Capacitor?: { isNativePlatform: () => boolean } }

const afficher = (langue: 'fr' | 'pt' | 'en' | 'es' | 'nl') => render(
  <LanguageProvider initialLocale={langue}>
    <MesDonneesRgpd variante={langue === 'fr' || langue === 'pt' ? 'fr' : 'en'} />
  </LanguageProvider>,
)

afterEach(() => {
  cleanup()
  delete (window as FenetreTest).Capacitor
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('MesDonneesRgpd — export des données', () => {
  // ES et NL : ces langues reprennent l'anglais (lib/i18n/dictionnaires.ts).
  it.each([['fr', fr], ['pt', pt], ['en', en], ['es', en], ['nl', en]] as const)(
    'dans l’appli, %s : la page renvoie vers vitfix.io, sans bouton qui annoncerait un téléchargement', async (langue, { rgpd }) => {
      (window as FenetreTest).Capacitor = { isNativePlatform: () => true }
      afficher(langue)
      expect(await screen.findByText(rgpd.exportInApp)).toBeTruthy()
      expect(screen.queryByRole('button', { name: rgpd.exportButton })).toBeNull()
      expect(screen.getByRole('button', { name: rgpd.deleteButton })).toBeEnabled()
    })

  // Aucun menu du site ne nomme cette page : la phrase donne son adresse, sans signe collé derrière.
  it.each([['fr', fr], ['pt', pt], ['en', en]] as const)('%s : la phrase donne l’adresse de cette page dans sa langue', (langue, { rgpd }) => {
    expect(rgpd.exportInApp).toContain(` vitfix.io${translateUrl('/fr/confidentialite/mes-donnees', langue)} `)
  })

  it('sur le site : le fichier est remis au navigateur, puis le succès est annoncé', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:exemple')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const remis: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { remis.push(this.download) })
    afficher('fr')
    fireEvent.click(await screen.findByRole('button', { name: fr.rgpd.exportButton }))
    expect(await screen.findByText(fr.rgpd.exportSuccess)).toBeTruthy()
    expect(remis).toEqual([expect.stringMatching(/^vitfix-export-\d+\.json$/)])
    expect(screen.queryByText(fr.rgpd.exportInApp)).toBeNull()
  })
})
