import type { ChangeEvent } from 'react'
import type { IndiceRecherche } from '@/lib/documents/recherche-documents'
import type { Colonne } from './TableauAdaptatif'

/** Cases à cocher d'une liste de documents : la sélection survit à la recherche et aux filtres. */
export interface Selection<T> {
  etatEntete: 'aucun' | 'partiel' | 'tous'
  estSelectionne: (doc: T) => boolean
  /** `plage` : depuis la dernière case cochée (Maj + clic). */
  basculer: (doc: T, plage: boolean) => void
  basculerTout: () => void
}

/** Colonne des cases à cocher ; `nomDe` : ce qu'un lecteur d'écran dit de la ligne. */
export function colonneDeChoix<T, L extends { doc: T }>(selection: Selection<T>, nomDe: (ligne: L) => string, isPt: boolean): Colonne<L> {
  return {
    id: 'choix', classe: 'ck', telephone: ['case'],
    titre: <ToutSelectionner etat={selection.etatEntete} basculer={selection.basculerTout} isPt={isPt} />,
    cellule: (ligne) => (
      <input
        type="checkbox" aria-label={`${isPt ? 'Selecionar' : 'Sélectionner'} ${nomDe(ligne)}`} checked={selection.estSelectionne(ligne.doc)}
        onChange={(e: ChangeEvent<HTMLInputElement>) => selection.basculer(ligne.doc, (e.nativeEvent as MouseEvent).shiftKey === true)}
      />
    ),
  }
}

/** Un trait quand une partie seulement des lignes est cochée : cet état ne s'écrit pas en HTML. */
function ToutSelectionner({ etat, basculer, isPt }: Readonly<{ etat: Selection<unknown>['etatEntete']; basculer: () => void; isPt: boolean }>) {
  const tracer = (champ: HTMLInputElement | null) => { if (champ) champ.indeterminate = etat === 'partiel' }
  return <input type="checkbox" ref={tracer} aria-label={isPt ? 'Selecionar todas' : 'Tout sélectionner'} checked={etat === 'tous'} onChange={basculer} />
}

/** « trouvé dans lignes » : où la recherche a trouvé le document, quand sa ligne ne le montre pas. */
export function phraseDeLIndice(indice: IndiceRecherche | null, t: (cle: string) => string, isPt: boolean): string {
  if (!indice) return ''
  return `${isPt ? 'encontrado em' : 'trouvé dans'} ${t(`proDash.documentsListe.champs.${indice.champ}`).toLowerCase()}`
}
