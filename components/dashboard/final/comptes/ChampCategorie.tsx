'use client'

import { Layers } from 'lucide-react'
import { CATEGORIES_PROPOSEES, LONGUEUR_MAX_CATEGORIE, normaliserCategorie } from '@/lib/equipe/categorie-professionnelle'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'

/** Un caractère de contrôle ou invisible, venu d'un copier-coller : le serveur refuserait tout l'envoi. */
export const categorieValide = (categorie: string): boolean => normaliserCategorie(categorie) !== undefined
export const CATEGORIE_REFUSEE = {
  pt: 'Esta categoria tem um carácter invisível: volte a escrevê-la.', fr: 'Cette catégorie contient un caractère invisible : écrivez-la de nouveau.',
} as const

interface ChampCategorieProps {
  valeur: string
  enErreur?: boolean
  changer: (categorie: string) => void
}

/** Titre libre d'un membre, avec des propositions. */
export function ChampCategorie({ valeur, enErreur, changer }: Readonly<ChampCategorieProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <Champ
      libelle={isPt ? 'Categoria profissional' : 'Catégorie professionnelle'} icone={Layers} couleur="v" autoComplete="off" maxLength={LONGUEUR_MAX_CATEGORIE}
      aide={isPt ? 'Título apresentado na lista. Não altera as permissões.' : 'Titre affiché dans la liste. Ne change pas les autorisations.'}
      value={valeur} enErreur={enErreur} onChange={(e) => changer(e.target.value)}
    >
      {CATEGORIES_PROPOSEES[isPt ? 'pt' : 'fr'].map((categorie) => <option key={categorie} value={categorie} />)}
    </Champ>
  )
}
