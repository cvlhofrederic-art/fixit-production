import type { Pointer } from '@/components/dashboard/btp/pointage/usePointer'
import type { PointageEcran } from '@/lib/btp/pointage-regles'
import { methodeConnue } from '@/lib/btp/pointages-indicateurs'
import { Carte } from '../commun/Carte'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, nomCourt } from '../commun/formats'
import { TableauAdaptatif, type Colonne } from '../commun/TableauAdaptatif'
import { heuresEcrites, jourAbrege } from './lignes'
import { EtiquetteMethode } from './Methode'

interface MesPointagesProps {
  pointer: Pick<Pointer, 'jour' | 'heuresJour' | 'heuresSemaine'>
  historique: readonly PointageEcran[]
  numeros: ReadonlyMap<string, string>
  isPt: boolean
}

/** Heure de sortie ; sans elle, le pointage court encore (`jour` : aujourd'hui) ou a été oublié. */
export function Depart({ pointage: { heureDepart, date }, jour, isPt }: Readonly<{ pointage: PointageEcran; jour: string; isPt: boolean }>) {
  if (heureDepart) return heureDepart.slice(0, 5)
  if (date < jour) return <Statut ton="bad">{isPt ? 'Saída não registada' : 'Départ non pointé'}</Statut>
  return <Statut ton="yel">{isPt ? 'Em curso' : 'En cours'}</Statut>
}

/** Les 31 derniers jours de la personne connectée, et ses heures du jour et de la semaine. */
export default function MesPointages({ pointer: { jour, heuresJour, heuresSemaine }, historique, numeros, isPt }: Readonly<MesPointagesProps>) {
  const titre = isPt ? 'Os meus registos (31 dias)' : 'Mes pointages (31 jours)'
  // Un salarié ne reçoit pas les numéros : au téléphone, le nom du chantier prend toute la largeur.
  const sansNumeros = numeros.size === 0
  const chantier = ({ chantierId, chantierNom }: PointageEcran) => {
    const numero = numeros.get(chantierId ?? '')
    return numero ? <b className="ref" title={chantierNom}>{numero}</b> : <span>{nomCourt(chantierNom) || ABSENT}</span>
  }
  const colonnes: readonly Colonne<PointageEcran>[] = [
    { id: 'date', titre: isPt ? 'Data' : 'Date', classeCellule: 'nw', telephone: [sansNumeros ? 'reference' : 'titreEtStatut'], cellule: ({ date }) => jourAbrege(date, isPt) },
    { id: 'chantier', titre: isPt ? 'Obra' : 'Chantier', telephone: [sansNumeros ? 'titre' : 'statut'], cellule: chantier },
    { id: 'arrivee', titre: isPt ? 'Chegada' : 'Arrivée', telephone: ['tiers', 4], cellule: ({ heureArrivee }) => heureArrivee.slice(0, 5) },
    { id: 'depart', titre: isPt ? 'Saída' : 'Départ', telephone: ['tiers', 5], cellule: (pointage) => <Depart pointage={pointage} jour={jour} isPt={isPt} /> },
    {
      id: 'heures', titre: isPt ? 'Horas' : 'Heures', classe: 'num', telephone: ['tiers', 6],
      cellule: ({ heureDepart, heuresTravaillees }) => (heureDepart ? heuresEcrites(heuresTravaillees) : ABSENT),
    },
    { id: 'methode', titre: isPt ? 'Método' : 'Méthode', telephone: ['masquee'], cellule: ({ mode }) => <EtiquetteMethode methode={methodeConnue(mode)} isPt={isPt} /> },
  ]
  return (
    <Carte
      className="mt" titre={titre}
      droite={(
        <div className="rh-tot">
          <span>{isPt ? 'Hoje' : "Aujourd'hui"} <b>{heuresEcrites(heuresJour)}</b></span>
          <span>{isPt ? 'Esta semana' : 'Cette semaine'} <b>{heuresEcrites(heuresSemaine)}</b></span>
        </div>
      )}
    >
      {historique.length === 0
        ? <p className="vazio">{isPt ? 'Sem registos nos últimos 31 dias.' : 'Aucun pointage ces 31 derniers jours.'}</p>
        : <TableauAdaptatif libelle={titre} colonnes={colonnes} lignes={historique} cleDe={({ id }) => id} />}
    </Carte>
  )
}
