import { dateDeCle } from '@/lib/agenda/dates'
import { cleDuChantier, derniersJoursPointes, heuresDe, heuresParChantier } from '@/lib/btp/pointages-indicateurs'
import { Carte } from '../commun/Carte'
import { classes } from '../commun/classes'
import { Colonnes, type DetailDeColonne } from '../commun/Colonnes'
import { INSECABLE, jourCourt, nombre } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { echelle, graduations } from '../commun/traces'
import { heuresEcrites, jourAbrege } from './lignes'
import type { SuiviDesHeures } from './useSuiviDesHeures'

const JOURS_MONTRES = 10

interface Serie {
  cle: string
  libelle: string
  titre: string
  couleur: string
  /** Heures de chaque jour. */
  valeurs: readonly number[]
}

/** Les jours montrés, et pour chacun les heures de chaque chantier, le plus gros d'abord. */
function seriesDe({ pointages, aujourdhui, depuis, chantierDe }: SuiviDesHeures): { jours: string[]; series: Serie[]; totaux: number[] } {
  const jours = derniersJoursPointes(pointages, JOURS_MONTRES, aujourdhui, depuis)
  const parJour = jours.map((jour) => pointages.filter(({ date }) => date === jour))
  const series = heuresParChantier(parJour.flat()).map(({ cle, exemple }) => {
    const { libelle, titre, couleur } = chantierDe(exemple)
    return { cle, libelle, titre, couleur, valeurs: parJour.map((duJour) => heuresDe(duJour.filter((pointage) => cleDuChantier(pointage) === cle))) }
  })
  return { jours, series, totaux: parJour.map(heuresDe) }
}

function periodeMontree(n: number, isPt: boolean): string {
  if (n === 1) return isPt ? 'Último dia com registo, por obra' : 'Dernier jour pointé, par chantier'
  return isPt ? `Últimos ${n} dias com registo, por obra` : `${n} derniers jours pointés, par chantier`
}

/** Heures des derniers jours pointés, empilées par chantier. */
export default function HeuresParJour({ suivi, isPt }: Readonly<{ suivi: SuiviDesHeures; isPt: boolean }>) {
  const { jours, series, totaux } = seriesDe(suivi)
  const titre = isPt ? 'Horas por dia' : 'Heures par jour'
  if (jours.length === 0) return <Carte titre={titre} fort className="gp"><p className="vazio">{phraseDuManque('incomplète', isPt)}</p></Carte>
  const axe = echelle(Math.max(...totaux))
  const hauteur = (heures: number): string => `${((heures / axe.maximum) * 100).toFixed(2)}%`
  const reperes = graduations(axe)
  const detail = (rang: number): DetailDeColonne => {
    const lignes = series.filter(({ valeurs }) => valeurs[rang] > 0).map(({ libelle, couleur, valeurs }) => ({ libelle, couleur, valeur: heuresEcrites(valeurs[rang]) }))
    return { titre: jourAbrege(jours[rang], isPt), lignes, bilan: lignes.length === 1 ? null : { libelle: 'Total', valeur: heuresEcrites(totaux[rang]) } }
  }
  return (
    <Carte titre={titre} fort sousTitre={periodeMontree(jours.length, isPt)} className="gp">
      <div className="gp-p">
        <div className="ax-y" aria-hidden="true">{reperes.map((heures) => <span key={heures} style={{ bottom: hauteur(heures) }}>{graduation(heures)}</span>)}</div>
        <div className="gp-a">
          <div className="ax-grid" aria-hidden="true">{reperes.map((heures) => <i key={heures} style={{ bottom: hauteur(heures) }} />)}</div>
          <Colonnes libelle={titre} nombre={jours.length} enCours={jours.length - 1} detail={detail} className="gp-cs duo">
            {(classeDe) => jours.map((jour, rang) => (
              <div key={jour} className={classes('gp-c', rang === jours.length - 1 && 'cur', classeDe(rang))}>
                <span className="ax-band" />
                <div className="bar" style={{ height: hauteur(totaux[rang]) }}>
                  {[...series].reverse().filter(({ valeurs }) => valeurs[rang] > 0).map(({ cle, couleur, valeurs }) => <i key={cle} style={{ flexGrow: valeurs[rang], background: couleur }} />)}
                </div>
              </div>
            ))}
          </Colonnes>
        </div>
        <div className="ax-x" aria-hidden="true">
          {jours.map((jour, rang) => {
            const date = dateDeCle(jour)
            return <span key={jour} className={rang === jours.length - 1 ? 'on' : undefined}><em>{jourCourt(date, isPt)[0]}</em>{jour.slice(8)}</span>
          })}
        </div>
      </div>
      <div className="legend gp-l">{series.map(({ cle, libelle, titre: nom, couleur }) => <span key={cle} title={nom}><i className="ax-sw" style={{ background: couleur }} />{libelle}</span>)}</div>
      <Tableau titre={titre} jours={jours} series={series} isPt={isPt} />
    </Carte>
  )
}

const graduation = (heures: number): string => {
  const [entier, decimale] = nombre(heures, 1).split(',')
  const valeur = decimale === '0' ? entier : [entier, decimale].join(',')
  return `${valeur}${INSECABLE}h`
}

interface TableauProps {
  titre: string
  jours: readonly string[]
  series: readonly Serie[]
  isPt: boolean
}

/** Les mêmes chiffres, pour un lecteur d'écran. */
function Tableau({ titre, jours, series, isPt }: Readonly<TableauProps>) {
  return (
    <div className="ax-sr">
      <table>
        <caption>{titre}</caption>
        <thead><tr><th>{isPt ? 'Dia' : 'Jour'}</th>{series.map(({ cle, libelle }) => <th key={cle}>{libelle}</th>)}</tr></thead>
        <tbody>{jours.map((jour, rang) => <tr key={jour}><td>{jourAbrege(jour, isPt)}</td>{series.map(({ cle, valeurs }) => <td key={cle}>{heuresEcrites(valeurs[rang])}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
