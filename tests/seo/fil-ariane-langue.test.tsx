// tests/seo/fil-ariane-langue.test.tsx
//
// Nom du fil d'Ariane lu par les lecteurs d'écran, dans la langue de la page. 26 pages et gabarits français ou portugais
// l'annonçaient en anglais (« Breadcrumb »). Les pages anglaises gardent « Breadcrumb » ; les pages investisseurs
// (components/investor/InvestorPageTemplate.tsx) sont couvertes par porto-interface-langue.test.tsx.

import React from 'react'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import HtmlSitemap from '@/components/seo/HtmlSitemap'

describe("nom du fil d'Ariane dans la langue de la page", () => {
  it.each([
    ['app/fr', ['Breadcrumb', 'Trilho de navegação']],
    ['app/pt', ['Breadcrumb', "Fil d'Ariane"]],
    ['components/seo', ['Breadcrumb']],
  ])('%s : aucun nom dans une autre langue (%j)', (dossier, noms) => {
    const fichiers = readdirSync(join(process.cwd(), dossier), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'))
    expect(fichiers.length).toBeGreaterThan(0)
    const fautifs = fichiers.filter((f) => {
      const source = readFileSync(join(process.cwd(), dossier, f), 'utf8')
      return noms.some((nom) => source.includes(`aria-label="${nom}"`))
    })
    expect(fautifs).toEqual([])
  })

  it.each([
    ['fr', "Fil d'Ariane"],
    ['pt', 'Trilho de navegação'],
  ] as const)('plan du site %s : « %s »', (locale, nom) => {
    render(
      <HtmlSitemap
        locale={locale} title="" intro="" breadcrumbHomeLabel="" breadcrumbCurrentLabel="" homeHref={`/${locale}/`} xmlSitemapNote=""
        mainPagesTitle="" mainPages={[]} servicesByCityTitle="" servicesByCityCountSuffix="" servicesByCity={[]}
        servicesByCityComboPrefix="" servicesByCityRoot="" servicesByCityNearMeRoot="" defaultOpenServiceSlug=""
        citiesTitle="" cities={[]} cityRoot="" blogTitle="" blogArticles={[]} blogRoot=""
      />,
    )
    expect(screen.getByRole('navigation', { name: nom })).toBeTruthy()
  })
})
