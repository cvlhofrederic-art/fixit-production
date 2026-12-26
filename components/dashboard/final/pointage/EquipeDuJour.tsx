'use client'

import { dernierJourPointe, journeesDu, periodeLue, type JourneeDUnePersonne, type PointageSuivi } from '@/lib/btp/pointages-indicateurs'
import { Avatar } from '../commun/Avatar'
import { useBulle } from '../commun/Bulle'
import { Carte } from '../commun/Carte'
import { Compteur, EtiquetteChantier } from '../commun/Etiquettes'
import { ficheDuChantier } from '../commun/ficheDuChantier'
import { ABSENT } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { heuresEcrites, jourAbrege } from './lignes'
import { EtiquetteMethode } from './Methode'
import type { SuiviDesHeures } from './useSuiviDesHeures'

interface EquipeDuJourProps {
  suivi: SuiviDesHeures
  /** Montre un chantier dans la liste ; absent si ce compte n'ouvre pas Chantiers. */
  voirChantier?: (id: string) => void
  isPt: boolean
}

/** Qui a pointé le dernier jour, où, et combien d'heures : une ligne par personne. */
export default function EquipeDuJour({ suivi, voirChantier, isPt }: Readonly<EquipeDuJourProps>) {
  const { pointages, aujourdhui, depuis, chantierDe } = suivi
  const { ouverte, ouvrir, bulle } = useBulle<string>((cle) => {
    const { fiche, libelle } = chantierDe({ chantierId: cle.slice(0, cle.indexOf('/')), chantier: '' })
    return fiche && { fiches: [ficheDuChantier(fiche, { isPt, voir: voirChantier })], titre: libelle }
  })
  const jour = dernierJourPointe(pointages, aujourdhui)
  if (!jour) return null
  const titre = isPt ? 'Equipa nas obras' : 'Équipe sur les chantiers'
  if (!periodeLue(jour, depuis)) return <Carte className="list rh-hj" titre={titre} fort sousTitre={jourAbrege(jour, isPt)}><p className="vazio">{phraseDuManque('incomplète', isPt)}</p></Carte>

  const lignes = journeesDu(pointages, jour, (pointage) => chantierDe(pointage).libelle)
  /** Une seule étiquette par chantier, même après une pause pointée ; un chantier sans fiche n'a rien à ouvrir. */
  const chantiersDe = ({ personne, pointages: siens }: JourneeDUnePersonne) => uneFois(siens, (pointage) => chantierDe(pointage).libelle).map((pointage) => {
    const { libelle, titre: nom, couleur, fiche } = chantierDe(pointage)
    const cle = `${pointage.chantierId}/${personne}`
    if (!fiche) return <b className="ref" key={cle}>{libelle}</b>
    return <EtiquetteChantier key={cle} couleur={couleur} titre={nom} aria-haspopup="dialog" aria-expanded={ouverte === cle} onClick={(e) => ouvrir(cle, e.currentTarget)}>{libelle}</EtiquetteChantier>
  })
  const colonnes: readonly Colonne<JourneeDUnePersonne>[] = [
    { id: 'personne', titre: isPt ? 'Colaborador' : 'Collaborateur', telephone: ['titreEtStatut'], cellule: ({ nom }) => <span className="who"><Avatar nom={nom} />{nom || ABSENT}</span> },
    { id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: ['statut'], cellule: (journee) => <span className="rh-ob">{chantiersDe(journee)}</span> },
    { id: 'arrivee', titre: isPt ? 'Chegada' : 'Arrivée', telephone: ['tiers', 4], cellule: ({ pointages: [premier] }) => premier.arrivee || ABSENT },
    // Le dernier pointage est peut-être encore ouvert.
    { id: 'depart', titre: isPt ? 'Saída' : 'Départ', telephone: ['tiers', 5], cellule: ({ pointages: siens }) => siens[siens.length - 1].depart || ABSENT },
    { id: 'heures', titre: isPt ? 'Horas' : 'Heures', classe: 'num', telephone: ['tiers', 6], cellule: ({ heures }) => <b>{heures > 0 ? heuresEcrites(heures) : ABSENT}</b> },
    {
      id: 'methode', titre: isPt ? 'Método' : 'Méthode', telephone: ['masquee'],
      cellule: ({ pointages: siens }) => uneFois(siens, ({ methode }) => methode).map(({ methode }) => <EtiquetteMethode key={methode} methode={methode} isPt={isPt} />),
    },
  ]
  return (
    <Carte className="list rh-hj" titre={titre} fort sousTitre={jourAbrege(jour, isPt)} droite={<Compteur>{lignes.length}</Compteur>}>
      <TableauAdaptatif libelle={titre} colonnes={colonnes} lignes={lignes} cleDe={({ personne }) => personne} />
      {bulle}
    </Carte>
  )
}

/** Un pointage par valeur différente, dans l'ordre de la journée. */
const uneFois = (pointages: readonly PointageSuivi[], valeurDe: (pointage: PointageSuivi) => string): PointageSuivi[] =>
  [...new Map(pointages.map((pointage) => [valeurDe(pointage), pointage] as const)).values()]
