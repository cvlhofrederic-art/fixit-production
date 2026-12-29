import './fuseau-paris'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Montage commun des tests du panneau « Importer un relevé » de l'écran « Banque et recouvrement » (imports-csv-gardes-ecran) :
 * base de démonstration, compte bancaire de test, rendu du module et aides de lecture de la liste « Relevés importés ».
 * Fichier d'aide, aucun test : retour SonarCloud de la PR 985 (duplication).
 */

// IBAN des fixtures : exemple déjà utilisé par lecture-releve.test.ts, aucun compte réel.
export const IBAN_FIXTURE = 'FR76 1234 5000 1000 0123 4567 849'

export const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

/** Base de démonstration (date figée au 04/06/2026) et compte « Compte principal » du dossier C2. Renvoie l'id du compte. */
export async function preparerBaseEtCompte(): Promise<string> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  return (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban: IBAN_FIXTURE, bic: null, etablissement: null })).id
}

/** Rend l'écran avec le `push` donné pour les messages, puis attend la fin du chargement. */
export async function rendreTresorerie(push: ToastApi['push']) {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
}

/** Clic, puis (si demandé) attente d'un nouveau message : l'écriture ou le constat qui suit est fini. */
export async function cliquerPuisPatienter(push: { mock: { calls: unknown[] } }, element: HTMLElement, attendreMessage = false) {
  const avant = push.mock.calls.length
  await act(async () => {
    fireEvent.click(element)
  })
  if (attendreMessage) await waitFor(() => expect(push.mock.calls.length).toBeGreaterThan(avant), { timeout: 5000 })
  await patienter()
}

export const panneauImport = () => screen.getByRole('heading', { level: 3, name: 'Importer un relevé' }).closest('.panel') as HTMLElement
export const dansImport = () => within(panneauImport())
export const tableau = () => dansImport().getByRole('table', { name: 'Relevés importés' })
export const lignes = () => within(tableau()).getAllByRole('row').slice(1)
export const cellules = (ligne: HTMLElement) => within(ligne).getAllByRole('cell')
// Sans le joint insécable posé entre « … » et la fin de l'IBAN.
export const textes = (ligne: HTMLElement) => cellules(ligne).map((cellule) => (cellule.textContent ?? '').replaceAll('⁠', ''))
export const boutonsAnnuler = () => dansImport().queryAllByRole('button', { name: /^Annuler le relevé du / }) as HTMLButtonElement[]
export const fenetre = () => screen.getByRole('dialog', { name: 'Annuler le relevé' })
export const titreLignes = () => screen.getByRole('heading', { level: 3, name: /^Lignes de relevé/ }).textContent
