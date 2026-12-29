import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TresorerieModule } from '@/components/administrateur-judiciaire/modules/finances/TresorerieModule'
import { Fiche360PersonneModule } from '@/components/administrateur-judiciaire/modules/pilotage/Fiche360PersonneModule'
import { ToastContext, type ToastApi } from '@/components/administrateur-judiciaire/ui/toast'
import { enregistrerCompteBancaire } from '@/lib/administrateur-judiciaire/db/comptes-bancaires'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

/**
 * Espace des milliers visible dans tous les montants du module (décision du 02/12/2026, #909 · 5, choix A) : les trois
 * écrans du constat, sur la base de démonstration (copropriétaire fictive « Sophie Garnier », solde de -1 840 €).
 * - liste « Copropriétaire » de l'analyse d'un relevé (« Banque et recouvrement ») : « -1 840,00 € » ;
 * - « Recouvrement » (même écran) : « -1 840,00 € » ;
 * - fiche 360 de la personne : « -1 840 € ».
 * Le séparateur des milliers est l'espace insécable U+00A0 ; l'espace fine U+202F, presque invisible dans la police du
 * module, n'apparaît plus nulle part sur ces écrans (textes, options des listes, attributs). Montants attendus écrits en
 * toutes lettres.
 */

const FINE = '\u202f'
/** Rend visibles les espaces d'un texte : « ⍽ » pour U+00A0, « ⎵ » pour U+202F. */
const espaces = (texte: string | null | undefined) => (texte ?? '').replaceAll('\u00a0', '⍽').replaceAll(FINE, '⎵')

/** Textes et attributs d'un écran rendu qui contiennent l'espace fine U+202F (aucun attendu). */
function espacesFines(racine: HTMLElement): string[] {
  const trouves: string[] = []
  for (const element of [racine, ...Array.from(racine.querySelectorAll('*'))]) {
    for (const noeud of Array.from(element.childNodes))
      if (noeud.nodeType === Node.TEXT_NODE && noeud.textContent?.includes(FINE)) trouves.push(espaces(noeud.textContent))
    for (const attribut of Array.from(element.attributes))
      if (attribut.value.includes(FINE)) trouves.push(`${attribut.name}="${espaces(attribut.value)}"`)
  }
  return trouves
}

const toast = (enfants: ReactNode) => (
  <ToastContext.Provider value={{ push: vi.fn<ToastApi['push']>(() => undefined), dismiss: vi.fn() }}>{enfants}</ToastContext.Provider>
)

function racine(): HTMLElement {
  const noeud = document.createElement('div')
  noeud.id = 'aj-root'
  document.body.appendChild(noeud)
  return noeud
}

const etat = () => useDonneesStore.getState()

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loaded: false, loading: false })
  await etat().loadAll()
  useSelectionDossier.setState({ code: null, coproprietaireId: null })
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

/** Écran « Banque et recouvrement » (démonstration), compte du Clos des Vignes enregistré. */
async function monterBanque(): Promise<HTMLElement> {
  await enregistrerCompteBancaire('C2', {
    nature: 'courant',
    libelle: 'Compte principal',
    intitule: null,
    iban: 'FR76 3000 6000 0112 3456 7890 189',
    bic: null,
    etablissement: null,
  })
  const conteneur = racine()
  await act(async () => {
    render(toast(<TresorerieModule />), { container: conteneur })
  })
  await waitFor(() => expect(screen.queryByText('Chargement…')).toBeNull())
  return conteneur
}

describe('écran « Banque et recouvrement »', () => {
  it('liste « Copropriétaire » de l’analyse d’un relevé : « Sophie Garnier · Lot 27 — Apt 4G · -1 840,00 € »', async () => {
    const conteneur = await monterBanque()
    const panneauImport = within(screen.getByRole('heading', { level: 3, name: 'Importer un relevé' }).closest('.panel') as HTMLElement)
    fireEvent.change(panneauImport.getByLabelText('Relevé bancaire'), {
      target: { value: 'Date;Libellé;Montant\n04/06/2026;VIR SEPA GARNIER SOPHIE CHARGES T2;1840,00' },
    })
    fireEvent.click(panneauImport.getByRole('button', { name: /Analyser/ }))
    const liste = (await screen.findByLabelText('Copropriétaire ligne 1')) as HTMLSelectElement
    const options = Array.from(liste.options).map((option) => espaces(option.textContent))
    expect(options).toEqual(['Ne pas imputer', 'Karim Benali · Lot 5 — Apt 1B · -620,00⍽€', 'Sophie Garnier · Lot 27 — Apt 4G · -1⍽840,00⍽€'])
    expect(espacesFines(conteneur)).toEqual([])
  })

  it('« Recouvrement » : solde de la débitrice « -1 840,00 € »', async () => {
    const conteneur = await monterBanque()
    const titre = await screen.findByRole('heading', { level: 3, name: /^Recouvrement \(/ })
    const panneau = titre.closest('.panel') as HTMLElement
    const ligne = within(panneau).getByRole('button', { name: 'Sophie Garnier' }).parentElement as HTMLElement
    expect(espaces(ligne.textContent)).toBe('Sophie GarnierLot 27 — Apt 4G · 308/10⍽000 · -1⍽840,00⍽€')
    expect(espacesFines(conteneur)).toEqual([])
  })
})

describe('fiche 360 de la personne', () => {
  it('solde « -1 840 € » et alerte « Débiteur de 1 840 € »', async () => {
    const personne = etat().coproprietaires.find((p) => p.nom === 'Sophie Garnier')
    expect(personne).toBeDefined()
    useSelectionDossier.setState({ code: null, coproprietaireId: personne?.id ?? null })
    const conteneur = racine()
    await act(async () => {
      render(toast(<Fiche360PersonneModule />), { container: conteneur })
    })
    await screen.findByRole('heading', { level: 1, name: 'Sophie Garnier' })
    expect(espaces(conteneur.textContent)).toContain('-1⍽840⍽€')
    expect(screen.getByText(/^Débiteur de /).textContent).toBe('Débiteur de 1\u00a0840\u00a0€')
    expect(espacesFines(conteneur)).toEqual([])
  })
})
