// tests/pro-dashboard/chargement-langue.test.tsx
//
// Écran de chargement du tableau de bord pro (app/(commun)/pro/dashboard/loading.tsx, repris tel quel par
// app/(commun)/artisan/dashboard/loading.tsx) : jusqu'au 18/12/2026, « Chargement du tableau de bord… » s'affichait en
// français sur /pt/pro/dashboard. Il suit désormais la langue de la page (LanguageProvider du layout commun).
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LanguageProvider } from '@/lib/i18n/context'
import ChargementPro from '@/app/(commun)/pro/dashboard/loading'
import ChargementArtisan from '@/app/(commun)/artisan/dashboard/loading'

describe('Écran de chargement du tableau de bord pro', () => {
  it.each([
    ['fr', 'Chargement du tableau de bord…'],
    ['pt', 'A carregar o painel de controlo…'],
  ] as const)('%s : dans la langue de la page, pour la société BTP comme pour l’artisan', (langue, texte) => {
    for (const Chargement of [ChargementPro, ChargementArtisan]) {
      const { unmount } = render(<LanguageProvider initialLocale={langue}><Chargement /></LanguageProvider>)
      expect(screen.getByText(texte)).toBeInTheDocument()
      unmount()
    }
  })
})
