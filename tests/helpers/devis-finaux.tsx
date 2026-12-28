/**
 * Écran Devis du design final monté sur une page factice, avec les gestes de tests/helpers/gestes-de-liste.ts. Partagé par
 * devis-finaux.test.tsx et devis-finaux-cas-durs.test.tsx, qui posent chacun leurs simulations (vi.mock).
 */
import { vi } from 'vitest'
import { render } from '@testing-library/react'
import DevisFinal from '@/components/dashboard/final/devis/DevisFinal'
import { DEVIS, pageDesDevis, SOCIETE, type Doc } from './devis-envois'
import { toutOuvrir } from './ecran-final'
import { cliquer } from './gestes-de-liste'

export * from './gestes-de-liste'

type Props = Parameters<typeof DevisFinal>[0]
export interface Ouverture { documents?: unknown[]; fiche?: Doc; plus?: Partial<Props>; suivre?: boolean }

/** `suivre` : la page redonne à l'écran la liste que ses actions changent. */
export function ouvrir({ documents = DEVIS, fiche = SOCIETE, plus = {}, suivre = false }: Ouverture = {}) {
  const page = pageDesDevis('pro_societe', documents.filter(Boolean) as Doc[])
  const props = {
    artisan: fiche, documents, lectureDocuments: 'faite', relireDocuments: vi.fn(), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(),
    modifierDocuments: page.setSavedDocuments, ouvrirEditeur: page.openDevisForm, ...plus,
  } as unknown as Props
  // Comme la page : la liste arrive après une première lecture.
  const rendu = render(<DevisFinal {...props} lectureDocuments="en cours" />)
  rendu.rerender(<DevisFinal {...props} />)
  const montrer = (liste: unknown[]) => rendu.rerender(<DevisFinal {...props} documents={liste as Props['documents']} />)
  if (suivre) {
    const garder = page.setSavedDocuments.getMockImplementation()
    page.setSavedDocuments.mockImplementation((maj) => { garder?.(maj); montrer(page.liste) })
  }
  return { ...rendu, page, props, montrer }
}

/** Ouvre une fenêtre d'un devis de la liste. */
export function ouvrirSur(numero: string, bouton: string, ouverture?: Ouverture) {
  const rendu = ouvrir(ouverture)
  cliquer(numero, bouton)
  return rendu
}
