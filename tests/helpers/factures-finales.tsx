/**
 * Écran Factures du design final monté sur une page factice, avec les gestes de tests/helpers/gestes-de-liste.ts. Partagé par
 * factures-finales.test.tsx et factures-finales-cas-durs.test.tsx, qui posent chacun leurs simulations (vi.mock).
 */
import { vi } from 'vitest'
import { render } from '@testing-library/react'
import FacturesFinal from '@/components/dashboard/final/factures/FacturesFinal'
import { toutOuvrir } from './ecran-final'
import { DOCUMENTS, pageFactice, SOCIETE, type Doc } from './factures-envois'

export type Props = Parameters<typeof FacturesFinal>[0]
export interface Ouverture { documents?: unknown[]; fiche?: Doc; plus?: Partial<Props>; suivre?: boolean }

/** `suivre` : la page redonne à l'écran la liste que ses actions changent. */
export function ouvrir({ documents = DOCUMENTS, fiche = SOCIETE, plus = {}, suivre = false }: Ouverture = {}) {
  const page = pageFactice('pro_societe', documents.filter(Boolean) as Doc[])
  const props = {
    artisan: fiche, documents, lectureDocuments: 'faite', relireDocuments: vi.fn(), droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(),
    modifierDocuments: page.setSavedDocuments, ouvrirEditeur: page.openFactureForm, ...plus,
  } as unknown as Props
  // Comme la page : la liste arrive après une première lecture.
  const rendu = render(<FacturesFinal {...props} lectureDocuments="en cours" />)
  rendu.rerender(<FacturesFinal {...props} />)
  const montrer = (liste: unknown[]) => rendu.rerender(<FacturesFinal {...props} documents={liste as Props['documents']} />)
  if (suivre) {
    const garder = page.setSavedDocuments.getMockImplementation()
    page.setSavedDocuments.mockImplementation((maj) => { garder?.(maj); montrer(page.liste) })
  }
  return { ...rendu, page, props, montrer }
}
export * from './gestes-de-liste'
