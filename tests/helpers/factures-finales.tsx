/**
 * Écran Factures du design final monté sur une page factice, et ses gestes : ligne, fenêtre, saisie. Partagé par
 * factures-finales.test.tsx et factures-finales-cas-durs.test.tsx, qui posent chacun leurs simulations (vi.mock).
 */
import { expect, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import FacturesFinal from '@/components/dashboard/final/factures/FacturesFinal'
import { toutOuvrir } from './ecran-final'
import { DOCUMENTS, envois, pageFactice, SOCIETE, type Doc } from './factures-envois'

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
export const ligneDe = (texte: string) => within(screen.getAllByText(texte)[0].closest('tr') as HTMLElement)
export const cliquer = (ligne: string, titre: string) => fireEvent.click(ligneDe(ligne).getByTitle(titre))
/** Une suppression est annoncée comme une alerte. */
export const boite = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
export const fenetre = () => within(boite() ?? screen.getByRole('dialog'))
export const valider = (nom: string) => fireEvent.click(fenetre().getByRole('button', { name: nom }))
/** Après un refus, le bouton rend la main une fois la réponse affichée. */
export const validerEncore = async (nom: string) => {
  await waitFor(() => expect(fenetre().getByRole('button', { name: nom })).toBeEnabled())
  valider(nom)
}
export const saisir = (nom: RegExp | string, value: string) => fireEvent.change(fenetre().getByLabelText(nom), { target: { value } })
export const attendre = async () => act(async () => { await new Promise((fini) => { setTimeout(fini, 20) }) })
/** Un envoi ne part qu'après une attente : le vérifier aussitôt ne prouverait rien. */
export const rienNePart = async () => {
  await attendre()
  expect(envois).toEqual([])
}
export const parDocument = (docs: Doc[], doc: Doc) => docs.find(({ id }) => id === doc.id)
export const jeton = { 'Content-Type': 'application/json', Authorization: 'Bearer jeton' }
export const seule = (doc: Doc) => ({ documents: [doc] })
