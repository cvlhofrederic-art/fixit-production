import './fuseau-paris'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { expect, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { importerReleveSurCompte } from '@/lib/administrateur-judiciaire/db/releves-bancaires'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { lireReleve } from '@/lib/administrateur-judiciaire/domain/import/lecture-releve'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Montage commun des tests de l'écran « Banque et recouvrement », panneau « Rapprochement » (rapprochement-ecran et
 * rapprochement-arretes-abandonnes-ecran) : base de démonstration, compte bancaire de test, relevé, rendu du module et
 * aides de lecture du panneau. Fichier d'aide, aucun test : retour SonarCloud de la PR 867 (duplication).
 */

// IBAN de test publié (exemple déjà utilisé par les tests D-BANQUE) : clé valide, aucun compte réel.
export const IBAN_A = 'FR76 3000 6000 0112 3456 7890 189'

export type LigneReleve = Parameters<typeof importerReleveSurCompte>[2][number]

export const patienter = () =>
  act(async () => {
    await new Promise((resoudre) => setTimeout(resoudre, 30))
  })

/** Base de démonstration (date figée au 04/06/2026) et compte « Compte principal » du dossier C2 (IBAN donné). Renvoie l'id du compte. */
export async function preparerBaseEtCompte(iban: string): Promise<string> {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
  return (await enregistrerCompteBancaire('C2', { nature: 'courant', libelle: 'Compte principal', intitule: null, iban, bic: null, etablissement: null })).id
}

/** Base de démonstration, compte « Compte principal » du dossier C2 et son relevé. Renvoie l'id du compte. */
export async function preparerCompteEtReleve(lignes: LigneReleve[]): Promise<string> {
  const banqueId = await preparerBaseEtCompte(IBAN_A)
  await importerReleveSurCompte('C2', banqueId, lignes)
  return banqueId
}

/** Importe un relevé structuré hors de l'écran, en entier, comme le ferait « Importer N lignes ». */
export async function importerReleveEntier(compteId: string, texte: string) {
  const releves = lireReleve(texte).releves.map((releve) => ({ releve, repris: releve.mouvements }))
  await importerReleveSurCompte(
    'C2',
    compteId,
    releves.flatMap((releve) => releve.repris),
    releves,
  )
}

/** Monte l'écran et attend la fin du chargement. Renvoie le « push » du toast pour lire les messages affichés. */
export async function monterTresorerie() {
  const push = vi.fn<ToastApi['push']>(() => undefined)
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <TresorerieModule />
      </ToastContext.Provider>,
    )
  })
  await patienter()
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
  return push
}

export const panneau = () => screen.getByRole('heading', { level: 3, name: /^Rapprochement/ }).closest('.panel') as HTMLElement
export const dansPanneau = () => within(panneau())
export const dialogue = () => within(screen.getByRole('dialog'))

/** Clique et attend le toast qui confirme ou refuse l'écriture, puis la relecture. */
export async function cliquerEtAttendre(bouton: HTMLElement, push: ReturnType<typeof vi.fn<ToastApi['push']>>) {
  const avant = push.mock.calls.length
  await act(async () => {
    fireEvent.click(bouton)
  })
  await waitFor(() => expect(push.mock.calls.length).toBeGreaterThan(avant))
  await patienter()
}
