/**
 * Page client partagée des fiches (app/fr/artisan/[id]/page.tsx) : l'écran de chargement, rendu tel quel dans le HTML
 * servi (rendu serveur avec le chargement en cours), était toujours en français. Sous /pt/empresa/ et
 * /pt/profissional/ (lang="pt-PT"), un visiteur portugais lisait « Chargement du profil... » le temps que la fiche
 * arrive (HTML de la production relevé le 18/12/2026). Depuis #1033, le lien de réservation d'une société BTP
 * portugaise mène à /pt/empresa/. Le texte suit la langue de la route, comme l'écran « fiche introuvable » qui suit.
 *
 * La lecture de la fiche reste en attente : la page ne dépasse pas le chargement.
 */
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ArtisanProfilePage from '@/app/fr/artisan/[id]/page'

const etat = vi.hoisted(() => ({ locale: 'fr' }))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useParams: () => ({ slug: 'construcoes-ribeiro' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}))

vi.mock('@/lib/i18n/context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/i18n/context')>()),
  useLocale: () => etat.locale,
}))

vi.mock('@/lib/supabase', () => {
  const chaine = {
    select: () => chaine,
    eq: () => chaine,
    single: () => new Promise(() => {}),
  }
  return {
    supabase: {
      from: () => chaine,
      auth: { getSession: async () => ({ data: { session: null } }) },
    },
  }
})

describe('fiche publique : écran de chargement dans la langue de la route', () => {
  it('sous /pt (empresa, profissional) : en portugais, sans texte français', () => {
    etat.locale = 'pt'
    render(<ArtisanProfilePage />)
    expect(screen.getByText('A carregar o perfil...')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/Chargement/)
  })

  it('sous /fr/artisan : inchangé, en français', () => {
    etat.locale = 'fr'
    render(<ArtisanProfilePage />)
    expect(screen.getByText('Chargement du profil...')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/carregar/)
  })
})
