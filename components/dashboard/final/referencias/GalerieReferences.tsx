'use client'

import { CATEGORIES_REFERENCES } from '@/lib/references-chantier'
import { useLocale } from '@/lib/i18n/context'
import { BarreOutils, Filtres, type Filtre } from '../commun/BarreOutils'
import CarteReference from './CarteReference'
import { nomDeLaCategorie, type LigneReference } from './lignes'

interface GalerieReferencesProps {
  lignes: readonly LigneReference[]
  /** Catégorie choisie ; vide : toutes. */
  filtre: string
  onFiltrer: (filtre: string) => void
  agrandir: (ligne: LigneReference) => void
  retirer?: (ligne: LigneReference, croix: HTMLElement) => void
}

/** Filtres par catégorie, pour celles qui ont une référence, et la grille. */
export default function GalerieReferences({ lignes, filtre, onFiltrer, agrandir, retirer }: Readonly<GalerieReferencesProps>) {
  const isPt = useLocale() === 'pt'
  const nombreDans = (categorie: string) => lignes.filter((ligne) => ligne.categorie === categorie).length
  const presentes = CATEGORIES_REFERENCES.filter((categorie) => nombreDans(categorie) > 0)
  // La dernière référence de la catégorie choisie a pu être retirée : on revient à toutes.
  const actif = presentes.find((categorie) => categorie === filtre) ?? ''
  const choix: Filtre<string>[] = [
    { id: '', libelle: isPt ? 'Todas' : 'Toutes', nombre: lignes.length },
    ...presentes.map((categorie) => ({ id: categorie, libelle: nomDeLaCategorie(categorie, isPt), nombre: nombreDans(categorie) })),
  ]
  const montrees = lignes.filter(({ categorie }) => actif === '' || categorie === actif)
  return (
    <>
      <BarreOutils><Filtres libelle={isPt ? 'Filtrar por categoria' : 'Filtrer par catégorie'} choix={choix} actif={actif} onChoisir={onFiltrer} /></BarreOutils>
      <div className="rf-grid">
        {montrees.map((ligne) => <CarteReference key={ligne.cle} ligne={ligne} agrandir={agrandir} retirer={retirer} />)}
      </div>
    </>
  )
}
