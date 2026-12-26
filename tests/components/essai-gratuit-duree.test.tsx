// tests/components/essai-gratuit-duree.test.tsx
//
// Essai gratuit : 30 jours partout, comme sur l'inscription pro depuis le 21/04/2026 (4ac820d49). L'accueil annonçait
// encore 14 jours, et les paramètres du syndic un décompte fixe (« 30 jours restants ») qui ne baissait jamais.

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/',
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
}))
vi.stubGlobal('IntersectionObserver', class {
  observe() { /* rendu de test : aucune intersection */ }
  unobserve() { /* idem */ }
  disconnect() { /* idem */ }
})

import HomePage from '@/app/(commun)/page'
import ModDefinicoes from '@/components/syndic-dashboard/v54/modules/ModDefinicoes'
import { LanguageProvider } from '@/lib/i18n/context'
import { V54LocaleProvider } from '@/lib/syndic/v54/i18n'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'

afterEach(cleanup)

/** Nombres de jours écrits dans un texte : « 30 jours d'essai gratuit », « 30 dias restantes ». */
const joursEcrits = (texte: string | null): number[] =>
  [...(texte ?? '').matchAll(/(\d+)\s*(?:jours?|dias?)\b/gi)].map((trouve) => Number(trouve[1]))

describe('durée de l’essai gratuit', () => {
  it.each([['fr', fr.register], ['pt', pt.register]] as const)('accueil %s : la même que sur l’inscription pro', (locale, inscription) => {
    const [duree] = joursEcrits(inscription.trialDays)
    expect(joursEcrits(`${inscription.pageSubtitle} ${inscription.trialIncluded}`)).toEqual([duree, duree])

    const { container } = render(
      <LanguageProvider initialLocale={locale}>
        <HomePage />
      </LanguageProvider>,
    )
    // La phrase des tarifs et le bouton de l'offre Pro, seuls nombres de jours de la page.
    expect(joursEcrits(container.textContent)).toEqual([duree, duree])
  })

  it.each([['pt-PT', 'Acesso completo'], ['fr-FR', 'Accès complet']] as const)('paramètres du syndic (%s) : l’accès, sans décompte', (locale, acces) => {
    const { container, getByText } = render(
      <V54LocaleProvider locale={locale}>
        <ModDefinicoes />
      </V54LocaleProvider>,
    )
    expect(getByText(acces)).toBeTruthy()
    expect(joursEcrits(container.textContent)).toEqual([])
  })
})
