import { dateDeCle } from '@/lib/agenda/dates'
import { ajouterJours } from '@/lib/btp/agenda-regles'
import { heuresDe, entre, heuresParJour, periodeLue, semaineParPersonne } from '@/lib/btp/pointages-indicateurs'
import { Avatar } from '../commun/Avatar'
import { Carte } from '../commun/Carte'
import { classes } from '../commun/classes'
import { ABSENT, jourCourt, jourMois, jourMoisAnnee } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { ZoneQuiDefile } from '../commun/ZoneQuiDefile'
import { heuresEcrites } from './lignes'
import type { SuiviDesHeures } from './useSuiviDesHeures'

/** Heures de chacun, jour par jour, cette semaine. */
export default function ResumeDeLaSemaine({ suivi, isPt }: Readonly<{ suivi: SuiviDesHeures; isPt: boolean }>) {
  const { pointages, lundi, dimanche, depuis } = suivi
  const titre = isPt ? 'Resumo da semana' : 'Résumé de la semaine'
  const periode = `${jourMois(dateDeCle(lundi))} ${isPt ? 'a' : 'au'} ${jourMoisAnnee(dateDeCle(dimanche))}`
  const lue = periodeLue(lundi, depuis)
  const personnes = lue ? semaineParPersonne(pointages, lundi) : []
  const sansHeures = isPt ? 'Sem horas esta semana.' : 'Aucune heure cette semaine.'
  return (
    <Carte className="mt" titre={titre} droite={<span className="cap">{periode}</span>}>
      {personnes.length > 0
        ? <TableauDeLaSemaine titre={titre} personnes={personnes} suivi={suivi} isPt={isPt} />
        : <p className="vazio">{lue ? sansHeures : phraseDuManque('incomplète', isPt)}</p>}
    </Carte>
  )
}

interface TableauDeLaSemaineProps {
  titre: string
  personnes: ReturnType<typeof semaineParPersonne>
  suivi: SuiviDesHeures
  isPt: boolean
}

function TableauDeLaSemaine({ titre, personnes, suivi: { pointages, lundi, dimanche }, isPt }: Readonly<TableauDeLaSemaineProps>) {
  const jours = Array.from({ length: 7 }, (_, rang) => jourCourt(dateDeCle(ajouterJours(lundi, rang)), isPt))
  const heures = heuresParJour(pointages, lundi)
  const jour = (valeur: number) => (valeur > 0 ? heuresEcrites(valeur) : ABSENT)
  /** Au téléphone, l'en-tête disparaît : chaque case porte l'initiale de son jour. */
  const caseDuJour = (rang: number, valeur: number) => ({ className: classes('num sem-d', valeur > 0 && 'tem'), 'data-l': jours[rang][0] })
  return (
    <ZoneQuiDefile libelle={titre}>
      <table className="rh-sem">
        <thead>
          <tr>
            <th scope="col">{isPt ? 'Colaborador' : 'Collaborateur'}</th>
            {jours.map((nom) => <th scope="col" className="num" key={nom}>{nom}</th>)}
            <th scope="col" className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {personnes.map(({ personne, nom, jours: siennes, total }) => (
            <tr key={personne}>
              <td><span className="who"><Avatar nom={nom} />{nom || ABSENT}</span></td>
              {siennes.map((valeur, rang) => <td key={jours[rang]} {...caseDuJour(rang, valeur)}>{jour(valeur)}</td>)}
              <td className="num"><b>{heuresEcrites(total)}</b></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {heures.map((valeur, rang) => <td key={jours[rang]} {...caseDuJour(rang, valeur)}><b>{jour(valeur)}</b></td>)}
            <td className="num"><b>{heuresEcrites(heuresDe(entre(pointages, lundi, dimanche)))}</b></td>
          </tr>
        </tfoot>
      </table>
    </ZoneQuiDefile>
  )
}
