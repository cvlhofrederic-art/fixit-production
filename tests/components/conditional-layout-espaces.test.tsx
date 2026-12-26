// tests/components/conditional-layout-espaces.test.tsx
//
// ConditionalLayout : les espaces qui ont leur propre coquille (tableaux de bord, succursale AJ, espace Vitfix Signal)
// ne reçoivent ni l'en-tête ni le pied marketing, ni SiteProtection, ni le décalage pt-[68px] de l'en-tête.
// Plus bas (19/12/2026) : la landing de pub EN de Porto et le bouton WhatsApp flottant des pages SEO.

import React from 'react'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ chemin: '/' as string | null }))

vi.mock('next/navigation', () => ({ usePathname: () => h.chemin }))
vi.mock('@/components/common/Header', () => ({ default: () => <header data-testid="entete-marketing" /> }))
vi.mock('@/components/common/Footer', () => ({ default: () => <footer data-testid="pied-marketing" /> }))
vi.mock('@/components/common/SiteProtection', () => ({ default: () => <div data-testid="site-protection" /> }))
vi.mock('@/components/common/WhatsAppFloatingButton', () => ({ default: () => <div data-testid="whatsapp" /> }))

const { default: ConditionalLayout } = await import('@/components/common/ConditionalLayout')

function rendre(chemin: string) {
  h.chemin = chemin
  return render(<ConditionalLayout><p>contenu</p></ConditionalLayout>)
}

beforeEach(() => {
  h.chemin = '/'
})

describe('ConditionalLayout — espace Vitfix Signal', () => {
  it.each([
    '/fr/vitfixsignal/', '/fr/vitfixsignal', '/pt/vitfixsignal/',
    // Page de connexion professionnelle de l'espace (11/11/2026) : sans en-tête ni pied marketing.
    '/fr/vitfixsignal/connexion/', '/pt/vitfixsignal/connexion/',
  ])('%s : contenu seul, sans habillage marketing', (chemin) => {
    const { container } = rendre(chemin)
    expect(screen.getByText('contenu')).toBeInTheDocument()
    expect(screen.queryByTestId('entete-marketing')).toBeNull()
    expect(screen.queryByTestId('pied-marketing')).toBeNull()
    expect(screen.queryByTestId('site-protection')).toBeNull()
    expect(container.querySelector('.pt-\\[68px\\]')).toBeNull()
  })

  it('la succursale AJ garde le même traitement', () => {
    rendre('/fr/administrateur-judiciaire/')
    expect(screen.queryByTestId('entete-marketing')).toBeNull()
  })

  it('une page publique garde l’en-tête et le pied marketing (ex. /fr/a-propos/)', () => {
    rendre('/fr/a-propos/')
    expect(screen.getByTestId('entete-marketing')).toBeInTheDocument()
    expect(screen.getByTestId('pied-marketing')).toBeInTheDocument()
  })
})

// Espace de chaque cabinet (PR 2, lot 4) : connexion professionnelle et suivi du gestionnaire, sans habillage marketing,
// comme l'espace global. usePathname peut rendre l'adresse affichée (/<id>/suivi/) ou la page interne de la réécriture
// (/cabinet/<id>/suivi/) : les deux formes sont reconnues (à vérifier sur l'aperçu, plan § 8).
describe('ConditionalLayout — espace d’un cabinet', () => {
  it.each([
    '/cabinet-exemple/connexion/', '/cabinet-exemple/suivi/', '/cabinet-exemple/suivi',
    '/cabinet/cabinet-exemple/connexion/', '/cabinet/cabinet-exemple/suivi/',
  ])('%s : contenu seul, sans habillage marketing', (chemin) => {
    const { container } = rendre(chemin)
    expect(screen.getByText('contenu')).toBeInTheDocument()
    expect(screen.queryByTestId('entete-marketing')).toBeNull()
    expect(screen.queryByTestId('pied-marketing')).toBeNull()
    expect(screen.queryByTestId('site-protection')).toBeNull()
    expect(container.querySelector('.pt-\\[68px\\]')).toBeNull()
  })

  it.each(['/cabinet-exemple/invitation/', '/cabinet-exemple/confirmation-adresse/', '/blog/suivi/'])(
    '%s : habillage inchangé (pages publiques de la PR 1 et du lot 3)',
    (chemin) => {
      rendre(chemin)
      expect(screen.getByTestId('entete-marketing')).toBeInTheDocument()
    },
  )
})

// usePathname peut rendre le chemin avec ou sans barre finale (trailingSlash) : chaque chemin est testé sous ses deux formes.
const deuxFormes = (chemins: string[]): string[] => chemins.flatMap((c) => [c, c.replace(/\/$/, '')])

// Landing de pub EN /en/emergency-home-repair-porto/ : son propre en-tête remplace celui du site et son décalage ; le pied
// du site reste, avec ses liens légaux. Son ancienne entrée dans AUTH_BOOKING_PATH_PREFIXES, écrite avec sa langue, ne
// correspondait jamais : la page avait deux en-têtes (relevé le 19/12/2026).
describe('ConditionalLayout — landing de pub EN de Porto', () => {
  it.each(deuxFormes(['/en/emergency-home-repair-porto/']))('%s : sans l’en-tête du site ni son décalage, avec le pied', (chemin) => {
    const { container } = rendre(chemin)
    expect(screen.getByText('contenu')).toBeInTheDocument()
    expect(screen.queryByTestId('entete-marketing')).toBeNull()
    expect(container.querySelector('.pt-\\[68px\\]')).toBeNull()
    expect(screen.getByTestId('pied-marketing')).toBeInTheDocument()
    expect(screen.getByTestId('site-protection')).toBeInTheDocument()
  })

  it.each(deuxFormes([
    '/en/plumber-porto/', '/en/privacy/',
    // Même adresse dans une autre langue, et sous-chemin : la landing est reconnue par égalité exacte.
    '/fr/emergency-home-repair-porto/', '/en/emergency-home-repair-porto/x/',
  ]))('%s : en-tête, décalage et pied du site inchangés', (chemin) => {
    const { container } = rendre(chemin)
    expect(screen.getByTestId('entete-marketing')).toBeInTheDocument()
    expect(container.querySelector('.pt-\\[68px\\]')).not.toBeNull()
    expect(screen.getByTestId('pied-marketing')).toBeInTheDocument()
  })
})

// Bouton WhatsApp flottant des pages SEO (21ae560ef, 16/04/2026) : les préfixes à barre finale ('/servicos/', '/services/',
// '/ville/', '/pres-de-chez-moi/') étaient testés avec « p + '/' », donc avec « // » : aucune de leurs sous-pages
// (/pt/servicos/{metier}-{ville}/ et les pages FR équivalentes) n'avait le bouton.
describe('ConditionalLayout — bouton WhatsApp flottant des pages SEO', () => {
  it.each(deuxFormes([
    // PT : grille métier x ville et page d'un service de district
    '/pt/servicos/canalizador-porto/', '/pt/servicos/limpeza-de-telhados/',
    // FR
    '/fr/services/plombier-marseille/', '/fr/ville/marseille/',
    '/fr/pres-de-chez-moi/plombier/', '/fr/pres-de-chez-moi/plombier-marseille/',
  ]))('%s : bouton présent, avec l’en-tête et le pied', (chemin) => {
    rendre(chemin)
    expect(screen.getByTestId('whatsapp')).toBeInTheDocument()
    expect(screen.getByTestId('entete-marketing')).toBeInTheDocument()
    expect(screen.getByTestId('pied-marketing')).toBeInTheDocument()
  })

  it.each(deuxFormes(['/pt/servicos/', '/fr/services/', '/pt/perto-de-mim/canalizador/', '/fr/urgence/']))(
    '%s : bouton déjà présent, inchangé',
    (chemin) => {
      rendre(chemin)
      expect(screen.getByTestId('whatsapp')).toBeInTheDocument()
    },
  )

  it.each(deuxFormes([
    '/pt/pesquisar/', '/fr/recherche/', '/pt/blog/fuga-agua-como-agir/', '/pt/cidade/porto/', '/fr/a-propos/',
    '/en/plumber-porto/', '/en/emergency-home-repair-porto/',
    // Frontière de préfixe : '/servicos/' ne couvre pas '/servicos-x/', ni '/ville/' '/villes/'
    '/pt/servicos-x/', '/fr/villes/',
  ]))('%s : pas de bouton (hors des pages SEO retenues)', (chemin) => {
    rendre(chemin)
    expect(screen.queryByTestId('whatsapp')).toBeNull()
  })
})
