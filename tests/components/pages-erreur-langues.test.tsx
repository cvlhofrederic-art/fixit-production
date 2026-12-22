// tests/components/pages-erreur-langues.test.tsx
//
// Page 404 (components/common/PageIntrouvable.tsx) et page d'erreur (components/common/ErreurApplication.tsx) dans la
// langue du visiteur. En néerlandais et en espagnol, elles s'affichaient en anglais, et les liens de la 404 menaient à
// l'accueil anglais. Langue inconnue : l'anglais (tests/seo/layouts-racine-statiques.test.tsx).

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ErreurApplication from '@/components/common/ErreurApplication'
import PageIntrouvable from '@/components/common/PageIntrouvable'
import { SUPPORTED_LOCALES, type Locale } from '@/lib/i18n/config'

vi.mock('@/lib/chunk-reload', () => ({ attemptChunkReload: () => false }))
// next.config.ts déclare trailingSlash: true ; next/link lit cette variable, injectée au build.
vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')

/** Titre de chaque page, par langue. */
const TITRES: Record<Locale, { introuvable: string; erreur: string }> = {
  fr: { introuvable: 'Page non trouvée', erreur: 'Une erreur est survenue' },
  pt: { introuvable: 'Página não encontrada', erreur: 'Ocorreu um erro' },
  en: { introuvable: 'Page not found', erreur: 'An error occurred' },
  nl: { introuvable: 'Pagina niet gevonden', erreur: 'Er is een fout opgetreden' },
  es: { introuvable: 'Página no encontrada', erreur: 'Se ha producido un error' },
}

/** Titre, tous les textes et liens d'une des deux pages (la page d'erreur lit la langue dans le cookie du middleware). */
function lirePage(page: 'introuvable' | 'erreur', locale: Locale) {
  document.cookie = `locale=${locale}; path=/`
  const { container, unmount } = render(
    page === 'introuvable' ? <PageIntrouvable locale={locale} /> : <ErreurApplication error={new Error('essai')} reset={() => undefined} />,
  )
  const titre = screen.getByRole('heading', { level: 1 }).textContent
  const textes = Array.from(container.querySelectorAll('h1, p, a, button'), (e) => e.textContent ?? '')
  const liens = Array.from(container.querySelectorAll('a'), (a) => a.getAttribute('href') ?? '')
  unmount()
  return { titre, textes, liens }
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  document.cookie = 'locale=; path=/; max-age=0'
  vi.restoreAllMocks()
})

describe('pages 404 et d’erreur dans la langue du visiteur', () => {
  it.each(SUPPORTED_LOCALES)('%s : titres, et liens de la 404 dans la section de la langue', (locale) => {
    const introuvable = lirePage('introuvable', locale)
    expect({ introuvable: introuvable.titre, erreur: lirePage('erreur', locale).titre }).toEqual(TITRES[locale])
    expect(introuvable.liens).toHaveLength(2)
    expect(introuvable.liens.filter((href) => !href.startsWith(`/${locale}/`))).toEqual([])
  })

  it.each((['nl', 'es'] as const).flatMap((locale) => (['introuvable', 'erreur'] as const).map((page) => [locale, page] as const)))(
    '%s, page « %s » : aucun texte resté en anglais',
    (locale, page) => {
      const anglais = lirePage(page, 'en').textes
      expect(anglais).toHaveLength(4)
      expect(lirePage(page, locale).textes.filter((texte) => anglais.includes(texte))).toEqual([])
    },
  )
})
