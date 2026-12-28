'use client'

import { useState } from 'react'
import { Layers, Search } from 'lucide-react'
import type { TypeAnnonces } from '@/lib/marches/types'
import { BarreOutils } from '../commun/BarreOutils'
import { Champ } from '../commun/Champ'
import { POINT } from '../commun/formats'
import { momentDansUnePhrase, nomDeCategorie } from './textes'

export interface ZoneDeRechercheProps {
  /** Catégories de la société : ce que montre la liste. */
  categories: readonly string[]
  /** Nombre de spécialités qui filtrent la liste ; 0 : aucune, la liste montre tout. */
  specialites: number
  categorie: string
  choisirCategorie: (id: string) => void
  type: TypeAnnonces
  choisirType: (type: TypeAnnonces) => void
  /** Lance la recherche ; absente pour un compte qui ne fait que lire. */
  rechercher?: () => void
  enRecherche: boolean
  /** Pourquoi la dernière recherche n'a pas abouti. */
  echec?: string
  /** Heure de la recherche de cette visite. */
  derniere?: string
  /** Fiche de la société : le navigateur garde sous son nom l'heure de la dernière recherche automatique. */
  ficheId: string
  isPt: boolean
}

// Les noms des catégories du logiciel sont plus courts que ceux de la maquette : sans cette largeur, le texte se serrerait
// à droite du bouton sur quatre lignes au lieu de passer dessous.
const LARGEUR_DU_TEXTE = { flexBasis: 280 } as const

function lireDerniere(ficheId: string): number | null {
  try {
    return Number(localStorage.getItem(`fixit_scan_last_${ficheId}`)) || null
  } catch {
    return null
  }
}

/** Filtres de la liste et recherche dans les portails publics. */
export function ZoneDeRecherche({
  categories, specialites, categorie, choisirCategorie, type, choisirType, rechercher, enRecherche, echec, derniere, ficheId, isPt,
}: Readonly<ZoneDeRechercheProps>) {
  const [gardee] = useState(() => lireDerniere(ficheId))
  const heure = derniere ?? gardee
  const automatique = isPt ? 'Pesquisa automática ao abrir este ecrã, no máximo uma vez a cada 24 h' : "Recherche automatique à l'ouverture de l'écran, au plus une fois par 24 h"
  const moment = heure && `${POINT}${isPt ? 'última: ' : 'dernière : '}${momentDansUnePhrase(new Date(heure), isPt)}`
  const enCours = isPt ? 'A pesquisar…' : 'Recherche…'
  const lancer = isPt ? 'Pesquisar concursos' : "Rechercher des appels d'offres"
  return (
    <>
      <BarreOutils classe="bo-tb">
        <Champ libelle={isPt ? 'Categoria' : 'Catégorie'} genre="liste" icone={Layers} couleur="v" value={categorie} onChange={(e) => choisirCategorie(e.target.value)}>
          <option value="">{isPt ? 'Todas' : 'Toutes'}</option>
          {categories.map((id) => <option key={id} value={id}>{nomDeCategorie(id, isPt)}</option>)}
        </Champ>
        <Champ libelle={isPt ? 'Tipo' : 'Type'} genre="liste" icone={Layers} couleur="v" value={type} onChange={(e) => choisirType(e.target.value as TypeAnnonces)}>
          <option value="tous">{isPt ? 'Todos' : 'Tous'}</option>
          <option value="publics">{isPt ? 'Públicos' : 'Publics'}</option>
          <option value="prives">{isPt ? 'Privados' : 'Privés'}</option>
        </Champ>
        {rechercher && (
          <button type="button" className="btn btn-y" disabled={enRecherche} onClick={rechercher}><Search className="i" aria-hidden="true" />{enRecherche ? enCours : lancer}</button>
        )}
        <p className="cap bo-auto" style={LARGEUR_DU_TEXTE}>
          {automatique}{moment}
          <br />
          {specialites > 0 ? listeFiltree(specialites, isPt) : toutesLesSpecialites(isPt)}
        </p>
      </BarreOutils>
      {echec && <p className="cap" role="alert">{echec}</p>}
    </>
  )
}

const listeFiltree = (n: number, isPt: boolean): string => (isPt ? `Lista filtrada pelas suas especialidades (${n}).` : `Liste filtrée selon vos spécialités (${n}).`)
const toutesLesSpecialites = (isPt: boolean): string => (isPt ? 'Todas as especialidades: escolha as suas nas definições.' : 'Toutes les spécialités : choisissez les vôtres dans les paramètres.')
