'use client'

import { Boxes, ListChecks, Star, Store } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourMois, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs } from '../commun/Indicateurs'
import { FAMILLES } from '../commun/metiers'
import { apparenceDeLaFamille, apparenceDuDomaine } from './apparences'
import type { BilanDuDictionnaire } from './bilan'
import { useDicionario } from './contexte'
import { combien } from './textes'

const couleurDe = (famille: string): string => FAMILLES[apparenceDeLaFamille(famille).teinte].couleur
const bulle = (nom: string, valeur: string) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

/** Ce que contient le dictionnaire, ce qui sert le plus souvent, et la date de sa dernière vérification en magasin. */
export function IndicateursDuDicionario({ bilan }: Readonly<{ bilan: BilanDuDictionnaire }>) {
  const { isPt, dico, libelles } = useDicionario()
  const { situations, materiaux, domaines, familles, polyvalents, plusUtilises } = bilan
  const dans = isPt ? 'em' : 'dans'
  return (
    <RangeeIndicateurs libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={ListChecks} libelle={libelles.situations} valeur={nombre(situations)} legende={`${dans} ${combien(domaines.length, 'ouvrage', isPt)}`}
        graphique={{ type: 'parts', elements: domaines.map((d) => ({ valeur: d.situations.length, couleur: `${apparenceDuDomaine(d.id).teinte}x`, bulle: bulle(d.nom, combien(d.situations.length, 'situation', isPt)) })) }}
      />
      <Indicateur
        icone={Boxes} libelle={libelles.materiaux} valeur={nombre(materiaux)} legende={`${dans} ${combien(familles.length, 'famille', isPt)}`}
        graphique={{
          type: 'barres', valeurs: familles.map((f) => f.materiaux.length), couleurs: familles.map(({ id }) => couleurDe(id)),
          bulle: (i) => bulle(familles[i].nom, combien(familles[i].materiaux.length, 'materiau', isPt)),
        }}
      />
      <Indicateur
        icone={Star} ton="info" libelle={isPt ? 'Mais polivalentes' : 'Les plus polyvalents'} valeur={nombre(polyvalents)}
        legende={isPt ? 'servem em 3 situações ou mais' : 'utiles dans 3 situations ou plus'}
        graphique={{
          type: 'barres', valeurs: plusUtilises.map((usage) => usage.situations), couleurs: plusUtilises.map(({ materiau }) => couleurDe(materiau.famille)),
          bulle: (i) => bulle(plusUtilises[i].materiau.nom, combien(plusUtilises[i].situations, 'situation', isPt)),
        }}
      />
      <Indicateur
        icone={Store} ton="ok" libelle={isPt ? 'Verificado nas lojas' : 'Vérifié en magasin'} valeur={jourMois(dateDeCle(dico.verifieLe))}
        legende={dico.enseignes.map(({ nom }) => nom).join(', ')}
      />
    </RangeeIndicateurs>
  )
}
