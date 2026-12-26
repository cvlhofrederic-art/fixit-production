'use client'

import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import type { EvenementSemaine } from '@/lib/btp/painel'
import { useLocale } from '@/lib/i18n/context'
import { Carte } from '../commun/Carte'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { INSECABLE, jourCourt, rangDansLaSemaine } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import type { LigneAlerte } from './alertes'

interface PlanningDeLaSemaineProps {
  semaine: readonly EvenementSemaine[] | Manque
  aujourdhui: Date
  /** Écran ouvert par une ligne. */
  vers: string
  aller: Aller
}

/** Carte « Planning de la semaine » : débuts et fins de chantiers, rendez-vous. */
export function PlanningDeLaSemaine({ semaine, aujourdhui, vers, aller }: Readonly<PlanningDeLaSemaineProps>) {
  const isPt = useLocale() === 'pt'
  const annonces = isPt ? { debut: 'Arranque: ', fin: 'Entrega: ' } : { debut: `Démarrage${INSECABLE}: `, fin: `Livraison${INSECABLE}: ` }
  const rien = isPt ? 'Nada previsto esta semana' : 'Rien de prévu cette semaine'
  const lignes = estManque(semaine) ? [] : semaine

  const ligne = ({ jour, genre, titre }: EvenementSemaine, i: number) => {
    const date = dateDeCle(jour)
    return (
      <LienEcran key={`${jour}-${genre}-${i}`} className="pl" vers={vers} aller={aller}>
        <span className={`dp d${rangDansLaSemaine(date)}${jour === cleDate(aujourdhui) ? ' hoje' : ''}`}>{jourCourt(date, isPt)}</span>
        <span className="pl-t">{genre === 'rendez-vous' ? titre : annonces[genre] + titre}</span>
      </LienEcran>
    )
  }
  return (
    <Carte titre={isPt ? 'Planeamento da semana' : 'Planning de la semaine'} className="a-plan">
      {lignes.length > 0
        ? <div className="plan-l">{lignes.map((evenement, i) => ligne(evenement, i))}</div>
        : <p className="vazio">{estManque(semaine) ? phraseDuManque(semaine, isPt) : rien}</p>}
    </Carte>
  )
}

/** Carte « Alertes chantier » : ce qui attend une action, le plus urgent d'abord. */
export function AlertesChantier({ alertes, aller }: Readonly<{ alertes: readonly LigneAlerte[] | Manque; aller: Aller }>) {
  const isPt = useLocale() === 'pt'
  const aucune = isPt ? 'Nenhum alerta' : 'Aucune alerte'
  const lignes = estManque(alertes) ? [] : alertes
  return (
    <Carte titre={isPt ? 'Alertas de obra' : 'Alertes chantier'} className="a-alert">
      {lignes.length > 0 ? (
        <div className="alerts">
          {lignes.map(({ cle, couleur, icone: Icone, titre, detail, vers }) => (
            <LienEcran key={cle} className="al" vers={vers} aller={aller}>
              <span className={`al-ic ${couleur}`}><Icone className="i" aria-hidden="true" /></span>
              <span className="al-t"><b>{titre}</b>{detail && <small>{detail}</small>}</span>
            </LienEcran>
          ))}
        </div>
      ) : <p className="vazio">{estManque(alertes) ? phraseDuManque(alertes, isPt) : aucune}</p>}
    </Carte>
  )
}
